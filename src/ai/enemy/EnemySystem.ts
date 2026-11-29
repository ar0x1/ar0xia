import { DistanceCadence } from "../../core/DistanceCadence";
import { disposeInstanceHierarchy } from "../../assets/EnvironmentAssetPipeline";
import * as THREE from "three/webgpu";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  type AnimationStateDescriptor,
  CharacterAnimationController,
  DEFAULT_ANIMATION_STATE_TABLE,
} from "../../animation/CharacterAnimationController";
import type { AssetHandle, AssetManager } from "../../assets/AssetManager";
import type { EnvironmentAssetPipeline } from "../../assets/EnvironmentAssetPipeline";
import {
  shortestAngleDelta,
  wrapAnglePi,
} from "../../character/CharacterControllerSystem";
import type { CharacterActionStateId } from "../../character/CharacterStates";
import type { EntityId } from "../../core/ecs/Entity";
import type { ISystem, SystemTickContext } from "../../core/ecs/System";
import type { World } from "../../core/ecs/World";
import type { EngineEventMap } from "../../core/EngineEvents";
import type { EventBus } from "../../core/EventBus";
import {
  CombatantComponent,
  type DamageOutcome,
} from "../../gameplay/combat/CombatTypes";
import {
  createHealthData,
  HealthComponent,
  type HealthSystemService,
} from "../../gameplay/combat/HealthComponent";
import {
  type ActiveSwingRecord,
  type HitDetectionService,
} from "../../gameplay/combat/HitDetectionService";
import { GROUPS_ENEMY_CHARACTER } from "../../physics/CollisionGroups";
import type {
  CharacterPhysicsController,
  PhysicsWorld,
} from "../../physics/PhysicsWorld";
import { TerrainHeightfield } from "../../rendering/environment/TerrainHeightfield";
import type { MaterialLibrary } from "../../rendering/MaterialLibrary";
import {
  DEFAULT_REGION_01_ENEMY_SPAWNS,
  type EnemyAIStateId,
  type EnemySpawnPlacement,
} from "./EnemyTypes";

export interface EnemyHudSnapshot {
  entityId: EntityId;
  displayName: string;
  encounterRole?: "boss" | "elite";
  aiState: EnemyAIStateId;
  worldX: number;
  worldY: number;
  worldZ: number;
  currentHealth: number;
  maxHealth: number;
  poiseRatio: number;
  isTelegraphingAttack: boolean;
  visibleOnHud: boolean;
}

interface EnemyRuntimeInstance {
  activeMove: import("../../gameplay/combat/CombatTypes").AttackMoveDefinition;
  patternIndex: number;
  readonly cadence: DistanceCadence;
  distanceToPlayer: number;
  animationDebt: number;
  readonly spawn: EnemySpawnPlacement;
  readonly entityId: EntityId;
  readonly physicsCtrl: CharacterPhysicsController;
  readonly rootGroup: THREE.Group;
  readonly flashColor: THREE.Color;
  readonly animCtrl: CharacterAnimationController | null;
  readonly swingRecord: ActiveSwingRecord;

  aiState: EnemyAIStateId;
  stateTimerSec: number;
  attackCooldownRemainingSec: number;
  patrolIndex: number;
  stuckTimerSec: number;
  steerBiasRad: number;

  prevX: number;
  prevY: number;
  prevZ: number;
  currX: number;
  currY: number;
  currZ: number;
  prevYawRad: number;
  currYawRad: number;
  velX: number;
  velY: number;
  velZ: number;
  knockVx: number;
  knockVz: number;

  emittedAttackStart: boolean;
  hitFlashRemainingSec: number;
  hudSnapshot: EnemyHudSnapshot;
}

const ENEMY_ANIM_DESCRIPTORS: readonly AnimationStateDescriptor[] = [
  ...DEFAULT_ANIMATION_STATE_TABLE,
];

/**
 * Modular Enemy Archetype, 9-State AI & Melee Attack System (§8, §9, §10 & §12).
 *
 * - Runs AI & collision-aware Rapier KCC movement deterministically at 60 Hz in `fixedUpdate`.
 * - Interpolates visual poses, hit-flash feedback, and skeletal animations smoothly in `postUpdate`.
 * - Implements all 9 states: `idle`, `patrol`, `detect`, `alert`, `approach`, `attack`,
 *   `recover`, `staggered`, and `defeated`.
 */
export class EnemySystem implements ISystem {
  public readonly id = "enemy-ai-and-combat-fixed";
  public readonly phase = "fixedUpdate" as const;
  public readonly priority = 14;

  public readonly renderSyncSystem: ISystem;

  private readonly rootContainer = new THREE.Group();
  private readonly instances: EnemyRuntimeInstance[] = [];
  private readonly instanceByEntityId = new Map<
    EntityId,
    EnemyRuntimeInstance
  >();
  private readonly hudSnapshots: EnemyHudSnapshot[] = [];
  private readonly ownedHandles: AssetHandle<unknown>[] = [];
  private gltfCache = new Map<string, AssetHandle<GLTF>>();
  private disposed = false;
  private activationPredicate: ((x: number, z: number) => boolean) | null =
    null;
  public setActivationPredicate(
    predicate: (x: number, z: number) => boolean,
  ): void {
    this.activationPredicate = predicate;
  }

  public constructor(
    private readonly world: World,
    private readonly scene: THREE.Scene,
    private readonly physicsWorld: PhysicsWorld,
    private readonly heightfield: TerrainHeightfield,
    private readonly assetManager: AssetManager,
    private readonly assetPipeline: EnvironmentAssetPipeline,
    private readonly materialLibrary: MaterialLibrary,
    private readonly healthService: HealthSystemService,
    private readonly hitDetection: HitDetectionService,
    private readonly eventBus: EventBus<EngineEventMap>,
    private readonly playerEntityId: EntityId,
    private readonly ownsMaterialLibrary = false,
  ) {
    this.rootContainer.name = "M5_OpenWorldEnemiesRoot";
    this.scene.add(this.rootContainer);

    this.renderSyncSystem = {
      id: "enemy-visual-sync-post",
      phase: "postUpdate",
      priority: 18,
      execute: (_w: World, ctx: SystemTickContext): void => {
        this.syncVisualsPostUpdate(ctx.dtSec, ctx.alpha);
      },
    };
  }

  public get activeLivingCount(): number {
    let n = 0;
    for (let i = 0; i < this.instances.length; i += 1) {
      if (this.instances[i]!.aiState !== "defeated") n += 1;
    }
    return n;
  }

  public get totalSpawnedCount(): number {
    return this.instances.length;
  }

  public getEnemyState(entityId: EntityId): EnemyAIStateId | undefined {
    return this.instanceByEntityId.get(entityId)?.aiState;
  }

  public getSpawnId(entityId: EntityId): string | null {
    return this.instanceByEntityId.get(entityId)?.spawn.spawnId ?? null;
  }

  public getEnemyEntityIds(): readonly EntityId[] {
    return Array.from(this.instanceByEntityId.keys());
  }

  public getHudSnapshots(): readonly EnemyHudSnapshot[] {
    return this.hudSnapshots;
  }

  public async initSpawns(
    placements: readonly EnemySpawnPlacement[] = DEFAULT_REGION_01_ENEMY_SPAWNS,
  ): Promise<void> {
    for (let i = 0; i < placements.length; i += 1) {
      if (this.disposed) break;
      await this.spawnEnemy(placements[i]!);
    }
  }

  public async spawnEnemy(spawn: EnemySpawnPlacement): Promise<EntityId> {
    const arch = spawn.archetype;
    if (this.disposed) return -1;
    // Await source data BEFORE creating any ECS, physics or instance resources.
    // Region cancellation/shutdown can safely dispose this system while loading.
    let handle = this.gltfCache.get(arch.modelAssetId);
    if (!handle) {
      try {
        const loaded = await this.assetPipeline.loadGltf(
          arch.modelAssetId,
          arch.modelUrl,
          { castShadow: true, receiveShadow: true },
        );
        if (this.disposed) {
          loaded.release();
          return -1;
        }
        handle = loaded;
        this.gltfCache.set(arch.modelAssetId, loaded);
      } catch {
        if (this.disposed) return -1;
      }
    }
    const footX = spawn.anchorX;
    const footZ = spawn.anchorZ;
    const footY = this.heightfield.sampleHeight(footX, footZ) + 0.05;

    const entityId = this.world.createEntity();

    this.world.addComponent(entityId, CombatantComponent, {
      faction: "enemy",
      archetypeId: arch.id,
      displayName: arch.displayName,
      x: footX,
      y: footY,
      z: footZ,
      yawRad: spawn.initialYawRad,
      hurtboxHeightM: arch.capsuleHeightM,
      hurtboxRadiusM: arch.capsuleRadiusM,
      targetable: true,
      activePhase: "idle",
    });

    this.world.addComponent(
      entityId,
      HealthComponent,
      createHealthData({
        maxHealth: arch.maxHealth,
        maxPoise: arch.maxPoise,
        poiseRegenPerSec: 12,
        postHitGraceDurationSec: 0.0,
        outOfCombatRegenDelaySec: 10.0,
        outOfCombatRegenPerSec: 8.0,
      }),
    );

    const physicsCtrl = this.physicsWorld.createCharacterController({
      footX,
      footY,
      footZ,
      radius: arch.capsuleRadiusM,
      totalHeight: arch.capsuleHeightM,
      collisionGroups: GROUPS_ENEMY_CHARACTER,
    });
    this.physicsWorld.registerHurtboxCollider(physicsCtrl.collider, entityId);

    // Individual TSL flash Color uniform per construct so hit-flash & telegraph glow never bleed across enemies
    const flashColor = new THREE.Color(0x000000);
    const visualMat = this.materialLibrary.createAnimeCharacterMaterial(
      `m5:mat:enemy-${spawn.spawnId}-${entityId}`,
      { vertexColors: true, rimColorHex: 0xf43f5e, flashColor },
    );

    const rootGroup = new THREE.Group();
    rootGroup.name = `Enemy_${spawn.spawnId}`;
    rootGroup.position.set(footX, footY, footZ);
    rootGroup.rotation.set(0, spawn.initialYawRad, 0);

    if (arch.visualProfile) {
      rootGroup.scale.setScalar(arch.capsuleHeightM / 1.92);
      const box = (
        name: string,
        w: number,
        h: number,
        d: number,
        x: number,
        y: number,
        z: number,
      ) => {
        const geo = new THREE.BoxGeometry(w, h, d);
        const c = new THREE.Color(
            arch.visualProfile === "warden"
              ? 0x527676
              : arch.visualProfile === "keeper"
                ? 0x758078
                : arch.visualProfile === "lancer"
                  ? 0x8eaa86
                  : 0x699ca9,
          ),
          colors = new Float32Array(geo.attributes.position!.count * 3);
        for (let i = 0; i < geo.attributes.position!.count; i++)
          c.toArray(colors, i * 3);
        geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
        this.ownedHandles.push(
          this.assetManager.registerImmediate(
            `regional:geo:${spawn.spawnId}:${entityId}:${name}`,
            "geometry",
            geo,
            { bytes: 1024, dispose: (g) => g.dispose() },
          ),
        );
        const mesh = new THREE.Mesh(geo, visualMat);
        mesh.name = name;
        mesh.position.set(x, y, z);
        rootGroup.add(mesh);
      };
      if (arch.visualProfile === "lancer")
        box("Reed standard", 0.08, 2.3, 0.08, -0.52, 1.3, 0);
      if (arch.visualProfile === "keeper" || arch.visualProfile === "warden") {
        box("Stone mantle", 1.2, 0.3, 0.6, 0, 1.45, 0);
        box("Flood crown", 0.65, 0.35, 0.45, 0, 2, 0);
      }
      if (arch.visualProfile === "skimmer") {
        box("Left hydrofoil", 0.9, 0.12, 0.4, -0.55, 0.8, 0);
        box("Right hydrofoil", 0.9, 0.12, 0.4, 0.55, 0.8, 0);
      }
      if (arch.visualProfile === "warden") {
        box("Left bell yoke", 0.2, 1.4, 0.3, -0.65, 1.35, 0);
        box("Right bell yoke", 0.2, 1.4, 0.3, 0.65, 1.35, 0);
      }
    }
    let animCtrl: CharacterAnimationController | null = null;
    try {
      if (!handle)
        throw new Error("Prototype source unavailable; use existing fallback");
      const clonedModel = this.assetPipeline.instantiateSkinnedGltfScene(
        handle,
        () => visualMat,
      );
      clonedModel.traverse((node) => {
        if ((node as THREE.Mesh).isMesh) {
          node.castShadow = true;
          node.receiveShadow = true;
          node.frustumCulled = false;
        }
      });

      const bbox = new THREE.Box3().setFromObject(clonedModel);
      if (Number.isFinite(bbox.min.y) && Math.abs(bbox.min.y) > 0.002) {
        clonedModel.position.y = -bbox.min.y;
      }

      rootGroup.add(clonedModel);
      animCtrl = new CharacterAnimationController(
        clonedModel,
        handle.data.animations,
        ENEMY_ANIM_DESCRIPTORS,
      );
      animCtrl.transitionTo("idle", 0);
    } catch {
      const fallback = this.buildArticulatedFallbackConstruct(
        visualMat,
        spawn.spawnId,
      );
      rootGroup.add(fallback);
    }

    this.rootContainer.add(rootGroup);

    const hudSnapshot: EnemyHudSnapshot = {
      entityId,
      displayName: arch.displayName,
      encounterRole: arch.encounterRole,
      aiState: "idle",
      worldX: footX,
      worldY: footY + arch.capsuleHeightM + 0.25,
      worldZ: footZ,
      currentHealth: arch.maxHealth,
      maxHealth: arch.maxHealth,
      poiseRatio: 1.0,
      isTelegraphingAttack: false,
      visibleOnHud: false,
    };

    const inst: EnemyRuntimeInstance = {
      activeMove: arch.primaryAttack,
      patternIndex: 0,
      spawn,
      entityId,
      physicsCtrl,
      rootGroup,
      flashColor,
      animCtrl,
      swingRecord: { swingId: 0, hitEntities: new Set<EntityId>() },
      aiState: "idle",
      stateTimerSec: 0.8 + (entityId % 3) * 0.4,
      attackCooldownRemainingSec: 0,
      patrolIndex: 0,
      stuckTimerSec: 0,
      steerBiasRad: 0,
      prevX: footX,
      prevY: footY,
      prevZ: footZ,
      cadence: new DistanceCadence(),
      distanceToPlayer: 0,
      animationDebt: 0,
      currX: footX,
      currY: footY,
      currZ: footZ,
      prevYawRad: spawn.initialYawRad,
      currYawRad: spawn.initialYawRad,
      velX: 0,
      velY: 0,
      velZ: 0,
      knockVx: 0,
      knockVz: 0,
      emittedAttackStart: false,
      hitFlashRemainingSec: 0,
      hudSnapshot,
    };

    this.instances.push(inst);
    this.instanceByEntityId.set(entityId, inst);
    this.hudSnapshots.push(hudSnapshot);
    return entityId;
  }

  /**
   * Applies hit-flash, knockback impulse, aggro wake-up, and stagger/defeat transitions.
   */
  public notifyEnemyDamaged(
    entityId: EntityId,
    outcome: DamageOutcome,
    knockbackVx: number,
    knockbackVz: number,
  ): void {
    const inst = this.instanceByEntityId.get(entityId);
    if (!inst) return;

    inst.hitFlashRemainingSec = 0.14;

    if (outcome.causedDefeat) {
      this.transitionState(inst, "defeated");
      inst.knockVx = knockbackVx * 0.45;
      inst.knockVz = knockbackVz * 0.45;
      this.physicsWorld.unregisterHurtboxCollider(inst.physicsCtrl.collider);
      inst.animCtrl?.playClipOverride(["Defeat"], {
        crossFadeSec: 0.06,
        timeScale: 1.0,
        loop: false,
      });
      return;
    }

    inst.knockVx = knockbackVx;
    inst.knockVz = knockbackVz;

    if (outcome.causedStagger) {
      this.transitionState(inst, "staggered");
      inst.animCtrl?.playClipOverride(["Stagger"], {
        crossFadeSec: 0.05,
        timeScale: 1.0,
        loop: false,
      });
    } else if (inst.aiState === "idle" || inst.aiState === "patrol") {
      // Immediately alert if struck from outside normal detection cone!
      this.transitionState(inst, "alert");
      inst.animCtrl?.playClipOverride(["Alert"], {
        crossFadeSec: 0.06,
        timeScale: 1.0,
        loop: false,
      });
    }
  }

  public execute(world: World, context: SystemTickContext): void {
    if (this.disposed) return;
    const dt = context.dtSec;

    const playerCombatant = world.getComponent(
      this.playerEntityId,
      CombatantComponent,
    );
    const playerHealth = world.getComponent(
      this.playerEntityId,
      HealthComponent,
    );
    const playerAlive = Boolean(
      playerCombatant && playerHealth && !playerHealth.defeated,
    );
    const px = playerCombatant?.x ?? 0;
    const py = playerCombatant?.y ?? 0;
    const pz = playerCombatant?.z ?? 0;

    for (let i = 0; i < this.instances.length; i += 1) {
      const inst = this.instances[i]!;
      if (
        this.activationPredicate &&
        !this.activationPredicate(inst.currX, inst.currZ)
      ) {
        inst.rootGroup.visible = false;
        inst.hudSnapshot.visibleOnHud = false;
        const c = this.world.getComponent(inst.entityId, CombatantComponent);
        if (c) c.targetable = false;
        continue;
      }
      inst.distanceToPlayer = Math.hypot(inst.currX - px, inst.currZ - pz);
      const stepDt = inst.cadence.take(
        dt,
        inst.distanceToPlayer,
        inst.aiState !== "idle" && inst.aiState !== "patrol",
      );
      if (stepDt) this.stepEnemyFixed(inst, stepDt, playerAlive, px, py, pz);
      else {
        inst.prevX = inst.currX;
        inst.prevY = inst.currY;
        inst.prevZ = inst.currZ;
        inst.prevYawRad = inst.currYawRad;
      }
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    for (let i = 0; i < this.instances.length; i += 1) {
      const inst = this.instances[i]!;
      inst.animCtrl?.dispose();
      disposeInstanceHierarchy(inst.rootGroup);
      this.physicsWorld.unregisterHurtboxCollider(inst.physicsCtrl.collider);
      inst.physicsCtrl.dispose();
      this.world.destroyEntity(inst.entityId);
    }
    this.instances.length = 0;
    this.instanceByEntityId.clear();
    this.hudSnapshots.length = 0;

    this.rootContainer.removeFromParent();
    this.rootContainer.clear();

    for (const handle of this.gltfCache.values()) {
      handle.release();
    }
    this.gltfCache.clear();

    for (let i = this.ownedHandles.length - 1; i >= 0; i -= 1) {
      this.ownedHandles[i]!.release();
    }
    this.ownedHandles.length = 0;
    if (this.ownsMaterialLibrary) this.materialLibrary.dispose();
  }

  private stepEnemyFixed(
    inst: EnemyRuntimeInstance,
    dt: number,
    playerAlive: boolean,
    px: number,
    py: number,
    pz: number,
  ): void {
    inst.prevX = inst.currX;
    inst.prevY = inst.currY;
    inst.prevZ = inst.currZ;
    inst.prevYawRad = inst.currYawRad;

    const arch = inst.spawn.archetype;
    this.healthService.tickEntityTimers(inst.entityId, dt);

    if (inst.attackCooldownRemainingSec > 0) {
      inst.attackCooldownRemainingSec = Math.max(
        0,
        inst.attackCooldownRemainingSec - dt,
      );
    }
    if (inst.hitFlashRemainingSec > 0) {
      inst.hitFlashRemainingSec = Math.max(0, inst.hitFlashRemainingSec - dt);
    }

    // Decay external knockback velocity smoothly
    inst.knockVx *= Math.exp(-9.5 * dt);
    inst.knockVz *= Math.exp(-9.5 * dt);
    if (Math.hypot(inst.knockVx, inst.knockVz) < 0.05) {
      inst.knockVx = 0;
      inst.knockVz = 0;
    }

    // 9. DEFEATED state: hold collapsed pose, then cleanly respawn at anchor after respawnDelaySec
    if (inst.aiState === "defeated") {
      inst.stateTimerSec += dt;
      if (inst.stateTimerSec >= arch.respawnDelaySec) {
        this.respawnEnemyAtAnchor(inst);
      } else if (Math.hypot(inst.knockVx, inst.knockVz) > 0.06) {
        const moveRes = inst.physicsCtrl.move(
          inst.knockVx * dt,
          -0.25 * dt,
          inst.knockVz * dt,
          true,
        );
        inst.currX = moveRes.footX;
        inst.currY = moveRes.footY;
        inst.currZ = moveRes.footZ;
      }
      this.syncEnemyComponents(inst);
      return;
    }

    const toPlayerX = px - inst.currX;
    const toPlayerZ = pz - inst.currZ;
    const distToPlayer = Math.hypot(toPlayerX, toPlayerZ);
    const distFromAnchor = Math.hypot(
      inst.currX - inst.spawn.anchorX,
      inst.currZ - inst.spawn.anchorZ,
    );

    let desiredMoveVx = 0;
    let desiredMoveVz = 0;
    let desiredYaw = inst.currYawRad;
    let turnSpeed = 7.5;

    switch (inst.aiState) {
      // 1. IDLE
      case "idle": {
        inst.stateTimerSec -= dt;
        if (this.canDetectPlayer(inst, playerAlive, distToPlayer, px, py, pz)) {
          this.transitionState(inst, "detect");
        } else if (
          inst.stateTimerSec <= 0 &&
          inst.spawn.patrolOffsets.length > 1
        ) {
          inst.patrolIndex =
            (inst.patrolIndex + 1) % inst.spawn.patrolOffsets.length;
          this.transitionState(inst, "patrol");
        }
        break;
      }

      // 2. PATROL
      case "patrol": {
        if (this.canDetectPlayer(inst, playerAlive, distToPlayer, px, py, pz)) {
          this.transitionState(inst, "detect");
          break;
        }
        const wp = inst.spawn.patrolOffsets[inst.patrolIndex] ?? [0, 0];
        const tx = inst.spawn.anchorX + wp[0];
        const tz = inst.spawn.anchorZ + wp[1];
        const dx = tx - inst.currX;
        const dz = tz - inst.currZ;
        const dWp = Math.hypot(dx, dz);
        if (dWp < 0.75) {
          this.transitionState(inst, "idle");
          inst.stateTimerSec = arch.idlePauseSec;
        } else {
          const dirAngle = Math.atan2(dx, dz) + inst.steerBiasRad;
          desiredYaw = dirAngle;
          desiredMoveVx = Math.sin(dirAngle) * arch.patrolSpeedMps;
          desiredMoveVz = Math.cos(dirAngle) * arch.patrolSpeedMps;
        }
        break;
      }

      // 3. DETECT PLAYER
      case "detect": {
        inst.stateTimerSec += dt;
        if (distToPlayer > 0.05) {
          desiredYaw = Math.atan2(toPlayerX, toPlayerZ);
        }
        turnSpeed = 12.0;
        if (!playerAlive) {
          this.transitionState(inst, "idle");
        } else if (inst.stateTimerSec >= arch.detectDurationSec) {
          this.transitionState(inst, "alert");
          inst.animCtrl?.playClipOverride(["Alert"], {
            crossFadeSec: 0.06,
            timeScale: 1.0,
            loop: false,
          });
        }
        break;
      }

      // 4. ALERT
      case "alert": {
        inst.stateTimerSec += dt;
        if (distToPlayer > 0.05) {
          desiredYaw = Math.atan2(toPlayerX, toPlayerZ);
        }
        turnSpeed = 12.0;
        if (!playerAlive) {
          inst.animCtrl?.clearClipOverride();
          this.transitionState(inst, "idle");
        } else if (inst.stateTimerSec >= arch.alertDurationSec) {
          inst.animCtrl?.clearClipOverride();
          this.transitionState(inst, "approach");
        }
        break;
      }

      // 5. APPROACH PLAYER
      case "approach": {
        if (
          !playerAlive ||
          distToPlayer > arch.loseAggroRangeM ||
          distFromAnchor > arch.leashRangeM
        ) {
          // Combat ends cleanly when player leaves aggro/leash radius -> return to patrol/idle!
          inst.patrolIndex = 0;
          this.transitionState(inst, "patrol");
          break;
        }

        if (distToPlayer > 0.05) {
          desiredYaw = Math.atan2(toPlayerX, toPlayerZ);
        }
        turnSpeed = 11.0;

        if (
          distToPlayer <= arch.attackRangeM &&
          inst.attackCooldownRemainingSec <= 0
        ) {
          this.startEnemyAttack(inst, desiredYaw);
          break;
        }

        // Approach to melee range, or hold combat spacing with subtle strafe while attack cools down
        if (distToPlayer > arch.attackRangeM * 0.86) {
          const moveYaw = desiredYaw + inst.steerBiasRad;
          desiredMoveVx = Math.sin(moveYaw) * arch.approachSpeedMps;
          desiredMoveVz = Math.cos(moveYaw) * arch.approachSpeedMps;
        } else {
          // Subtle lateral circling so enemy never tries to push inside player's capsule
          const sideSign = inst.entityId % 2 === 0 ? 1 : -1;
          const strafeYaw = desiredYaw + sideSign * (Math.PI * 0.5);
          desiredMoveVx = Math.sin(strafeYaw) * 1.15;
          desiredMoveVz = Math.cos(strafeYaw) * 1.15;
        }
        break;
      }

      // 6. ATTACK (Telegraph preparation -> Active Hitbox -> Recovery transition)
      case "attack": {
        const move = inst.activeMove;
        inst.stateTimerSec += dt;
        const t = inst.stateTimerSec;

        // Track player lightly during early windup (`0 .. 0.28s`), then lock strike direction so player can dodge out of the arc!
        if (t < move.activeStartSec * 0.65 && distToPlayer > 0.05) {
          desiredYaw = Math.atan2(toPlayerX, toPlayerZ);
          turnSpeed = 8.5;
        } else {
          desiredYaw = inst.currYawRad;
        }

        // Lunge step during strike commitment
        if (
          t >= move.lungeStartSec &&
          t <= move.lungeEndSec &&
          distToPlayer > 1.05
        ) {
          desiredMoveVx = Math.sin(inst.currYawRad) * move.lungeSpeedMps;
          desiredMoveVz = Math.cos(inst.currYawRad) * move.lungeSpeedMps;
        }

        // Active hitbox ONLY during `[activeStartSec, activeEndSec]`
        if (t >= move.activeStartSec && t <= move.activeEndSec) {
          this.hitDetection.evaluateActiveMeleeWindow(
            {
              attackerEntityId: inst.entityId,
              attackerFaction: "enemy",
              footX: inst.currX,
              footY: inst.currY,
              footZ: inst.currZ,
              yawRad: inst.currYawRad,
              baseAttackPower: arch.baseAttackPower,
            },
            move,
            inst.swingRecord,
          );
        }

        if (t >= move.totalDurationSec) {
          inst.animCtrl?.clearClipOverride();
          inst.attackCooldownRemainingSec = arch.attackCooldownSec;
          this.transitionState(inst, "recover");
        }
        break;
      }

      // 7. RECOVER
      case "recover": {
        inst.stateTimerSec += dt;
        if (distToPlayer > 0.05) {
          desiredYaw = Math.atan2(toPlayerX, toPlayerZ);
          turnSpeed = 5.0;
        }
        if (inst.stateTimerSec >= arch.recoverDurationSec) {
          this.transitionState(inst, playerAlive ? "approach" : "idle");
          if (!playerAlive) inst.stateTimerSec = arch.idlePauseSec;
        }
        break;
      }

      // 8. STAGGERED
      case "staggered": {
        inst.stateTimerSec += dt;
        if (inst.stateTimerSec >= arch.staggerDurationSec) {
          inst.animCtrl?.clearClipOverride();
          this.transitionState(inst, playerAlive ? "approach" : "idle");
        }
        break;
      }
    }

    // Water & steep-drop safety guard: prevent AI from stepping into deep unwalkable water
    const nextProbeX = inst.currX + (desiredMoveVx + inst.knockVx) * dt * 4.0;
    const nextProbeZ = inst.currZ + (desiredMoveVz + inst.knockVz) * dt * 4.0;
    const probeGroundY = this.heightfield.sampleHeight(nextProbeX, nextProbeZ);
    if (probeGroundY < TerrainHeightfield.WATER_LEVEL_Y + 0.15) {
      desiredMoveVx = 0;
      desiredMoveVz = 0;
      if (inst.aiState === "patrol") {
        inst.patrolIndex =
          (inst.patrolIndex + 1) % inst.spawn.patrolOffsets.length;
      }
    }

    // Execute Rapier KinematicCharacterController movement + gravity
    inst.velX = desiredMoveVx + inst.knockVx;
    inst.velZ = desiredMoveVz + inst.knockVz;
    inst.velY = Math.max(-24.0, inst.velY - 24.0 * dt);

    const moveRes = inst.physicsCtrl.move(
      inst.velX * dt,
      inst.velY * dt,
      inst.velZ * dt,
      true,
    );
    if (moveRes.grounded) {
      inst.velY = -0.15;
    }

    // Stuck-avoidance steering around rocks, trees, and ruin pillars
    const intendedDist = Math.hypot(desiredMoveVx, desiredMoveVz) * dt;
    const actualDist = Math.hypot(moveRes.appliedDx, moveRes.appliedDz);
    if (intendedDist > 0.015 && actualDist < intendedDist * 0.35) {
      inst.stuckTimerSec += dt;
      if (inst.stuckTimerSec > 0.25) {
        inst.steerBiasRad = inst.entityId % 2 === 0 ? 0.95 : -0.95;
        if (inst.aiState === "patrol" && inst.stuckTimerSec > 0.9) {
          inst.patrolIndex =
            (inst.patrolIndex + 1) % inst.spawn.patrolOffsets.length;
          inst.stuckTimerSec = 0;
        }
      }
    } else {
      inst.stuckTimerSec = Math.max(0, inst.stuckTimerSec - dt * 2);
      inst.steerBiasRad *= Math.exp(-4.0 * dt);
    }

    inst.currX = moveRes.footX;
    inst.currY = moveRes.footY;
    inst.currZ = moveRes.footZ;

    // Smooth orientation update
    const deltaYaw = shortestAngleDelta(inst.currYawRad, desiredYaw);
    const maxStep = turnSpeed * dt;
    if (Math.abs(deltaYaw) <= maxStep) {
      inst.currYawRad = wrapAnglePi(desiredYaw);
    } else {
      inst.currYawRad = wrapAnglePi(
        inst.currYawRad + Math.sign(deltaYaw) * maxStep,
      );
    }

    this.syncEnemyComponents(inst);
  }

  private canDetectPlayer(
    inst: EnemyRuntimeInstance,
    playerAlive: boolean,
    distToPlayer: number,
    px: number,
    py: number,
    pz: number,
  ): boolean {
    if (!playerAlive || distToPlayer > inst.spawn.archetype.detectRangeM)
      return false;
    return this.physicsWorld.hasLineOfSight(
      inst.currX,
      inst.currY + 1.4,
      inst.currZ,
      px,
      py + 1.1,
      pz,
    );
  }

  private startEnemyAttack(
    inst: EnemyRuntimeInstance,
    targetYaw: number,
  ): void {
    const patterns = inst.spawn.archetype.attackPatterns;
    const move =
      patterns?.[inst.patternIndex++ % patterns.length] ??
      inst.spawn.archetype.primaryAttack;
    inst.activeMove = move;
    inst.currYawRad = wrapAnglePi(targetYaw);
    this.transitionState(inst, "attack");
    this.hitDetection.beginNewSwing(inst.swingRecord);

    inst.animCtrl?.playClipOverride(move.clipAliases, {
      crossFadeSec: 0.07,
      timeScale: move.animTimeScale,
      loop: false,
    });

    this.eventBus.emit("combat:attack-started", {
      attackerEntityId: inst.entityId,
      faction: "enemy",
      moveId: move.id,
      attackKind: "enemy-melee",
      originX: inst.currX,
      originY: inst.currY,
      originZ: inst.currZ,
      yawRad: inst.currYawRad,
    });
  }

  private respawnEnemyAtAnchor(inst: EnemyRuntimeInstance): void {
    const x = inst.spawn.anchorX;
    const z = inst.spawn.anchorZ;
    const y = this.heightfield.sampleHeight(x, z) + 0.05;

    inst.physicsCtrl.teleportFootPosition(x, y, z);
    this.physicsWorld.registerHurtboxCollider(
      inst.physicsCtrl.collider,
      inst.entityId,
    );
    this.healthService.reviveFullHealth(inst.entityId);

    inst.prevX = x;
    inst.prevY = y;
    inst.prevZ = z;
    inst.currX = x;
    inst.currY = y;
    inst.currZ = z;
    inst.prevYawRad = inst.spawn.initialYawRad;
    inst.currYawRad = inst.spawn.initialYawRad;
    inst.velX = 0;
    inst.velY = 0;
    inst.velZ = 0;
    inst.knockVx = 0;
    inst.knockVz = 0;
    inst.rootGroup.visible = true;
    inst.animCtrl?.clearClipOverride();
    this.transitionState(inst, "idle");
    inst.stateTimerSec = inst.spawn.archetype.idlePauseSec;
  }

  private transitionState(
    inst: EnemyRuntimeInstance,
    next: EnemyAIStateId,
  ): void {
    inst.aiState = next;
    inst.stateTimerSec = 0;
  }

  private syncEnemyComponents(inst: EnemyRuntimeInstance): void {
    const c = this.world.getComponent(inst.entityId, CombatantComponent);
    const hp = this.world.getComponent(inst.entityId, HealthComponent);
    if (c) {
      c.x = inst.currX;
      c.y = inst.currY;
      c.z = inst.currZ;
      c.yawRad = inst.currYawRad;
      c.targetable = inst.aiState !== "defeated";
      c.activePhase =
        inst.aiState === "attack"
          ? inst.stateTimerSec < inst.activeMove.activeStartSec
            ? "attack-windup"
            : inst.stateTimerSec <= inst.activeMove.activeEndSec
              ? "attack-active"
              : "attack-recovery"
          : inst.aiState === "staggered"
            ? "hit-stagger"
            : inst.aiState === "defeated"
              ? "defeated"
              : "idle";
    }

    const hud = inst.hudSnapshot;
    hud.aiState = inst.aiState;
    hud.worldX = inst.currX;
    hud.worldY = inst.currY + inst.spawn.archetype.capsuleHeightM + 0.28;
    hud.worldZ = inst.currZ;
    hud.currentHealth = Math.round(hp?.currentHealth ?? 0);
    hud.maxHealth = hp?.maxHealth ?? inst.spawn.archetype.maxHealth;
    hud.poiseRatio = hp
      ? Math.max(0, Math.min(1, hp.currentPoise / hp.maxPoise))
      : 1;
    hud.isTelegraphingAttack =
      inst.aiState === "attack" &&
      inst.stateTimerSec < inst.activeMove.activeStartSec;
    hud.visibleOnHud =
      inst.aiState !== "defeated" &&
      (inst.aiState !== "idle" && inst.aiState !== "patrol"
        ? true
        : hud.currentHealth < hud.maxHealth);
  }

  private syncVisualsPostUpdate(dtSec: number, alpha: number): void {
    const a = Math.max(0, Math.min(1, alpha));
    for (let i = 0; i < this.instances.length; i += 1) {
      const inst = this.instances[i]!;
      if (
        this.activationPredicate &&
        !this.activationPredicate(inst.currX, inst.currZ)
      ) {
        inst.rootGroup.visible = false;
        continue;
      }
      const ix = inst.prevX + (inst.currX - inst.prevX) * a;
      const iy = inst.prevY + (inst.currY - inst.prevY) * a;
      const iz = inst.prevZ + (inst.currZ - inst.prevZ) * a;
      const iyaw = wrapAnglePi(
        inst.prevYawRad +
          shortestAngleDelta(inst.prevYawRad, inst.currYawRad) * a,
      );

      inst.rootGroup.position.set(ix, iy, iz);
      inst.rootGroup.rotation.set(0, iyaw, 0);

      // Hide collapsed construct cleanly after defeat animation settles
      if (inst.aiState === "defeated") {
        inst.rootGroup.visible = inst.stateTimerSec < 2.4;
      } else {
        inst.rootGroup.visible = true;
      }

      // Hit-flash & crimson attack telegraph emissive feedback via TSL Color uniform
      if (inst.hitFlashRemainingSec > 0) {
        inst.flashColor.setRGB(0.75, 0.85, 1.0);
      } else if (inst.hudSnapshot.isTelegraphingAttack) {
        inst.flashColor.setRGB(0.45, 0.05, 0.14);
      } else {
        inst.flashColor.setRGB(0, 0, 0);
      }

      // Map AI state to underlying locomotion state when no combat clip override is active
      const planarSpeed = Math.hypot(inst.velX, inst.velZ);
      let animState: CharacterActionStateId = "idle";
      if (inst.aiState === "patrol") animState = "walk";
      else if (inst.aiState === "approach") {
        animState = planarSpeed > 2.6 ? "run" : "walk";
      } else if (
        inst.aiState === "attack" ||
        inst.aiState === "alert" ||
        inst.aiState === "staggered" ||
        inst.aiState === "defeated"
      ) {
        animState = "combat";
      }

      inst.animationDebt += dtSec;
      const interval =
        inst.distanceToPlayer <= 75 || animState === "combat"
          ? 0
          : inst.distanceToPlayer <= 160
            ? 0.25
            : 0.5;
      if (inst.animationDebt >= interval) {
        inst.animCtrl?.syncAndStep(
          animState,
          planarSpeed,
          Math.min(0.5, inst.animationDebt),
        );
        inst.animationDebt = 0;
      }
    }
  }

  private buildArticulatedFallbackConstruct(
    material: THREE.Material,
    spawnId: string,
  ): THREE.Group {
    const g = new THREE.Group();
    g.name = `FallbackHollowConstruct_${spawnId}`;

    const torsoGeo = new THREE.CylinderGeometry(0.26, 0.18, 0.92, 6);
    torsoGeo.translate(0, 1.15, 0);
    const headGeo = new THREE.OctahedronGeometry(0.18, 0);
    headGeo.translate(0, 1.76, 0);
    const bladeGeo = new THREE.BoxGeometry(0.06, 0.12, 0.82);
    bladeGeo.translate(-0.34, 1.02, 0.42);

    this.ownedHandles.push(
      this.assetManager.registerImmediate(
        `m5:geo:enemy-fb-torso-${spawnId}`,
        "geometry",
        torsoGeo,
        { bytes: 1024, dispose: (x) => x.dispose() },
      ),
      this.assetManager.registerImmediate(
        `m5:geo:enemy-fb-head-${spawnId}`,
        "geometry",
        headGeo,
        { bytes: 512, dispose: (x) => x.dispose() },
      ),
      this.assetManager.registerImmediate(
        `m5:geo:enemy-fb-blade-${spawnId}`,
        "geometry",
        bladeGeo,
        { bytes: 512, dispose: (x) => x.dispose() },
      ),
    );

    g.add(new THREE.Mesh(torsoGeo, material));
    g.add(new THREE.Mesh(headGeo, material));
    g.add(new THREE.Mesh(bladeGeo, material));
    return g;
  }
}
