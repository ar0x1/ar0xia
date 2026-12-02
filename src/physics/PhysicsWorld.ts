import RAPIER from "@dimforge/rapier3d-simd-compat";
import * as THREE from "three/webgpu";
import type { EntityId } from "../core/ecs/Entity";
import type { ISystem, SystemTickContext } from "../core/ecs/System";
import type { World } from "../core/ecs/World";
import {
  GROUPS_CAMERA_QUERY,
  GROUPS_GROUND_PROBE_QUERY,
  GROUPS_HITBOX_QUERY,
  GROUPS_LOW_OBSTACLE,
  GROUPS_PLAYER_CHARACTER,
  GROUPS_STATIC_ENVIRONMENT,
} from "./CollisionGroups";

let rapierInitPromise: Promise<void> | null = null;

export async function ensureRapierInitialized(): Promise<void> {
  if (!rapierInitPromise) {
    rapierInitPromise = RAPIER.init();
  }
  await rapierInitPromise;
}

export interface CharacterCapsuleOptions {
  readonly footX: number;
  readonly footY: number;
  readonly footZ: number;
  readonly radius?: number;
  readonly totalHeight?: number;
  readonly skinOffset?: number;
  readonly maxSlopeClimbDeg?: number;
  readonly minSlopeSlideDeg?: number;
  readonly autostepMaxHeight?: number;
  readonly autostepMinWidth?: number;
  readonly snapToGroundDistance?: number;
  readonly collisionGroups?: number;
}

export interface CharacterMoveResult {
  readonly appliedDx: number;
  readonly appliedDy: number;
  readonly appliedDz: number;
  readonly footX: number;
  readonly footY: number;
  readonly footZ: number;
  readonly grounded: boolean;
  readonly hitCeiling: boolean;
  readonly groundNormalX: number;
  readonly groundNormalY: number;
  readonly groundNormalZ: number;
  readonly groundSlopeRad: number;
}

export interface GroundProbeResult {
  readonly hit: boolean;
  readonly distance: number;
  readonly normalX: number;
  readonly normalY: number;
  readonly normalZ: number;
  readonly slopeRad: number;
}

/**
 * Encapsulates a character's Rapier kinematic RigidBody, Capsule Collider,
 * and KinematicCharacterController completely decoupled from any 3D mesh.
 */
export class CharacterPhysicsController {
  public readonly radius: number;
  public halfHeight: number;
  private readonly standingHalfHeight: number;
  private crouched = false;
  public readonly skinOffset: number;
  public readonly snapDistance: number;

  private readonly snapQuat = new THREE.Quaternion();
  private readonly desiredVec = { x: 0, y: 0, z: 0 };
  private readonly nextPos = { x: 0, y: 0, z: 0 };
  private readonly probeRay = new RAPIER.Ray(
    { x: 0, y: 0, z: 0 },
    { x: 0, y: -1, z: 0 },
  );
  private readonly moveResultMutable = {
    appliedDx: 0,
    appliedDy: 0,
    appliedDz: 0,
    footX: 0,
    footY: 0,
    footZ: 0,
    grounded: false,
    hitCeiling: false,
    groundNormalX: 0,
    groundNormalY: 1,
    groundNormalZ: 0,
    groundSlopeRad: 0,
  };
  private readonly probeResultMutable = {
    hit: false,
    distance: Infinity,
    normalX: 0,
    normalY: 1,
    normalZ: 0,
    slopeRad: 0,
  };

  private disposed = false;

  public constructor(
    private readonly rapierWorld: RAPIER.World,
    public readonly rigidBody: RAPIER.RigidBody,
    public readonly collider: RAPIER.Collider,
    public readonly kcc: RAPIER.KinematicCharacterController,
    radius: number,
    halfHeight: number,
    skinOffset: number,
    snapDistance: number,
  ) {
    this.radius = radius;
    this.halfHeight = halfHeight;
    this.standingHalfHeight = halfHeight;
    this.skinOffset = skinOffset;
    this.snapDistance = snapDistance;
    void this.snapQuat;
  }

  public get isCrouched(): boolean {
    return this.crouched;
  }

  /** Foot-preserving capsule resize; returns the resulting stance (true = crouched).
   * Refuse standing into solid geometry; ignore our own body and sensors.
   */
  public setCrouched(wanted: boolean): boolean {
    if (wanted === this.crouched || this.disposed) return this.crouched;
    const foot = { x: 0, y: 0, z: 0 };
    this.getFootPosition(foot);
    const half = wanted
      ? Math.max(0.15, (1.2 - this.radius * 2) * 0.5)
      : this.standingHalfHeight;
    if (!wanted) {
      const hit = this.rapierWorld.intersectionWithShape(
        { x: foot.x, y: foot.y + half + this.radius + this.skinOffset, z: foot.z },
        { x: 0, y: 0, z: 0, w: 1 },
        new RAPIER.Capsule(half, this.radius),
        RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
        GROUPS_PLAYER_CHARACTER,
        this.collider,
        this.rigidBody,
      );
      if (hit) return true;
    }
    this.halfHeight = half;
    this.collider.setHalfHeight(half);
    this.crouched = wanted;
    this.teleportFootPosition(foot.x, foot.y, foot.z);
    this.rapierWorld.propagateModifiedBodyPositionsToColliders();
    return this.crouched;
  }

  /** Vertical offset from foot sole (Y = 0) to capsule center. */
  public get centerOffsetFromFootY(): number {
    return this.halfHeight + this.radius + this.skinOffset;
  }

  public getFootPosition(out: { x: number; y: number; z: number }): void {
    const t = this.rigidBody.translation();
    out.x = t.x;
    out.y = t.y - this.centerOffsetFromFootY;
    out.z = t.z;
  }

  public teleportFootPosition(x: number, y: number, z: number): void {
    const cy = y + this.centerOffsetFromFootY;
    this.rigidBody.setTranslation({ x, y: cy, z }, true);
    this.rigidBody.setNextKinematicTranslation({ x, y: cy, z });
  }

  /**
   * Computes obstacle-resolved movement using Rapier's KinematicCharacterController
   * and queues the next kinematic translation for the fixed physics step.
   */
  public move(
    dx: number,
    dy: number,
    dz: number,
    enableGroundSnap: boolean,
  ): CharacterMoveResult {
    if (enableGroundSnap) {
      if (!this.kcc.snapToGroundEnabled()) {
        this.kcc.enableSnapToGround(this.snapDistance);
      }
    } else if (this.kcc.snapToGroundEnabled()) {
      this.kcc.disableSnapToGround();
    }

    this.desiredVec.x = dx;
    this.desiredVec.y = dy;
    this.desiredVec.z = dz;

    this.kcc.computeColliderMovement(
      this.collider,
      this.desiredVec,
      undefined,
      GROUPS_PLAYER_CHARACTER,
    );

    const moved = this.kcc.computedMovement();
    const cur = this.rigidBody.translation();

    this.nextPos.x = cur.x + moved.x;
    this.nextPos.y = cur.y + moved.y;
    this.nextPos.z = cur.z + moved.z;
    this.rigidBody.setNextKinematicTranslation(this.nextPos);

    let hitCeiling = false;
    let bestGroundNy = -1;
    let gnx = 0;
    let gny = 1;
    let gnz = 0;

    const collisionCount = this.kcc.numComputedCollisions();
    for (let i = 0; i < collisionCount; i += 1) {
      const col = this.kcc.computedCollision(i);
      if (!col) continue;
      if (col.normal1.y < -0.55) {
        hitCeiling = true;
      }
      if (col.normal1.y > bestGroundNy && col.normal1.y > 0.15) {
        bestGroundNy = col.normal1.y;
        gnx = col.normal1.x;
        gny = col.normal1.y;
        gnz = col.normal1.z;
      }
    }

    // Supplement with downward ground ray normal when standing or walking gently downhill
    const probe = this.probeGround(0.45);
    if (probe.hit && probe.normalY > bestGroundNy) {
      gnx = probe.normalX;
      gny = probe.normalY;
      gnz = probe.normalZ;
    }

    const clampedNy = Math.max(-1, Math.min(1, gny));

    this.moveResultMutable.appliedDx = moved.x;
    this.moveResultMutable.appliedDy = moved.y;
    this.moveResultMutable.appliedDz = moved.z;
    this.moveResultMutable.footX = this.nextPos.x;
    this.moveResultMutable.footY = this.nextPos.y - this.centerOffsetFromFootY;
    this.moveResultMutable.footZ = this.nextPos.z;
    this.moveResultMutable.grounded = this.kcc.computedGrounded();
    this.moveResultMutable.hitCeiling = hitCeiling;
    this.moveResultMutable.groundNormalX = gnx;
    this.moveResultMutable.groundNormalY = gny;
    this.moveResultMutable.groundNormalZ = gnz;
    this.moveResultMutable.groundSlopeRad = Math.acos(clampedNy);

    return this.moveResultMutable;
  }

  public probeGround(maxBelowFootDist: number = 0.5): GroundProbeResult {
    const cur =
      this.nextPos.y !== 0 || this.nextPos.x !== 0
        ? this.nextPos
        : this.rigidBody.translation();

    const originY = cur.y - this.halfHeight;
    const maxToi = this.radius + this.skinOffset + maxBelowFootDist;

    this.probeRay.origin.x = cur.x;
    this.probeRay.origin.y = originY;
    this.probeRay.origin.z = cur.z;
    this.probeRay.dir.x = 0;
    this.probeRay.dir.y = -1;
    this.probeRay.dir.z = 0;

    const hit = this.rapierWorld.castRayAndGetNormal(
      this.probeRay,
      maxToi,
      true,
      undefined,
      GROUPS_GROUND_PROBE_QUERY,
      this.collider,
      this.rigidBody,
    );

    if (!hit) {
      this.probeResultMutable.hit = false;
      this.probeResultMutable.distance = Infinity;
      this.probeResultMutable.normalX = 0;
      this.probeResultMutable.normalY = 1;
      this.probeResultMutable.normalZ = 0;
      this.probeResultMutable.slopeRad = 0;
      return this.probeResultMutable;
    }

    const distFromSole = hit.timeOfImpact - (this.radius + this.skinOffset);
    const ny = Math.max(-1, Math.min(1, hit.normal.y));
    this.probeResultMutable.hit = true;
    this.probeResultMutable.distance = distFromSole;
    this.probeResultMutable.normalX = hit.normal.x;
    this.probeResultMutable.normalY = hit.normal.y;
    this.probeResultMutable.normalZ = hit.normal.z;
    this.probeResultMutable.slopeRad = Math.acos(ny);
    return this.probeResultMutable;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.rapierWorld.removeCharacterController(this.kcc);
    this.rapierWorld.removeRigidBody(this.rigidBody);
  }
}

/**
 * M3 Rapier SIMD Physics System & Spatial Query Service (M0 Doc 03 System #08).
 *
 * Steps deterministically at 60 Hz inside `fixedUpdate` (priority 20, immediately
 * after CharacterControllerSystem priority 10) and provides zero-allocation ray/sphere
 * queries for character grounding and third-person camera obstacle avoidance.
 */
export class PhysicsWorld implements ISystem {
  public readonly id = "rapier-physics-world";
  public readonly phase = "fixedUpdate" as const;
  public readonly priority = 20;

  private readonly rapierWorld: RAPIER.World;
  private readonly staticColliders: RAPIER.Collider[] = [];
  private readonly hurtboxEntityByColliderHandle = new Map<number, EntityId>();
  private readonly hitboxSphereShape = new RAPIER.Ball(1.0);
  private readonly hitboxQueryPos = { x: 0, y: 0, z: 0 };
  private readonly cameraProbeShape = new RAPIER.Ball(0.2);
  private readonly camOrigin = { x: 0, y: 0, z: 0 };
  private readonly camIdentityRot = { x: 0, y: 0, z: 0, w: 1 };
  private readonly camDir = { x: 0, y: 0, z: 0 };
  private readonly camRay = new RAPIER.Ray(
    { x: 0, y: 0, z: 0 },
    { x: 0, y: 0, z: -1 },
  );
  private readonly rotEulerHelper = new THREE.Euler();
  private readonly rotQuatHelper = new THREE.Quaternion();

  private lastStepDurationMs = 0;
  private disposed = false;

  private constructor(gravityY: number) {
    this.rapierWorld = new RAPIER.World({ x: 0, y: gravityY, z: 0 });
  }

  public static async create(gravityY: number = -24.0): Promise<PhysicsWorld> {
    await ensureRapierInitialized();
    return new PhysicsWorld(gravityY);
  }

  public get colliderCount(): number {
    return this.rapierWorld.colliders.len();
  }

  public get lastStepMs(): number {
    return this.lastStepDurationMs;
  }

  public execute(_world: World, context: SystemTickContext): void {
    if (this.disposed) return;
    this.rapierWorld.timestep = context.dtSec;
    const t0 = performance.now();
    this.rapierWorld.step();
    this.lastStepDurationMs = performance.now() - t0;
  }

  public stepManual(dtSec: number = 1 / 60): void {
    if (this.disposed) return;
    this.rapierWorld.timestep = dtSec;
    const t0 = performance.now();
    this.rapierWorld.step();
    this.lastStepDurationMs = performance.now() - t0;
  }

  /**
   * Builds an exact static terrain trimesh collider matching `sampleHeight(x, z)`.
   */
  public addTerrainCollider(
    sampleHeight: (x: number, z: number) => number,
    worldSizeM: number = 240,
    segments: number = 128,
    centerX = 0,
    centerZ = 0,
  ): RAPIER.Collider {
    const stride = segments + 1;
    const vertices = new Float32Array(stride * stride * 3);
    const indices = new Uint32Array(segments * segments * 6);

    const halfSize = worldSizeM * 0.5;
    let vIdx = 0;
    for (let iz = 0; iz <= segments; iz += 1) {
      const z = centerZ - halfSize + (iz / segments) * worldSizeM;
      for (let ix = 0; ix <= segments; ix += 1) {
        const x = centerX - halfSize + (ix / segments) * worldSizeM;
        vertices[vIdx] = x;
        vertices[vIdx + 1] = sampleHeight(x, z);
        vertices[vIdx + 2] = z;
        vIdx += 3;
      }
    }

    let iIdx = 0;
    for (let iz = 0; iz < segments; iz += 1) {
      for (let ix = 0; ix < segments; ix += 1) {
        const a = iz * stride + ix;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        indices[iIdx] = a;
        indices[iIdx + 1] = c;
        indices[iIdx + 2] = b;
        indices[iIdx + 3] = b;
        indices[iIdx + 4] = c;
        indices[iIdx + 5] = d;
        iIdx += 6;
      }
    }

    const desc = RAPIER.ColliderDesc.trimesh(vertices, indices)
      .setFriction(0.9)
      .setCollisionGroups(GROUPS_STATIC_ENVIRONMENT);
    const collider = this.rapierWorld.createCollider(desc);
    this.staticColliders.push(collider);
    return collider;
  }

  /** Streamed statics must leave both Rapier and our owned registry. */
  public removeStaticCollider(collider: RAPIER.Collider): void {
    const i = this.staticColliders.indexOf(collider);
    if (i < 0) return;
    this.staticColliders.splice(i, 1);
    this.rapierWorld.removeCollider(collider, true);
  }

  public addStaticBox(
    centerX: number,
    centerY: number,
    centerZ: number,
    halfX: number,
    halfY: number,
    halfZ: number,
    eulerRad?: {
      readonly rx?: number;
      readonly ry?: number;
      readonly rz?: number;
    },
    occludesCamera: boolean = true,
  ): RAPIER.Collider {
    const desc = RAPIER.ColliderDesc.cuboid(halfX, halfY, halfZ)
      .setTranslation(centerX, centerY, centerZ)
      .setFriction(0.85)
      .setCollisionGroups(
        occludesCamera ? GROUPS_STATIC_ENVIRONMENT : GROUPS_LOW_OBSTACLE,
      );

    if (eulerRad) {
      this.rotEulerHelper.set(
        eulerRad.rx ?? 0,
        eulerRad.ry ?? 0,
        eulerRad.rz ?? 0,
        "XYZ",
      );
      this.rotQuatHelper.setFromEuler(this.rotEulerHelper);
      desc.setRotation({
        x: this.rotQuatHelper.x,
        y: this.rotQuatHelper.y,
        z: this.rotQuatHelper.z,
        w: this.rotQuatHelper.w,
      });
    }

    const collider = this.rapierWorld.createCollider(desc);
    this.staticColliders.push(collider);
    return collider;
  }

  public addStaticCylinder(
    centerX: number,
    centerY: number,
    centerZ: number,
    halfHeight: number,
    radius: number,
    occludesCamera: boolean = true,
  ): RAPIER.Collider {
    const desc = RAPIER.ColliderDesc.cylinder(halfHeight, radius)
      .setTranslation(centerX, centerY, centerZ)
      .setFriction(0.85)
      .setCollisionGroups(
        occludesCamera ? GROUPS_STATIC_ENVIRONMENT : GROUPS_LOW_OBSTACLE,
      );
    const collider = this.rapierWorld.createCollider(desc);
    this.staticColliders.push(collider);
    return collider;
  }

  public addStaticBall(
    centerX: number,
    centerY: number,
    centerZ: number,
    radius: number,
    occludesCamera: boolean = true,
  ): RAPIER.Collider {
    const desc = RAPIER.ColliderDesc.ball(radius)
      .setTranslation(centerX, centerY, centerZ)
      .setFriction(0.85)
      .setCollisionGroups(
        occludesCamera ? GROUPS_STATIC_ENVIRONMENT : GROUPS_LOW_OBSTACLE,
      );
    const collider = this.rapierWorld.createCollider(desc);
    this.staticColliders.push(collider);
    return collider;
  }

  public createCharacterController(
    options: CharacterCapsuleOptions,
  ): CharacterPhysicsController {
    const radius = options.radius ?? 0.32;
    const totalHeight = options.totalHeight ?? 1.72;
    const halfHeight = Math.max(0.15, (totalHeight - radius * 2) * 0.5);
    const skinOffset = options.skinOffset ?? 0.02;
    const snapDist = options.snapToGroundDistance ?? 0.32;
    const maxSlopeClimbRad = ((options.maxSlopeClimbDeg ?? 46) * Math.PI) / 180;
    const minSlopeSlideRad = ((options.minSlopeSlideDeg ?? 50) * Math.PI) / 180;

    const centerY = options.footY + halfHeight + radius + skinOffset;
    const bodyDesc =
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
        options.footX,
        centerY,
        options.footZ,
      );
    const body = this.rapierWorld.createRigidBody(bodyDesc);

    const colliderDesc = RAPIER.ColliderDesc.capsule(halfHeight, radius)
      .setFriction(0.0)
      .setCollisionGroups(options.collisionGroups ?? GROUPS_PLAYER_CHARACTER);
    const collider = this.rapierWorld.createCollider(colliderDesc, body);

    const kcc = this.rapierWorld.createCharacterController(skinOffset);
    kcc.setSlideEnabled(true);
    kcc.setMaxSlopeClimbAngle(maxSlopeClimbRad);
    kcc.setMinSlopeSlideAngle(minSlopeSlideRad);
    kcc.enableAutostep(
      options.autostepMaxHeight ?? 0.38,
      options.autostepMinWidth ?? 0.24,
      false,
    );
    kcc.enableSnapToGround(snapDist);

    return new CharacterPhysicsController(
      this.rapierWorld,
      body,
      collider,
      kcc,
      radius,
      halfHeight,
      skinOffset,
      snapDist,
    );
  }

  /**
   * Sweeps a sphere from the camera pivot toward the desired camera position
   * to prevent clipping into terrain, rocks, ruins, or walls.
   * Returns the safe unobstructed camera distance in [minDist, desiredDist].
   */
  public computeSafeCameraDistance(
    pivotX: number,
    pivotY: number,
    pivotZ: number,
    dirX: number,
    dirY: number,
    dirZ: number,
    desiredDist: number,
    minDist: number = 0.65,
    wallPadding: number = 0.18,
  ): number {
    if (this.disposed || desiredDist <= minDist) return desiredDist;

    this.camOrigin.x = pivotX;
    this.camOrigin.y = pivotY;
    this.camOrigin.z = pivotZ;

    this.camDir.x = dirX;
    this.camDir.y = dirY;
    this.camDir.z = dirZ;

    let safeDist = desiredDist;

    // 1. Centerline raycast catches thin walls or close-range geometry immediately
    this.camRay.origin.x = pivotX;
    this.camRay.origin.y = pivotY;
    this.camRay.origin.z = pivotZ;
    this.camRay.dir.x = dirX;
    this.camRay.dir.y = dirY;
    this.camRay.dir.z = dirZ;

    const rayHit = this.rapierWorld.castRay(
      this.camRay,
      desiredDist,
      false,
      undefined,
      GROUPS_CAMERA_QUERY,
    );
    if (rayHit && rayHit.timeOfImpact < safeDist) {
      safeDist = Math.min(safeDist, rayHit.timeOfImpact - wallPadding);
    }

    // 2. Swept sphere cast prevents off-axis near-plane frustum clipping against pillars/cliffs
    const shapeHit = this.rapierWorld.castShape(
      this.camOrigin,
      this.camIdentityRot,
      this.camDir,
      this.cameraProbeShape,
      0.0,
      desiredDist,
      false,
      undefined,
      GROUPS_CAMERA_QUERY,
    );
    if (shapeHit && shapeHit.time_of_impact < safeDist) {
      safeDist = Math.min(
        safeDist,
        shapeHit.time_of_impact - wallPadding * 0.5,
      );
    }

    return Math.max(minDist, Math.min(desiredDist, safeDist));
  }

  /**
   * Associates a Rapier collider handle with an authoritative ECS combatant EntityId
   * so Rapier HURTBOX shape queries resolve targets in O(1) with zero heap churn.
   */
  public registerHurtboxCollider(
    collider: RAPIER.Collider,
    entityId: EntityId,
  ): void {
    this.hurtboxEntityByColliderHandle.set(collider.handle, entityId);
  }

  public unregisterHurtboxCollider(collider: RAPIER.Collider): void {
    this.hurtboxEntityByColliderHandle.delete(collider.handle);
  }

  /**
   * Queries all registered HURTBOX entities overlapping a world-space attack sphere
   * via Rapier's broadphase + narrowphase `intersectionsWithShape`.
   * Writes unique EntityIds into `outEntities` and returns the hit count.
   */
  public queryHurtboxesInSphere(
    centerX: number,
    centerY: number,
    centerZ: number,
    radiusM: number,
    outEntities: EntityId[],
    excludeEntityId?: EntityId,
  ): number {
    outEntities.length = 0;
    if (this.disposed || radiusM <= 0) return 0;

    this.hitboxQueryPos.x = centerX;
    this.hitboxQueryPos.y = centerY;
    this.hitboxQueryPos.z = centerZ;
    this.hitboxSphereShape.radius = radiusM;

    this.rapierWorld.intersectionsWithShape(
      this.hitboxQueryPos,
      this.camIdentityRot,
      this.hitboxSphereShape,
      (collider) => {
        const entityId = this.hurtboxEntityByColliderHandle.get(
          collider.handle,
        );
        if (
          entityId !== undefined &&
          entityId !== excludeEntityId &&
          !outEntities.includes(entityId)
        ) {
          outEntities.push(entityId);
        }
        return true;
      },
      undefined,
      GROUPS_HITBOX_QUERY,
    );

    return outEntities.length;
  }

  /**
   * Checks unobstructed line-of-sight between two world points against solid terrain/walls.
   */
  public hasLineOfSight(
    fromX: number,
    fromY: number,
    fromZ: number,
    toX: number,
    toY: number,
    toZ: number,
  ): boolean {
    if (this.disposed) return false;
    const dx = toX - fromX;
    const dy = toY - fromY;
    const dz = toZ - fromZ;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 1e-4) return true;

    this.camRay.origin.x = fromX;
    this.camRay.origin.y = fromY;
    this.camRay.origin.z = fromZ;
    this.camRay.dir.x = dx / dist;
    this.camRay.dir.y = dy / dist;
    this.camRay.dir.z = dz / dist;

    const hit = this.rapierWorld.castRay(
      this.camRay,
      dist - 0.15,
      false,
      undefined,
      GROUPS_CAMERA_QUERY,
    );
    return hit === null;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.hurtboxEntityByColliderHandle.clear();
    this.staticColliders.length = 0;
    this.rapierWorld.free();
  }
}
