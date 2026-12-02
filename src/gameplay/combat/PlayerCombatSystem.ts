import type { CharacterControllerSystem } from '../../character/CharacterControllerSystem';
import type { ICharacterStateOverrideHandler } from '../../character/CharacterStates';
import type { CharacterVisualRig } from '../../character/CharacterVisualRig';
import type { EntityId } from '../../core/ecs/Entity';
import type { ISystem, SystemTickContext } from '../../core/ecs/System';
import type { World } from '../../core/ecs/World';
import type { EngineEventMap } from '../../core/EngineEvents';
import type { EventBus } from '../../core/EventBus';
import type { InputManager } from '../../core/input/InputManager';
import {
  type AttackMoveDefinition,
  CombatantComponent,
  type CombatPhaseId,
  DEFAULT_WAYFARER_DODGE_PROFILE,
  type DodgeProfileConfig,
} from './CombatTypes';
import { createHealthData, HealthComponent, type HealthSystemService } from './HealthComponent';
import { type ActiveSwingRecord, type HitDetectionService } from './HitDetectionService';
import type { TargetingSystem } from './TargetingSystem';
import { AETHER_ASTRAL_BLADE_WEAPON, type WeaponDefinition } from './WeaponTypes';

export interface PlayerCombatTelemetry {
  readonly combatPhase: CombatPhaseId;
  readonly activeMoveLabel: string;
  readonly comboStage: number;
  readonly comboHitCounter: number;
  readonly currentHealth: number;
  readonly maxHealth: number;
  readonly dodgeChargesAvailable: number;
  readonly maxDodgeCharges: number;
  readonly dodgeCooldownRemainingSec: number;
  readonly equippedWeaponName: string;
}

/**
 * Playable Anime Action-RPG Combat Controller System (§3, §4, §12 & §15).
 *
 * Runs deterministically at 60 Hz inside `fixedUpdate` (priority 8, right before
 * `CharacterControllerSystem` priority 10) and drives custom action movement via
 * `ICharacterStateOverrideHandler` so standard M3 exploration movement is 100%
 * untouched whenever the player is outside an attack/dodge/stagger state.
 */
export class PlayerCombatSystem implements ISystem {
  public readonly id = 'player-combat-fixed';
  public readonly phase = 'fixedUpdate' as const;
  public readonly priority = 8;

  public readonly entityId: EntityId;

  private equippedWeapon: WeaponDefinition;
  private dodgeProfile: DodgeProfileConfig;

  private phaseState: CombatPhaseId = 'idle';
  private activeMove: AttackMoveDefinition | null = null;
  private activeMoveElapsedSec = 0;
  private activeComboIndex = 0; // 0, 1, 2 for 3-stage light combo
  private attackFacingYawRad = 0;

  // Input buffering & cooldowns
  private bufferedLightSec = 0;
  private bufferedHeavySec = 0;
  private bufferedDodgeSec = 0;
  private basicHoldChargeSec = 0;
  private holdHeavyTriggeredThisPress = false;
  private postAttackCooldownSec = 0;

  // Dodge state & simple 2-charge evasion cadence
  private dodgeElapsedSec = 0;
  private dodgeDirX = 0;
  private dodgeDirZ = 1;
  private dodgeYawRad = 0;
  private dodgeChargesRemaining: number;
  private dodgeRechargeTimerSec = 0;

  // Stagger / Defeat state
  private staggerRemainingSec = 0;
  private staggerKnockVx = 0;
  private staggerKnockVz = 0;
  private defeatRespawnTimerSec = 0;

  // Hitstop & rolling combo display counter
  private hitstopRemainingSec = 0;
  private comboHitCount = 0;
  private comboResetTimerSec = 0;

  private readonly swingRecord: ActiveSwingRecord = {
    swingId: 0,
    hitEntities: new Set<EntityId>(),
  };

  private readonly combatOverrideHandler: ICharacterStateOverrideHandler;
  private readonly dodgeOverrideHandler: ICharacterStateOverrideHandler;
  private readonly stunnedOverrideHandler: ICharacterStateOverrideHandler;

  public constructor(
    private readonly world: World,
    private readonly input: InputManager,
    private readonly controller: CharacterControllerSystem,
    private readonly visualRig: CharacterVisualRig,
    private readonly healthService: HealthSystemService,
    private readonly hitDetection: HitDetectionService,
    private readonly targeting: TargetingSystem,
    private readonly eventBus: EventBus<EngineEventMap>,
    options?: {
      readonly initialWeapon?: WeaponDefinition;
      readonly dodgeProfile?: Partial<DodgeProfileConfig>;
      readonly maxHealth?: number;
    },
  ) {
    this.entityId = this.controller.entityId;
    this.equippedWeapon = options?.initialWeapon ?? AETHER_ASTRAL_BLADE_WEAPON;
    this.dodgeProfile = {
      ...DEFAULT_WAYFARER_DODGE_PROFILE,
      ...options?.dodgeProfile,
    };
    this.dodgeChargesRemaining = this.dodgeProfile.maxConsecutiveDashes;

    const tf = this.controller.getTransformSnapshot();
    const initX = tf?.currX ?? 0;
    const initY = tf?.currY ?? 0;
    const initZ = tf?.currZ ?? 0;
    const initYaw = tf?.currYawRad ?? 0;

    this.world.addComponent(this.entityId, CombatantComponent, {
      faction: 'player',
      archetypeId: 'ar0xia-wayfarer',
      displayName: 'Wayfarer',
      x: initX,
      y: initY,
      z: initZ,
      yawRad: initYaw,
      hurtboxHeightM: 1.72,
      hurtboxRadiusM: 0.34,
      targetable: true,
      activePhase: 'idle',
    });

    this.world.addComponent(
      this.entityId,
      HealthComponent,
      createHealthData({
        maxHealth: options?.maxHealth ?? 120,
        maxPoise: 65,
        poiseRegenPerSec: 18,
        postHitGraceDurationSec: 0.38,
        outOfCombatRegenDelaySec: 6.5,
        outOfCombatRegenPerSec: 6.0,
      }),
    );

    // Register decoupled locomotion override handlers on CharacterControllerSystem
    this.combatOverrideHandler = {
      stateId: 'combat',
      updateFixed: (dtSec: number) => this.stepCombatMoveFixed(dtSec),
    };
    this.dodgeOverrideHandler = {
      stateId: 'dodge',
      updateFixed: (dtSec: number) => this.stepDodgeFixed(dtSec),
    };
    this.stunnedOverrideHandler = {
      stateId: 'stunned',
      updateFixed: (dtSec: number) => this.stepStaggerOrDefeatFixed(dtSec),
    };

    this.controller.registerStateOverride(this.combatOverrideHandler);
    this.controller.registerStateOverride(this.dodgeOverrideHandler);
    this.controller.registerStateOverride(this.stunnedOverrideHandler);
  }

  public setWeapon(weapon: WeaponDefinition): void {
    this.equippedWeapon = weapon;
  }

  public getWeapon(): WeaponDefinition {
    return this.equippedWeapon;
  }

  public getTelemetry(): PlayerCombatTelemetry {
    const hp = this.world.getComponent(this.entityId, HealthComponent);
    return {
      combatPhase: this.phaseState,
      activeMoveLabel:
        this.phaseState === 'dodge'
          ? 'Dodge Evade'
          : this.phaseState === 'hit-stagger'
            ? 'Hit Stagger'
            : this.phaseState === 'defeated'
              ? 'Defeated'
              : (this.activeMove?.label ?? 'Ready'),
      comboStage: this.activeMove ? this.activeComboIndex + 1 : 0,
      comboHitCounter: this.comboHitCount,
      currentHealth: Math.round(hp?.currentHealth ?? 120),
      maxHealth: hp?.maxHealth ?? 120,
      dodgeChargesAvailable: this.dodgeChargesRemaining,
      maxDodgeCharges: this.dodgeProfile.maxConsecutiveDashes,
      dodgeCooldownRemainingSec: Number(this.dodgeRechargeTimerSec.toFixed(2)),
      equippedWeaponName: this.equippedWeapon.displayName,
    };
  }

  /**
   * Called when an enemy attack lands on the player (not evaded by dodge i-frames).
   */
  public notifyDamaged(causedStagger: boolean, causedDefeat: boolean, knockVx: number, knockVz: number): void {
    if (causedDefeat) {
      this.enterDefeatedState();
      return;
    }

    // Interrupt windup/recovery on heavy/staggering enemy strikes
    if (causedStagger || this.phaseState === 'idle' || this.phaseState === 'attack-recovery') {
      this.activeMove = null;
      this.phaseState = 'hit-stagger';
      this.staggerRemainingSec = 0.28;
      this.staggerKnockVx = knockVx * 0.65;
      this.staggerKnockVz = knockVz * 0.65;

      const hp = this.world.getComponent(this.entityId, HealthComponent);
      if (hp) hp.isDodgeInvulnerable = false;

      this.visualRig.animationController?.playClipOverride(['HitReact', 'Land'], {
        crossFadeSec: 0.05,
        timeScale: 1.0,
        loop: false,
      });
      this.controller.triggerStateOverride('stunned');
    }
  }

  /**
   * Resets combat state & restores full HP when player triggers `[R]` respawn.
   */
  public resetAndRevive(): void {
    this.activeMove = null;
    this.phaseState = 'idle';
    this.bufferedLightSec = 0;
    this.bufferedHeavySec = 0;
    this.bufferedDodgeSec = 0;
    this.postAttackCooldownSec = 0;
    this.dodgeChargesRemaining = this.dodgeProfile.maxConsecutiveDashes;
    this.dodgeRechargeTimerSec = 0;
    this.staggerRemainingSec = 0;
    this.defeatRespawnTimerSec = 0;
    this.hitstopRemainingSec = 0;
    this.comboHitCount = 0;
    this.comboResetTimerSec = 0;
    this.healthService.reviveFullHealth(this.entityId);
    this.visualRig.animationController?.clearClipOverride();
    this.controller.cancelStateOverride();
  }

  public execute(world: World, context: SystemTickContext): void {
    const dt = context.dtSec;
    const tf = this.controller.getTransformSnapshot();
    const st = this.controller.getStateSnapshot();
    const combatant = world.getComponent(this.entityId, CombatantComponent);
    const hp = world.getComponent(this.entityId, HealthComponent);
    if (!tf || !st || !combatant || !hp) return;

    // Keep shared ECS combatant spatial coordinates synced with authoritative character pose
    combatant.x = tf.currX;
    combatant.y = tf.currY;
    combatant.z = tf.currZ;
    combatant.yawRad = tf.currYawRad;
    combatant.activePhase = this.phaseState;

    // Tick health timers & gentle out-of-combat recovery
    this.healthService.tickEntityTimers(this.entityId, dt);

    // Tick cooldowns & input buffers
    if (this.postAttackCooldownSec > 0) {
      this.postAttackCooldownSec = Math.max(0, this.postAttackCooldownSec - dt);
    }
    if (this.bufferedLightSec > 0) {
      this.bufferedLightSec = Math.max(0, this.bufferedLightSec - dt);
    }
    if (this.bufferedHeavySec > 0) {
      this.bufferedHeavySec = Math.max(0, this.bufferedHeavySec - dt);
    }
    if (this.bufferedDodgeSec > 0) {
      this.bufferedDodgeSec = Math.max(0, this.bufferedDodgeSec - dt);
    }
    if (this.hitstopRemainingSec > 0) {
      this.hitstopRemainingSec = Math.max(0, this.hitstopRemainingSec - dt);
    }

    // Recharge dodge charges smoothly
    if (this.dodgeChargesRemaining < this.dodgeProfile.maxConsecutiveDashes) {
      this.dodgeRechargeTimerSec -= dt;
      if (this.dodgeRechargeTimerSec <= 0) {
        this.dodgeChargesRemaining = this.dodgeProfile.maxConsecutiveDashes;
        this.dodgeRechargeTimerSec = 0;
      }
    }

    // Decay combo counter after 3.2s out of hits
    if (this.comboHitCount > 0) {
      this.comboResetTimerSec -= dt;
      if (this.comboResetTimerSec <= 0) {
        this.comboHitCount = 0;
        this.eventBus.emit('combat:combo-updated', { hitCount: 0, stageLabel: '' });
      }
    }

    // Ignore combat inputs when Free Diagnostic Camera mode disables player control or when defeated
    if (!this.controller.isEnabled || hp.defeated || this.phaseState === 'defeated') {
      return;
    }

    // A low ceiling can keep the capsule crouched after C is released. Do not
    // start standing attack/dodge poses until headroom permits standing.
    if (st.crouched && this.phaseState === 'idle') return;
    const snap = this.input.state;

    // Buffer discrete presses (`0.28s` responsive buffer window!)
    if (snap.dodgeJustPressed) {
      this.bufferedDodgeSec = 0.24;
    }
    if (snap.heavyAttackJustPressed) {
      this.bufferedHeavySec = 0.28;
    }
    if (snap.basicAttackJustPressed) {
      this.bufferedLightSec = 0.28;
      this.basicHoldChargeSec = 0;
      this.holdHeavyTriggeredThisPress = false;
    }

    // Optional LMB hold-to-Heavy charge (`>= 0.36s` continuous hold triggers Heavy Attack!)
    if (snap.basicAttackHeld) {
      this.basicHoldChargeSec += dt;
      if (!this.holdHeavyTriggeredThisPress && this.basicHoldChargeSec >= 0.36) {
        this.holdHeavyTriggeredThisPress = true;
        this.bufferedHeavySec = 0.28;
        this.bufferedLightSec = 0;
      }
    } else {
      this.basicHoldChargeSec = 0;
      this.holdHeavyTriggeredThisPress = false;
    }

    // 1. Highest priority: Directional Dodge (can cancel idle/locomotion OR attack after `dodgeCancelAfterSec`)
    if (
      this.bufferedDodgeSec > 0 &&
      this.dodgeChargesRemaining > 0 &&
      st.grounded &&
      this.canTriggerDodgeNow()
    ) {
      this.startDirectionalDodge(tf.currYawRad, st.moveDirWorldX, st.moveDirWorldZ);
      return;
    }

    // 2. Starting attacks from standard locomotion (`phaseState === 'idle'`)
    if (this.phaseState === 'idle' && st.grounded && this.postAttackCooldownSec <= 0) {
      if (this.bufferedHeavySec > 0) {
        this.startAttackMove(this.equippedWeapon.heavyAttack, 0);
      } else if (this.bufferedLightSec > 0) {
        this.startAttackMove(this.equippedWeapon.lightCombo[0], 0);
      }
    }
  }

  private canTriggerDodgeNow(): boolean {
    if (this.phaseState === 'idle') return true;
    if (
      (this.phaseState === 'attack-windup' ||
        this.phaseState === 'attack-active' ||
        this.phaseState === 'attack-recovery') &&
      this.activeMove !== null &&
      this.activeMoveElapsedSec >= this.activeMove.dodgeCancelAfterSec
    ) {
      return true;
    }
    return false;
  }

  private startDirectionalDodge(
    currentYawRad: number,
    moveDirWorldX: number,
    moveDirWorldZ: number,
  ): void {
    this.bufferedDodgeSec = 0;
    this.bufferedLightSec = 0;
    this.bufferedHeavySec = 0;
    this.activeMove = null;

    this.dodgeChargesRemaining = Math.max(0, this.dodgeChargesRemaining - 1);
    this.dodgeRechargeTimerSec =
      this.dodgeChargesRemaining === 0
        ? this.dodgeProfile.chainRecoveryCooldownSec
        : this.dodgeProfile.singleDashCooldownSec;

    const moveLen = Math.hypot(moveDirWorldX, moveDirWorldZ);
    if (moveLen > 0.1) {
      this.dodgeDirX = moveDirWorldX / moveLen;
      this.dodgeDirZ = moveDirWorldZ / moveLen;
    } else {
      // Neutral press dashes forward in current facing direction (+Z local)
      this.dodgeDirX = Math.sin(currentYawRad);
      this.dodgeDirZ = Math.cos(currentYawRad);
    }
    this.dodgeYawRad = Math.atan2(this.dodgeDirX, this.dodgeDirZ);
    this.dodgeElapsedSec = 0;
    this.phaseState = 'dodge';

    const hp = this.world.getComponent(this.entityId, HealthComponent);
    if (hp) {
      hp.isDodgeInvulnerable = true;
    }

    this.visualRig.animationController?.playClipOverride(this.dodgeProfile.clipAliases, {
      crossFadeSec: 0.05,
      timeScale: 1.0,
      loop: false,
    });
    this.controller.triggerStateOverride('dodge');

    const tf = this.controller.getTransformSnapshot();
    this.eventBus.emit('combat:dodge-triggered', {
      entityId: this.entityId,
      x: tf?.currX ?? 0,
      y: tf?.currY ?? 0,
      z: tf?.currZ ?? 0,
      dirX: this.dodgeDirX,
      dirZ: this.dodgeDirZ,
    });
  }

  private startAttackMove(move: AttackMoveDefinition, comboIndex: number): void {
    const tf = this.controller.getTransformSnapshot();
    const st = this.controller.getStateSnapshot();
    if (!tf || !st) return;

    this.bufferedLightSec = 0;
    this.bufferedHeavySec = 0;
    this.activeMove = move;
    this.activeMoveElapsedSec = 0;
    this.activeComboIndex = comboIndex;
    this.phaseState = 'attack-windup';

    const hasMoveInput = Math.hypot(st.moveDirWorldX, st.moveDirWorldZ) > 0.1;
    this.attackFacingYawRad = this.targeting.resolveMeleeAttackYaw(
      this.world,
      tf.currX,
      tf.currZ,
      tf.currYawRad,
      hasMoveInput,
      st.moveDirWorldX,
      st.moveDirWorldZ,
    );

    this.hitDetection.beginNewSwing(this.swingRecord);

    const hp = this.world.getComponent(this.entityId, HealthComponent);
    if (hp) {
      hp.isDodgeInvulnerable = false;
    }

    this.visualRig.animationController?.playClipOverride(move.clipAliases, {
      crossFadeSec: 0.06,
      timeScale: move.animTimeScale,
      loop: false,
    });
    this.controller.triggerStateOverride('combat');

    this.eventBus.emit('combat:attack-started', {
      attackerEntityId: this.entityId,
      faction: 'player',
      moveId: move.id,
      attackKind: move.kind,
      originX: tf.currX,
      originY: tf.currY,
      originZ: tf.currZ,
      yawRad: this.attackFacingYawRad,
    });
  }

  private stepCombatMoveFixed(dtSec: number): {
    readonly finished: boolean;
    readonly desiredVelX: number;
    readonly desiredVelY: number;
    readonly desiredVelZ: number;
    readonly desiredYawRad?: number;
  } {
    const move = this.activeMove;
    if (!move) {
      this.phaseState = 'idle';
      this.visualRig.animationController?.clearClipOverride();
      return { finished: true, desiredVelX: 0, desiredVelY: -0.15, desiredVelZ: 0 };
    }

    // Subtle anime impact hitstop slows attacker timer slightly for weighty tactile feel
    const effectiveDt = this.hitstopRemainingSec > 0 ? dtSec * 0.25 : dtSec;
    this.activeMoveElapsedSec += effectiveDt;
    const t = this.activeMoveElapsedSec;

    // 1. Update combat subphase strictly synchronized to move timing windows
    if (t < move.activeStartSec) {
      this.phaseState = 'attack-windup';
    } else if (t <= move.activeEndSec) {
      this.phaseState = 'attack-active';
    } else {
      this.phaseState = 'attack-recovery';
    }

    // 2. Active Hitbox Window ONLY during `[activeStartSec, activeEndSec]` (§12)
    if (this.phaseState === 'attack-active') {
      const tf = this.controller.getTransformSnapshot();
      if (tf) {
        const hitSummary = this.hitDetection.evaluateActiveMeleeWindow(
          {
            attackerEntityId: this.entityId,
            attackerFaction: 'player',
            footX: tf.currX,
            footY: tf.currY,
            footZ: tf.currZ,
            yawRad: this.attackFacingYawRad,
            baseAttackPower: this.equippedWeapon.baseAttackPower,
          },
          move,
          this.swingRecord,
        );

        if (hitSummary.hitsLanded > 0) {
          this.comboHitCount += hitSummary.hitsLanded;
          this.comboResetTimerSec = 3.2;
          this.hitstopRemainingSec = Math.max(
            this.hitstopRemainingSec,
            hitSummary.maxHitstopSec,
          );
          this.eventBus.emit('combat:combo-updated', {
            hitCount: this.comboHitCount,
            stageLabel: move.label,
          });
        }
      }
    }

    // 3. Check buffered Combo Chain transition (`Attack1 -> Attack2 -> Attack3` or `-> Heavy`)
    if (t >= move.comboChainReadySec && t <= move.comboWindowEndSec) {
      if (this.bufferedHeavySec > 0 && move.kind !== 'heavy') {
        this.startAttackMove(this.equippedWeapon.heavyAttack, 0);
        return this.computeLungeOutput(this.activeMove!);
      }
      if (
        this.bufferedLightSec > 0 &&
        move.kind !== 'heavy' &&
        this.activeComboIndex < this.equippedWeapon.lightCombo.length - 1
      ) {
        const nextIdx = this.activeComboIndex + 1;
        this.startAttackMove(this.equippedWeapon.lightCombo[nextIdx]!, nextIdx);
        return this.computeLungeOutput(this.activeMove!);
      }
    }

    // 4. Allow responsive movement cancel during late recovery if WASD is held
    const st = this.controller.getStateSnapshot();
    const hasMove = st ? Math.hypot(st.moveDirWorldX, st.moveDirWorldZ) > 0.15 : false;
    if (t >= move.moveCancelAfterSec && hasMove && this.bufferedLightSec <= 0) {
      this.finishAttackMove(move);
      return { finished: true, desiredVelX: 0, desiredVelY: -0.15, desiredVelZ: 0 };
    }

    // 5. Complete move at `totalDurationSec`
    if (t >= move.totalDurationSec) {
      this.finishAttackMove(move);
      return { finished: true, desiredVelX: 0, desiredVelY: -0.15, desiredVelZ: 0 };
    }

    return this.computeLungeOutput(move);
  }

  private computeLungeOutput(move: AttackMoveDefinition): {
    readonly finished: false;
    readonly desiredVelX: number;
    readonly desiredVelY: number;
    readonly desiredVelZ: number;
    readonly desiredYawRad: number;
  } {
    let lungeSpeed = 0;
    if (
      this.activeMoveElapsedSec >= move.lungeStartSec &&
      this.activeMoveElapsedSec <= move.lungeEndSec
    ) {
      const span = Math.max(0.01, move.lungeEndSec - move.lungeStartSec);
      const u = (this.activeMoveElapsedSec - move.lungeStartSec) / span;
      lungeSpeed = move.lungeSpeedMps * (1 - u * 0.65);
    }

    return {
      finished: false,
      desiredVelX: Math.sin(this.attackFacingYawRad) * lungeSpeed,
      desiredVelY: -0.15,
      desiredVelZ: Math.cos(this.attackFacingYawRad) * lungeSpeed,
      desiredYawRad: this.attackFacingYawRad,
    };
  }

  private finishAttackMove(completedMove: AttackMoveDefinition): void {
    if (completedMove.kind === 'light-3' || completedMove.kind === 'heavy') {
      this.postAttackCooldownSec = this.equippedWeapon.postComboCooldownSec;
    } else {
      this.postAttackCooldownSec = 0.06;
    }
    this.activeMove = null;
    this.phaseState = 'idle';
    this.visualRig.animationController?.clearClipOverride();
  }

  private stepDodgeFixed(dtSec: number): {
    readonly finished: boolean;
    readonly desiredVelX: number;
    readonly desiredVelY: number;
    readonly desiredVelZ: number;
    readonly desiredYawRad?: number;
  } {
    this.dodgeElapsedSec += dtSec;
    const hp = this.world.getComponent(this.entityId, HealthComponent);
    if (hp) {
      hp.isDodgeInvulnerable =
        this.dodgeElapsedSec >= this.dodgeProfile.iframeStartSec &&
        this.dodgeElapsedSec <= this.dodgeProfile.iframeEndSec;
    }

    if (this.dodgeElapsedSec >= this.dodgeProfile.durationSec) {
      if (hp) hp.isDodgeInvulnerable = false;
      this.phaseState = 'idle';
      this.visualRig.animationController?.clearClipOverride();

      // If player buffered an attack mid-dodge, transition immediately into counter-slash!
      if (this.bufferedHeavySec > 0) {
        this.startAttackMove(this.equippedWeapon.heavyAttack, 0);
        return this.computeLungeOutput(this.activeMove!);
      }
      if (this.bufferedLightSec > 0) {
        this.startAttackMove(this.equippedWeapon.lightCombo[0], 0);
        return this.computeLungeOutput(this.activeMove!);
      }

      return {
        finished: true,
        desiredVelX: this.dodgeDirX * this.dodgeProfile.endSpeedMps,
        desiredVelY: -0.15,
        desiredVelZ: this.dodgeDirZ * this.dodgeProfile.endSpeedMps,
        desiredYawRad: this.dodgeYawRad,
      };
    }

    const u = Math.min(1, this.dodgeElapsedSec / this.dodgeProfile.durationSec);
    // Smooth cubic ease-out burst so dash starts snappy and settles gracefully
    const ease = 1 - u * u;
    const speed =
      this.dodgeProfile.endSpeedMps +
      (this.dodgeProfile.peakSpeedMps - this.dodgeProfile.endSpeedMps) * ease;

    return {
      finished: false,
      desiredVelX: this.dodgeDirX * speed,
      desiredVelY: -0.15,
      desiredVelZ: this.dodgeDirZ * speed,
      desiredYawRad: this.dodgeYawRad,
    };
  }

  private stepStaggerOrDefeatFixed(dtSec: number): {
    readonly finished: boolean;
    readonly desiredVelX: number;
    readonly desiredVelY: number;
    readonly desiredVelZ: number;
  } {
    if (this.phaseState === 'defeated') {
      this.defeatRespawnTimerSec -= dtSec;
      if (this.defeatRespawnTimerSec <= 0) {
        this.controller.respawnAtOrigin();
        this.resetAndRevive();
        return { finished: true, desiredVelX: 0, desiredVelY: -0.15, desiredVelZ: 0 };
      }
      return { finished: false, desiredVelX: 0, desiredVelY: -0.15, desiredVelZ: 0 };
    }

    this.staggerRemainingSec -= dtSec;
    this.staggerKnockVx *= Math.exp(-10.0 * dtSec);
    this.staggerKnockVz *= Math.exp(-10.0 * dtSec);

    if (this.staggerRemainingSec <= 0) {
      this.phaseState = 'idle';
      this.visualRig.animationController?.clearClipOverride();
      return { finished: true, desiredVelX: 0, desiredVelY: -0.15, desiredVelZ: 0 };
    }

    return {
      finished: false,
      desiredVelX: this.staggerKnockVx,
      desiredVelY: -0.15,
      desiredVelZ: this.staggerKnockVz,
    };
  }

  private enterDefeatedState(): void {
    this.activeMove = null;
    this.phaseState = 'defeated';
    this.defeatRespawnTimerSec = 2.6;
    const hp = this.world.getComponent(this.entityId, HealthComponent);
    if (hp) hp.isDodgeInvulnerable = false;

    this.visualRig.animationController?.playClipOverride(['Defeat', 'Land'], {
      crossFadeSec: 0.08,
      timeScale: 1.0,
      loop: false,
    });
    this.controller.triggerStateOverride('stunned');
  }
}
