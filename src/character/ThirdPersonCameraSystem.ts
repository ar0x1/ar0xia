import * as THREE from 'three/webgpu';
import type { ISystem, SystemTickContext } from '../core/ecs/System';
import type { World } from '../core/ecs/World';
import type { InputManager } from '../core/input/InputManager';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { CameraFollowTarget } from './CharacterComponents';
import { shortestAngleDelta, wrapAnglePi } from './CharacterControllerSystem';

export interface ThirdPersonCameraConfig {
  readonly defaultDistanceM: number;
  readonly minDistanceM: number;
  readonly maxDistanceM: number;
  readonly minPitchRad: number;
  readonly maxPitchRad: number;
  readonly pivotHeightM: number;
  readonly shoulderOffsetRightM: number;
  readonly mouseSensitivity: number;
  readonly wheelZoomSensitivity: number;
  readonly horizontalFollowSmoothing: number;
  readonly verticalGroundedSmoothing: number;
  readonly verticalAirborneSmoothing: number;
  readonly rotationSmoothing: number;
  readonly collisionPullInSpeed: number;
  readonly collisionRelaxSpeed: number;
}

export const DEFAULT_THIRD_PERSON_CAMERA_CONFIG: ThirdPersonCameraConfig = {
  defaultDistanceM: 4.6,
  minDistanceM: 1.7,
  maxDistanceM: 11.0,
  minPitchRad: -0.36, // ~ -21 deg (upward gaze toward sky/archways)
  maxPitchRad: 1.22,  // ~ +70 deg (high overhead tactical view)
  pivotHeightM: 1.42,
  shoulderOffsetRightM: 0.22,
  mouseSensitivity: 1.0,
  wheelZoomSensitivity: 1.0,
  horizontalFollowSmoothing: 18.0,
  verticalGroundedSmoothing: 15.0,
  verticalAirborneSmoothing: 8.5,
  rotationSmoothing: 24.0,
  collisionPullInSpeed: 42.0,
  collisionRelaxSpeed: 7.5,
};

/**
 * Polished Third-Person Spring-Arm Camera System (§3 Third-Person Camera System).
 *
 * Independent from `CharacterControllerSystem` — tracks any `CameraFollowTarget`
 * with configurable shoulder/height offset, smooth orbit/zoom, pitch clamping,
 * and asymmetric Rapier sphere-cast obstacle avoidance.
 */
export class ThirdPersonCameraSystem implements ISystem {
  public readonly id = 'third-person-camera';
  public readonly phase = 'postUpdate' as const;
  public readonly priority = 30;

  private config: ThirdPersonCameraConfig;
  private enabled = true;

  private currentYawRad: number;
  private targetYawRad: number;
  private currentPitchRad: number;
  private targetPitchRad: number;

  private desiredDistanceM: number;
  private smoothedUserDistanceM: number;
  private obstructedDistanceM: number;

  private readonly smoothedPivot = new THREE.Vector3();
  private readonly lookAtPoint = new THREE.Vector3();
  private readonly rawFootScratch = { x: 0, y: 0, z: 0 };
  private groundHeightSampler: ((x: number, z: number) => number) | null = null;
  private lockOnTargetPos: { x: number; y: number; z: number } | null = null;

  public constructor(
    private readonly camera: THREE.PerspectiveCamera,
    private readonly input: InputManager,
    private readonly target: CameraFollowTarget,
    private readonly physicsWorld: PhysicsWorld | null,
    initialYawRad: number = 0,
    initialPitchRad: number = 0.22,
    configOverrides?: Partial<ThirdPersonCameraConfig>,
  ) {
    this.config = {
      ...DEFAULT_THIRD_PERSON_CAMERA_CONFIG,
      ...configOverrides,
    };

    this.currentYawRad = wrapAnglePi(initialYawRad);
    this.targetYawRad = this.currentYawRad;
    this.currentPitchRad = Math.max(
      this.config.minPitchRad,
      Math.min(this.config.maxPitchRad, initialPitchRad),
    );
    this.targetPitchRad = this.currentPitchRad;

    this.desiredDistanceM = this.config.defaultDistanceM;
    this.smoothedUserDistanceM = this.config.defaultDistanceM;
    this.obstructedDistanceM = this.config.defaultDistanceM;

    this.snapToTarget(initialYawRad, initialPitchRad);
  }

  public get yawRad(): number {
    return this.currentYawRad;
  }

  public get pitchRad(): number {
    return this.currentPitchRad;
  }

  public get activeDistanceM(): number {
    return this.obstructedDistanceM;
  }

  public get isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (enabled) {
      this.snapToTarget(this.currentYawRad, this.currentPitchRad);
    }
  }

  public setSensitivity(mouseSensitivity: number, wheelZoomSensitivity?: number): void {
    this.config = {
      ...this.config,
      mouseSensitivity: Math.max(0.15, Math.min(3.5, mouseSensitivity)),
      wheelZoomSensitivity:
        wheelZoomSensitivity !== undefined
          ? Math.max(0.2, Math.min(3.0, wheelZoomSensitivity))
          : this.config.wheelZoomSensitivity,
    };
  }

  public setCameraOffset(pivotHeightM: number, shoulderOffsetRightM: number): void {
    this.config = {
      ...this.config,
      pivotHeightM,
      shoulderOffsetRightM,
    };
  }

  public setGroundHeightSampler(sampler: ((x: number, z: number) => number) | null): void {
    this.groundHeightSampler = sampler;
  }

  /**
   * Optional M5 soft lock-on target framing: gently aligns camera yaw toward the locked
   * enemy when the user is not actively moving the mouse, preserving full manual orbit.
   */
  public setLockOnTargetPosition(
    worldPos: { readonly x: number; readonly y: number; readonly z: number } | null,
  ): void {
    if (!worldPos) {
      this.lockOnTargetPos = null;
      return;
    }
    if (!this.lockOnTargetPos) {
      this.lockOnTargetPos = { x: worldPos.x, y: worldPos.y, z: worldPos.z };
    } else {
      this.lockOnTargetPos.x = worldPos.x;
      this.lockOnTargetPos.y = worldPos.y;
      this.lockOnTargetPos.z = worldPos.z;
    }
  }

  public resetBehindYaw(characterYawRad: number): void {
    // Character faces +Z at yaw=0 -> camera stands at -Z looking +Z when camera yaw = PI
    this.targetYawRad = wrapAnglePi(characterYawRad + Math.PI);
    this.targetPitchRad = 0.22;
    this.desiredDistanceM = this.config.defaultDistanceM;
  }

  public snapToTarget(yawRad: number, pitchRad: number = 0.22): void {
    this.currentYawRad = wrapAnglePi(yawRad);
    this.targetYawRad = this.currentYawRad;
    this.currentPitchRad = Math.max(
      this.config.minPitchRad,
      Math.min(this.config.maxPitchRad, pitchRad),
    );
    this.targetPitchRad = this.currentPitchRad;
    this.smoothedUserDistanceM = this.desiredDistanceM;
    this.obstructedDistanceM = this.desiredDistanceM;

    this.target.getInterpolatedFootPosition(this.rawFootScratch);
    this.smoothedPivot.set(
      this.rawFootScratch.x,
      this.rawFootScratch.y + this.config.pivotHeightM - (this.target.isCrouched?.() ? 0.46 : 0),
      this.rawFootScratch.z,
    );

    this.applyCameraPose(1 / 60, true);
  }

  public execute(_world: World, context: SystemTickContext): void {
    if (!this.enabled) return;

    const snap = this.input.state;
    const dt = Math.max(0.0005, context.dtSec);

    // 1. Mouse horizontal & vertical orbit (or gentle lock-on framing when mouse is idle)
    if (snap.lookDeltaX !== 0 || snap.lookDeltaY !== 0) {
      const baseRadPerPx = 0.0038 * this.config.mouseSensitivity;
      this.targetYawRad = wrapAnglePi(this.targetYawRad - snap.lookDeltaX * baseRadPerPx);
      this.targetPitchRad = Math.max(
        this.config.minPitchRad,
        Math.min(this.config.maxPitchRad, this.targetPitchRad + snap.lookDeltaY * baseRadPerPx),
      );
    } else if (this.lockOnTargetPos) {
      this.target.getInterpolatedFootPosition(this.rawFootScratch);
      const dx = this.lockOnTargetPos.x - this.rawFootScratch.x;
      const dz = this.lockOnTargetPos.z - this.rawFootScratch.z;
      const horizDist = Math.hypot(dx, dz);
      if (horizDist > 0.65) {
        const desiredCamYaw = Math.atan2(-dx, -dz);
        const softBlend = 1 - Math.exp(-5.2 * dt);
        this.targetYawRad = wrapAnglePi(
          this.targetYawRad + shortestAngleDelta(this.targetYawRad, desiredCamYaw) * softBlend,
        );
      }
    }

    // 2. Scroll-wheel zoom
    if (snap.zoomDelta !== 0) {
      const zoomStep = 1 + snap.zoomDelta * 0.11 * this.config.wheelZoomSensitivity;
      this.desiredDistanceM = Math.max(
        this.config.minDistanceM,
        Math.min(this.config.maxDistanceM, this.desiredDistanceM * zoomStep),
      );
    }

    // 3. Smooth rotation & user zoom distance
    const rotAlpha = 1 - Math.exp(-this.config.rotationSmoothing * dt);
    this.currentYawRad = wrapAnglePi(
      this.currentYawRad + shortestAngleDelta(this.currentYawRad, this.targetYawRad) * rotAlpha,
    );
    this.currentPitchRad += (this.targetPitchRad - this.currentPitchRad) * rotAlpha;
    this.smoothedUserDistanceM +=
      (this.desiredDistanceM - this.smoothedUserDistanceM) * (1 - Math.exp(-14.0 * dt));

    // 4. Smooth target tracking (decoupled horizontal vs vertical damping)
    this.target.getInterpolatedFootPosition(this.rawFootScratch);
    const targetPivotX = this.rawFootScratch.x;
    const targetPivotY = this.rawFootScratch.y + this.config.pivotHeightM - (this.target.isCrouched?.() ? 0.46 : 0);
    const targetPivotZ = this.rawFootScratch.z;

    const hSmooth = 1 - Math.exp(-this.config.horizontalFollowSmoothing * dt);
    const vRate = this.target.isGrounded()
      ? this.config.verticalGroundedSmoothing
      : this.config.verticalAirborneSmoothing;
    const vSmooth = 1 - Math.exp(-vRate * dt);

    this.smoothedPivot.x += (targetPivotX - this.smoothedPivot.x) * hSmooth;
    this.smoothedPivot.y += (targetPivotY - this.smoothedPivot.y) * vSmooth;
    this.smoothedPivot.z += (targetPivotZ - this.smoothedPivot.z) * hSmooth;

    this.applyCameraPose(dt, false);
  }

  private applyCameraPose(dt: number, immediate: boolean): void {
    const sinYaw = Math.sin(this.currentYawRad);
    const cosYaw = Math.cos(this.currentYawRad);
    const cosPitch = Math.cos(this.currentPitchRad);
    const sinPitch = Math.sin(this.currentPitchRad);

    // Subtle over-the-right-shoulder framing offset (scaled down when zoomed very close)
    const closeFactor = Math.max(
      0.25,
      Math.min(1.0, (this.obstructedDistanceM - 0.8) / 2.5),
    );
    const shoulderRight = this.config.shoulderOffsetRightM * closeFactor;
    const rightX = cosYaw;
    const rightZ = -sinYaw;

    const pivotX = this.smoothedPivot.x + rightX * shoulderRight;
    const pivotY = this.smoothedPivot.y;
    const pivotZ = this.smoothedPivot.z + rightZ * shoulderRight;

    // Unit boom direction from pivot outward toward camera
    const boomDirX = sinYaw * cosPitch;
    const boomDirY = sinPitch;
    const boomDirZ = cosYaw * cosPitch;

    let safeDist = this.smoothedUserDistanceM;
    if (this.physicsWorld) {
      safeDist = this.physicsWorld.computeSafeCameraDistance(
        pivotX,
        pivotY,
        pivotZ,
        boomDirX,
        boomDirY,
        boomDirZ,
        this.smoothedUserDistanceM,
        0.65,
        0.20,
      );
    }

    if (immediate) {
      this.obstructedDistanceM = safeDist;
    } else if (safeDist < this.obstructedDistanceM) {
      // Pull in quickly when obstructed so camera never clips inside walls/rocks
      const pullAlpha = 1 - Math.exp(-this.config.collisionPullInSpeed * dt);
      this.obstructedDistanceM += (safeDist - this.obstructedDistanceM) * pullAlpha;
    } else {
      // Relax back out smoothly once line of sight clears
      const relaxAlpha = 1 - Math.exp(-this.config.collisionRelaxSpeed * dt);
      this.obstructedDistanceM += (safeDist - this.obstructedDistanceM) * relaxAlpha;
    }

    const camX = pivotX + boomDirX * this.obstructedDistanceM;
    const camZ = pivotZ + boomDirZ * this.obstructedDistanceM;
    let camY = pivotY + boomDirY * this.obstructedDistanceM;

    if (this.groundHeightSampler) {
      const minTerrainCamY = this.groundHeightSampler(camX, camZ) + 0.28;
      if (camY < minTerrainCamY) {
        camY = minTerrainCamY;
      }
    }

    this.camera.position.set(camX, camY, camZ);
    this.lookAtPoint.set(pivotX, pivotY + 0.06, pivotZ);
    this.camera.lookAt(this.lookAtPoint);
  }
}
