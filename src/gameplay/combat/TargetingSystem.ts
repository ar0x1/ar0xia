import type { ThirdPersonCameraSystem } from '../../character/ThirdPersonCameraSystem';
import type { EntityId } from '../../core/ecs/Entity';
import type { ISystem, SystemTickContext } from '../../core/ecs/System';
import type { World } from '../../core/ecs/World';
import type { EngineEventMap } from '../../core/EngineEvents';
import type { EventBus } from '../../core/EventBus';
import type { InputManager } from '../../core/input/InputManager';
import type { PhysicsWorld } from '../../physics/PhysicsWorld';
import { CombatantComponent } from './CombatTypes';
import { HealthComponent } from './HealthComponent';

export interface TargetingConfig {
  readonly maxLockOnAcquireRangeM: number;
  readonly maxLockOnMaintainRangeM: number;
  readonly softMeleeAssistRangeM: number;
}

export const DEFAULT_TARGETING_CONFIG: TargetingConfig = {
  maxLockOnAcquireRangeM: 16.5,
  maxLockOnMaintainRangeM: 21.0,
  softMeleeAssistRangeM: 5.2,
};

interface CandidateEntry {
  entityId: EntityId;
  distM: number;
  angleScore: number;
  x: number;
  y: number;
  z: number;
  title: string;
}

/**
 * Modular Combat Targeting & Optional Lock-On System (§11 Targeting Foundation).
 *
 * - Scans living, targetable enemy entities in range with zero per-frame allocations.
 * - Supports optional Hard Lock-On (`Right Click` / `Middle Click` / `U`), target
 *   cycling (`Tab` / `N`), automatic handoff or release when a target is defeated or
 *   exceeds maintain range, and subtle Soft Melee Assist for unlocked action combat.
 */
export class TargetingSystem implements ISystem {
  public readonly id = 'combat-targeting';
  public readonly phase = 'postUpdate' as const;
  public readonly priority = 25;

  public readonly config: TargetingConfig;

  private lockedTargetId: EntityId | null = null;
  private nearestEnemyId: EntityId | null = null;
  private nearestEnemyDistM = Infinity;
  private readonly candidates: CandidateEntry[] = [];
  private readonly lockPosScratch = { x: 0, y: 0, z: 0 };

  public constructor(
    private readonly playerEntityId: EntityId,
    private readonly input: InputManager,
    private readonly physicsWorld: PhysicsWorld | null,
    private readonly eventBus: EventBus<EngineEventMap>,
    private readonly cameraSystem: ThirdPersonCameraSystem | null,
    configOverrides?: Partial<TargetingConfig>,
  ) {
    this.config = {
      ...DEFAULT_TARGETING_CONFIG,
      ...configOverrides,
    };
  }

  public get isLockedOn(): boolean {
    return this.lockedTargetId !== null;
  }

  public get lockedTargetEntityId(): EntityId | null {
    return this.lockedTargetId;
  }

  public get nearestEnemyDistanceM(): number {
    return this.nearestEnemyDistM;
  }

  public clearLockOn(): void {
    if (this.lockedTargetId !== null) {
      this.lockedTargetId = null;
      this.cameraSystem?.setLockOnTargetPosition(null);
      this.eventBus.emit('combat:target-changed', {
        locked: false,
        targetEntityId: null,
        targetTitle: null,
      });
    }
  }

  /**
   * Resolves the best world-space attack facing yaw (`+Z` forward) for a melee swing:
   * 1. If hard-locked onto a valid target -> face locked target directly.
   * 2. If player holds directional movement (`hasMoveInput`) -> face input direction.
   * 3. If nearby enemy is within `softMeleeAssistRangeM` -> softly snap toward enemy.
   * 4. Otherwise -> preserve current character yaw.
   */
  public resolveMeleeAttackYaw(
    world: World,
    playerX: number,
    playerZ: number,
    currentYawRad: number,
    hasMoveInput: boolean,
    moveDirWorldX: number,
    moveDirWorldZ: number,
  ): number {
    if (this.lockedTargetId !== null) {
      const tc = world.getComponent(this.lockedTargetId, CombatantComponent);
      const th = world.getComponent(this.lockedTargetId, HealthComponent);
      if (tc && th && !th.defeated && tc.targetable) {
        const dx = tc.x - playerX;
        const dz = tc.z - playerZ;
        if (Math.hypot(dx, dz) > 0.08) {
          return Math.atan2(dx, dz);
        }
      }
    }

    if (hasMoveInput && Math.hypot(moveDirWorldX, moveDirWorldZ) > 0.1) {
      return Math.atan2(moveDirWorldX, moveDirWorldZ);
    }

    if (
      this.nearestEnemyId !== null &&
      this.nearestEnemyDistM <= this.config.softMeleeAssistRangeM
    ) {
      const nc = world.getComponent(this.nearestEnemyId, CombatantComponent);
      const nh = world.getComponent(this.nearestEnemyId, HealthComponent);
      if (nc && nh && !nh.defeated && nc.targetable) {
        const dx = nc.x - playerX;
        const dz = nc.z - playerZ;
        if (Math.hypot(dx, dz) > 0.08) {
          return Math.atan2(dx, dz);
        }
      }
    }

    return currentYawRad;
  }

  public execute(world: World, _context: SystemTickContext): void {
    const playerCombatant = world.getComponent(this.playerEntityId, CombatantComponent);
    if (!playerCombatant) return;

    const px = playerCombatant.x;
    const py = playerCombatant.y;
    const pz = playerCombatant.z;

    // Camera forward horizontal direction (camera looks along (-sinYaw, *, -cosYaw))
    const camYaw = this.cameraSystem ? this.cameraSystem.yawRad : playerCombatant.yawRad + Math.PI;
    const camFwdX = -Math.sin(camYaw);
    const camFwdZ = -Math.cos(camYaw);

    // 1. Gather living enemy candidates
    this.candidates.length = 0;
    this.nearestEnemyId = null;
    this.nearestEnemyDistM = Infinity;

    world.each2(CombatantComponent, HealthComponent, (entityId, combatant, health) => {
      if (entityId === this.playerEntityId) return;
      if (combatant.faction !== 'enemy' || !combatant.targetable || health.defeated) return;

      const dx = combatant.x - px;
      const dy = combatant.y - py;
      const dz = combatant.z - pz;
      const dist = Math.hypot(dx, dy, dz);

      if (dist < this.nearestEnemyDistM) {
        this.nearestEnemyDistM = dist;
        this.nearestEnemyId = entityId;
      }

      if (dist <= this.config.maxLockOnMaintainRangeM) {
        const horiz = Math.hypot(dx, dz);
        const dot = horiz > 0.05 ? (dx / horiz) * camFwdX + (dz / horiz) * camFwdZ : 1.0;
        this.candidates.push({
          entityId,
          distM: dist,
          angleScore: dist - dot * 3.5,
          x: combatant.x,
          y: combatant.y + combatant.hurtboxHeightM * 0.65,
          z: combatant.z,
          title: combatant.displayName,
        });
      }
    });

    this.candidates.sort((a, b) => a.angleScore - b.angleScore);

    // 2. Validate existing lock-on target (defeated or out of range -> hand off or clear)
    if (this.lockedTargetId !== null) {
      const activeEntry = this.candidates.find((c) => c.entityId === this.lockedTargetId);
      if (!activeEntry) {
        // Attempt smooth handoff to another nearby enemy within acquire range; otherwise unlock
        const replacement = this.candidates.find(
          (c) => c.distM <= this.config.maxLockOnAcquireRangeM,
        );
        if (replacement) {
          this.setLockedTarget(replacement);
        } else {
          this.clearLockOn();
        }
      }
    }

    // 3. Handle player Lock-On toggle (`Right Click` / `Middle Click` / `U`) & Target Switch (`Tab` / `N`)
    const snap = this.input.state;
    if (snap.lockOnJustPressed) {
      if (this.lockedTargetId !== null) {
        this.clearLockOn();
      } else {
        const best = this.candidates.find((c) => {
          if (c.distM > this.config.maxLockOnAcquireRangeM) return false;
          if (!this.physicsWorld) return true;
          return this.physicsWorld.hasLineOfSight(px, py + 1.3, pz, c.x, c.y, c.z);
        });
        if (best) {
          this.setLockedTarget(best);
        }
      }
    } else if (snap.switchTargetJustPressed && this.candidates.length > 0) {
      const inRange = this.candidates.filter(
        (c) => c.distM <= this.config.maxLockOnAcquireRangeM,
      );
      if (inRange.length > 0) {
        if (this.lockedTargetId === null) {
          this.setLockedTarget(inRange[0]!);
        } else if (inRange.length > 1) {
          const curIdx = inRange.findIndex((c) => c.entityId === this.lockedTargetId);
          const nextIdx = (curIdx + 1) % inRange.length;
          this.setLockedTarget(inRange[nextIdx]!);
        }
      }
    }

    // 4. Sync lock-on world position to ThirdPersonCameraSystem
    if (this.lockedTargetId !== null) {
      const active = this.candidates.find((c) => c.entityId === this.lockedTargetId);
      if (active) {
        this.lockPosScratch.x = active.x;
        this.lockPosScratch.y = active.y;
        this.lockPosScratch.z = active.z;
        this.cameraSystem?.setLockOnTargetPosition(this.lockPosScratch);
      }
    } else {
      this.cameraSystem?.setLockOnTargetPosition(null);
    }
  }

  private setLockedTarget(entry: CandidateEntry): void {
    this.lockedTargetId = entry.entityId;
    this.eventBus.emit('combat:target-changed', {
      locked: true,
      targetEntityId: entry.entityId,
      targetTitle: entry.title,
    });
  }
}
