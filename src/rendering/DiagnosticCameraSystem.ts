import * as THREE from 'three/webgpu';
import type { ISystem, SystemTickContext } from '../core/ecs/System';
import type { World } from '../core/ecs/World';
import type { InputManager } from '../core/input/InputManager';

export interface CameraViewpoint {
  readonly label: string;
  readonly targetX: number;
  readonly targetY: number;
  readonly targetZ: number;
  readonly yawRad: number;
  readonly pitchRad: number;
  readonly distanceM: number;
}

export const DEFAULT_CALIBRATION_VIEWPOINT: CameraViewpoint = {
  label: 'Origin Calibration',
  targetX: 0,
  targetY: 1.4,
  targetZ: 0,
  yawRad: 0.68,
  pitchRad: 0.42,
  distanceM: 13.5,
};

export const ENVIRONMENT_SCENIC_VIEWPOINTS: readonly CameraViewpoint[] = [
  {
    label: 'Valley & Sanctuary Vista',
    targetX: -5.5,
    targetY: 3.8,
    targetZ: -6.0,
    yawRad: 0.62,
    pitchRad: 0.27,
    distanceM: 42.0,
  },
  {
    label: 'Crystal River Crossing',
    targetX: 2.0,
    targetY: 1.6,
    targetZ: 4.0,
    yawRad: 0.48,
    pitchRad: 0.21,
    distanceM: 22.0,
  },
  {
    label: 'Ancient Waystone Sanctuary',
    targetX: -44.0,
    targetY: 9.8,
    targetZ: -28.0,
    yawRad: 0.76,
    pitchRad: 0.24,
    distanceM: 26.0,
  },
  {
    label: 'Silverveil Waterfall & Plunge',
    targetX: 12.3,
    targetY: 7.5,
    targetZ: -146.0,
    yawRad: 0.22,
    pitchRad: 0.22,
    distanceM: 38.0,
  },
  {
    label: 'Helios Aether Relay Spire',
    targetX: 116.0,
    targetY: 19.5,
    targetZ: -46.0,
    yawRad: -0.92,
    pitchRad: 0.21,
    distanceM: 32.0,
  },
  {
    label: 'Windchime Hamlet Plaza',
    targetX: 76.0,
    targetY: 5.2,
    targetZ: 104.0,
    yawRad: -0.64,
    pitchRad: 0.28,
    distanceM: 34.0,
  },
  {
    label: 'Whisperwood Spirit Glade',
    targetX: -132.0,
    targetY: 7.0,
    targetZ: 92.0,
    yawRad: 0.85,
    pitchRad: 0.24,
    distanceM: 26.0,
  },
  {
    label: 'Crownpeak Summit Panorama',
    targetX: -95.0,
    targetY: 26.5,
    targetZ: -146.0,
    yawRad: 2.48,
    pitchRad: 0.26,
    distanceM: 44.0,
  },
  {
    label: 'Sunbreeze Proving Ring',
    targetX: 44.0,
    targetY: 4.0,
    targetZ: -16.5,
    yawRad: -0.78,
    pitchRad: 0.31,
    distanceM: 25.0,
  },
];

const MIN_PITCH_RAD = 0.05;
const MAX_PITCH_RAD = 1.42;
const MIN_DISTANCE_M = 3.5;
const MAX_DISTANCE_M = 165.0;
const WORLD_BOUND_M = 278.0;

/**
 * Smooth spherical orbit, damped zoom, camera-relative ground/elevation pan,
 * and curated scenic viewpoint camera system for AR0XIA M1/M2.
 */
export class DiagnosticCameraSystem implements ISystem {
  public readonly id = 'diagnostic-camera';
  public readonly phase = 'postUpdate' as const;
  public readonly priority = 50;

  private viewpoints: readonly CameraViewpoint[];
  private activeViewpointIndex = 0;
  private groundHeightSampler: ((x: number, z: number) => number) | null = null;
  private enabled = true;

  private yawRad: number;
  private pitchRad: number;
  private targetYawRad: number;
  private targetPitchRad: number;

  private distanceM: number;
  private targetDistanceM: number;

  private readonly focusPos = new THREE.Vector3();
  private readonly desiredFocusPos = new THREE.Vector3();

  public constructor(
    private readonly camera: THREE.PerspectiveCamera,
    private readonly input: InputManager,
    viewpoints: readonly CameraViewpoint[] = [DEFAULT_CALIBRATION_VIEWPOINT],
  ) {
    this.viewpoints = viewpoints.length > 0 ? viewpoints : [DEFAULT_CALIBRATION_VIEWPOINT];
    const initial = this.viewpoints[0]!;

    this.yawRad = initial.yawRad;
    this.pitchRad = initial.pitchRad;
    this.targetYawRad = initial.yawRad;
    this.targetPitchRad = initial.pitchRad;
    this.distanceM = initial.distanceM;
    this.targetDistanceM = initial.distanceM;
    this.focusPos.set(initial.targetX, initial.targetY, initial.targetZ);
    this.desiredFocusPos.copy(this.focusPos);

    this.applyCameraTransform();
  }

  public setViewpoints(
    viewpoints: readonly CameraViewpoint[],
    snapImmediately: boolean = true,
  ): void {
    if (viewpoints.length === 0) return;
    this.viewpoints = viewpoints;
    this.activeViewpointIndex = 0;
    this.applyViewpoint(viewpoints[0]!, snapImmediately);
  }

  public setGroundHeightSampler(sampler: ((x: number, z: number) => number) | null): void {
    this.groundHeightSampler = sampler;
    this.applyCameraTransform();
  }

  public cycleViewpoint(): CameraViewpoint {
    this.activeViewpointIndex = (this.activeViewpointIndex + 1) % this.viewpoints.length;
    const vp = this.viewpoints[this.activeViewpointIndex]!;
    this.applyViewpoint(vp, false);
    return vp;
  }

  public get currentViewpointIndex(): number {
    return this.activeViewpointIndex;
  }

  public get currentViewpoint(): CameraViewpoint {
    return this.viewpoints[this.activeViewpointIndex] ?? DEFAULT_CALIBRATION_VIEWPOINT;
  }

  public resetView(): void {
    const vp = this.viewpoints[this.activeViewpointIndex] ?? this.viewpoints[0]!;
    this.applyViewpoint(vp, false);
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (enabled) {
      this.applyCameraTransform();
    }
  }

  public get isEnabled(): boolean {
    return this.enabled;
  }

  public execute(_world: World, context: SystemTickContext): void {
    if (!this.enabled) return;

    const snap = this.input.state;
    const dt = context.dtSec;

    if (snap.resetCameraJustPressed) {
      this.resetView();
    }

    if (snap.lookDeltaX !== 0 || snap.lookDeltaY !== 0) {
      const lookSensitivity = 0.0046;
      this.targetYawRad -= snap.lookDeltaX * lookSensitivity;
      this.targetPitchRad = Math.max(
        MIN_PITCH_RAD,
        Math.min(MAX_PITCH_RAD, this.targetPitchRad + snap.lookDeltaY * lookSensitivity),
      );
    }

    if (snap.zoomDelta !== 0) {
      const zoomFactor = 1 + snap.zoomDelta * 0.12;
      this.targetDistanceM = Math.max(
        MIN_DISTANCE_M,
        Math.min(MAX_DISTANCE_M, this.targetDistanceM * zoomFactor),
      );
    }

    if (snap.moveX !== 0 || snap.moveY !== 0 || snap.elevateY !== 0) {
      const baseSpeed = snap.sprintHeld ? 26.0 : 11.5;
      const step = baseSpeed * dt;
      const sinYaw = Math.sin(this.yawRad);
      const cosYaw = Math.cos(this.yawRad);

      const forwardX = -sinYaw;
      const forwardZ = -cosYaw;
      const rightX = cosYaw;
      const rightZ = -sinYaw;

      this.desiredFocusPos.x = Math.max(
        -WORLD_BOUND_M,
        Math.min(
          WORLD_BOUND_M,
          this.desiredFocusPos.x + (rightX * snap.moveX + forwardX * snap.moveY) * step,
        ),
      );
      this.desiredFocusPos.z = Math.max(
        -WORLD_BOUND_M,
        Math.min(
          WORLD_BOUND_M,
          this.desiredFocusPos.z + (rightZ * snap.moveX + forwardZ * snap.moveY) * step,
        ),
      );
      this.desiredFocusPos.y = Math.max(
        0.2,
        Math.min(74.0, this.desiredFocusPos.y + snap.elevateY * step * 0.75),
      );
    }

    const smoothT = 1 - Math.exp(-14 * Math.max(0.001, dt));
    this.yawRad += (this.targetYawRad - this.yawRad) * smoothT;
    this.pitchRad += (this.targetPitchRad - this.pitchRad) * smoothT;
    this.distanceM += (this.targetDistanceM - this.distanceM) * smoothT;
    this.focusPos.lerp(this.desiredFocusPos, smoothT);

    this.applyCameraTransform();
  }

  private applyViewpoint(vp: CameraViewpoint, immediate: boolean): void {
    this.targetYawRad = vp.yawRad;
    this.targetPitchRad = vp.pitchRad;
    this.targetDistanceM = vp.distanceM;
    this.desiredFocusPos.set(vp.targetX, vp.targetY, vp.targetZ);

    if (immediate) {
      this.yawRad = vp.yawRad;
      this.pitchRad = vp.pitchRad;
      this.distanceM = vp.distanceM;
      this.focusPos.copy(this.desiredFocusPos);
    }
    this.applyCameraTransform();
  }

  private applyCameraTransform(): void {
    const cosPitch = Math.cos(this.pitchRad);
    const offsetX = Math.sin(this.yawRad) * cosPitch * this.distanceM;
    const offsetY = Math.sin(this.pitchRad) * this.distanceM;
    const offsetZ = Math.cos(this.yawRad) * cosPitch * this.distanceM;

    const camX = this.focusPos.x + offsetX;
    const camZ = this.focusPos.z + offsetZ;
    let minCamY = 0.45;
    if (this.groundHeightSampler) {
      minCamY = Math.max(-0.05, this.groundHeightSampler(camX, camZ)) + 0.85;
    }

    const camY = Math.max(minCamY, this.focusPos.y + offsetY);
    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(this.focusPos);
  }
}
