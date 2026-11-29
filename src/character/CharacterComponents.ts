import { defineComponent } from '../core/ecs/ComponentStore';
import type { CharacterActionStateId } from './CharacterStates';

export interface CharacterMovementConfig {
  readonly walkSpeedMps: number;
  readonly crouchSpeedMps: number;
  readonly runSpeedMps: number;
  readonly sprintSpeedMps: number;
  readonly groundAccelerationMps2: number;
  readonly groundDecelerationMps2: number;
  readonly airAccelerationMps2: number;
  readonly airDragMps2: number;
  readonly jumpVelocityMps: number;
  readonly gravityMps2: number;
  readonly maxFallSpeedMps: number;
  readonly coyoteTimeSec: number;
  readonly jumpBufferSec: number;
  readonly landingHoldSec: number;
  readonly groundTurnSpeedRadSec: number;
  readonly airTurnSpeedRadSec: number;
  readonly maxSlopeClimbDeg: number;
  readonly steepSlopeSlideAccelMps2: number;
}

export const DEFAULT_CHARACTER_MOVEMENT_CONFIG: CharacterMovementConfig = {
  walkSpeedMps: 2.4,
  crouchSpeedMps: 1.6,
  runSpeedMps: 5.8,
  sprintSpeedMps: 8.8,
  groundAccelerationMps2: 30.0,
  groundDecelerationMps2: 36.0,
  airAccelerationMps2: 11.5,
  airDragMps2: 1.6,
  jumpVelocityMps: 8.8,
  gravityMps2: 24.0,
  maxFallSpeedMps: 32.0,
  coyoteTimeSec: 0.12,
  jumpBufferSec: 0.12,
  landingHoldSec: 0.16,
  groundTurnSpeedRadSec: 14.5,
  airTurnSpeedRadSec: 7.5,
  maxSlopeClimbDeg: 46.0,
  steepSlopeSlideAccelMps2: 14.0,
};

/**
 * Fixed-step authoritative vs render-interpolated character foot transform.
 * Eliminates visual jitter across arbitrary display refresh rates (60/120/144/240 Hz).
 */
export interface CharacterTransformData {
  prevX: number;
  prevY: number;
  prevZ: number;
  currX: number;
  currY: number;
  currZ: number;
  interpX: number;
  interpY: number;
  interpZ: number;
  prevYawRad: number;
  currYawRad: number;
  interpYawRad: number;
}

export interface CharacterStateData {
  state: CharacterActionStateId;
  previousState: CharacterActionStateId;
  stateElapsedSec: number;
  grounded: boolean;
  crouched: boolean;
  velX: number;
  velY: number;
  velZ: number;
  planarSpeedMps: number;
  groundSlopeRad: number;
  airborneTimeSec: number;
  coyoteTimerSec: number;
  jumpBufferTimerSec: number;
  landingTimerSec: number;
  lastLandingImpactSpeedMps: number;
  moveDirWorldX: number;
  moveDirWorldZ: number;
}

export const CharacterTransformComponent = defineComponent<CharacterTransformData>(
  'm3:character-transform',
);

export const CharacterStateComponent = defineComponent<CharacterStateData>(
  'm3:character-state',
);

/**
 * Minimal decoupled target contract consumed by ThirdPersonCameraSystem.
 */
export interface CameraFollowTarget {
  getInterpolatedFootPosition(out: { x: number; y: number; z: number }): void;
  isGrounded(): boolean;
  /** Optional stance signal; other camera targets remain compatible. */
  isCrouched?(): boolean;
}
