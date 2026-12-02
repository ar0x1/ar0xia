import type { EntityId } from '../core/ecs/Entity';
import type { ISystem, SystemTickContext } from '../core/ecs/System';
import type { World } from '../core/ecs/World';
import type { EngineEventMap } from '../core/EngineEvents';
import type { EventBus } from '../core/EventBus';
import type { InputManager } from '../core/input/InputManager';
import type { CharacterPhysicsController } from '../physics/PhysicsWorld';
import {
  type CameraFollowTarget,
  type CharacterMovementConfig,
  type CharacterStateData,
  CharacterStateComponent,
  type CharacterTransformData,
  CharacterTransformComponent,
  DEFAULT_CHARACTER_MOVEMENT_CONFIG,
} from './CharacterComponents';
import type {
  CharacterActionStateId,
  FutureCharacterStateId,
  ICharacterStateOverrideHandler,
} from './CharacterStates';
import type { CharacterVisualRig } from './CharacterVisualRig';

export interface CharacterControllerOptions {
  readonly spawnFootX: number;
  readonly spawnFootY: number;
  readonly spawnFootZ: number;
  readonly spawnYawRad?: number;
  readonly movementConfig?: Partial<CharacterMovementConfig>;
  readonly getCameraYawRad: () => number;
}

/**
 * Playable Third-Person Character Controller System (M0 Doc 03 System #06).
 *
 * Runs deterministically at 60 Hz inside `fixedUpdate` (priority 10, right before
 * `PhysicsWorld` steps at priority 20). Completely decoupled from both the 3D mesh
 * (`CharacterVisualRig`) and the camera controller (`ThirdPersonCameraSystem`).
 */
export class CharacterControllerSystem implements ISystem, CameraFollowTarget {
  public readonly id = 'character-controller-fixed';
  public readonly phase = 'fixedUpdate' as const;
  public readonly priority = 10;

  public readonly entityId: EntityId;
  public readonly config: CharacterMovementConfig;

  private readonly spawnFoot: { readonly x: number; readonly y: number; readonly z: number };
  private readonly spawnYawRad: number;
  private readonly getCameraYawRad: () => number;
  private readonly overrideHandlers = new Map<
    FutureCharacterStateId,
    ICharacterStateOverrideHandler
  >();
  private activeOverrideHandler: ICharacterStateOverrideHandler | null = null;
  private enabled = true;

  public constructor(
    private readonly world: World,
    private readonly input: InputManager,
    private readonly physicsController: CharacterPhysicsController,
    private readonly eventBus: EventBus<EngineEventMap>,
    options: CharacterControllerOptions,
  ) {
    this.config = {
      ...DEFAULT_CHARACTER_MOVEMENT_CONFIG,
      ...options.movementConfig,
    };
    this.spawnFoot = {
      x: options.spawnFootX,
      y: options.spawnFootY,
      z: options.spawnFootZ,
    };
    this.spawnYawRad = options.spawnYawRad ?? 0;
    this.getCameraYawRad = options.getCameraYawRad;

    this.entityId = this.world.createEntity();

    const initialTransform: CharacterTransformData = {
      prevX: options.spawnFootX,
      prevY: options.spawnFootY,
      prevZ: options.spawnFootZ,
      currX: options.spawnFootX,
      currY: options.spawnFootY,
      currZ: options.spawnFootZ,
      interpX: options.spawnFootX,
      interpY: options.spawnFootY,
      interpZ: options.spawnFootZ,
      prevYawRad: this.spawnYawRad,
      currYawRad: this.spawnYawRad,
      interpYawRad: this.spawnYawRad,
    };

    const initialState: CharacterStateData = {
      state: 'idle',
      previousState: 'idle',
      stateElapsedSec: 0,
      grounded: true,
      crouched: false,
      velX: 0,
      velY: 0,
      velZ: 0,
      planarSpeedMps: 0,
      groundSlopeRad: 0,
      airborneTimeSec: 0,
      coyoteTimerSec: 0,
      jumpBufferTimerSec: 0,
      landingTimerSec: 0,
      lastLandingImpactSpeedMps: 0,
      moveDirWorldX: 0,
      moveDirWorldZ: 0,
    };

    this.world.addComponent(this.entityId, CharacterTransformComponent, initialTransform);
    this.world.addComponent(this.entityId, CharacterStateComponent, initialState);
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  public get isEnabled(): boolean {
    return this.enabled;
  }

  /**
   * Registers an expandable future state handler (e.g. M5 dodge/combat, M4 climb/swim).
   */
  public registerStateOverride(handler: ICharacterStateOverrideHandler): void {
    this.overrideHandlers.set(handler.stateId, handler);
  }

  public triggerStateOverride(stateId: FutureCharacterStateId): boolean {
    const handler = this.overrideHandlers.get(stateId);
    const state = this.world.getComponent(this.entityId, CharacterStateComponent);
    if (!handler || !state) return false;
    this.activeOverrideHandler = handler;
    this.setState(state, stateId);
    return true;
  }

  public cancelStateOverride(): void {
    this.activeOverrideHandler = null;
  }

  public get activeOverrideStateId(): FutureCharacterStateId | null {
    return this.activeOverrideHandler ? this.activeOverrideHandler.stateId : null;
  }

  public respawnAtOrigin(): void {
    this.teleportTo(this.spawnFoot.x, this.spawnFoot.y, this.spawnFoot.z, this.spawnYawRad);
  }

  public teleportTo(
    footX: number,
    footY: number,
    footZ: number,
    yawRad: number = this.spawnYawRad,
  ): void {
    const tf = this.world.getComponent(this.entityId, CharacterTransformComponent);
    const st = this.world.getComponent(this.entityId, CharacterStateComponent);
    if (!tf || !st) return;

    this.physicsController.teleportFootPosition(footX, footY, footZ);

    tf.prevX = footX;
    tf.prevY = footY;
    tf.prevZ = footZ;
    tf.currX = footX;
    tf.currY = footY;
    tf.currZ = footZ;
    tf.interpX = footX;
    tf.interpY = footY;
    tf.interpZ = footZ;
    tf.prevYawRad = yawRad;
    tf.currYawRad = yawRad;
    tf.interpYawRad = yawRad;

    st.velX = 0;
    st.velY = 0;
    st.velZ = 0;
    st.planarSpeedMps = 0;
    st.grounded = true;
    st.airborneTimeSec = 0;
    st.landingTimerSec = 0;
    this.setState(st, 'idle');
  }

  public getStateSnapshot(): Readonly<CharacterStateData> | undefined {
    return this.world.getComponent(this.entityId, CharacterStateComponent);
  }

  public getTransformSnapshot(): Readonly<CharacterTransformData> | undefined {
    return this.world.getComponent(this.entityId, CharacterTransformComponent);
  }

  public getInterpolatedFootPosition(out: { x: number; y: number; z: number }): void {
    const tf = this.world.getComponent(this.entityId, CharacterTransformComponent);
    if (!tf) {
      out.x = this.spawnFoot.x;
      out.y = this.spawnFoot.y;
      out.z = this.spawnFoot.z;
      return;
    }
    out.x = tf.interpX;
    out.y = tf.interpY;
    out.z = tf.interpZ;
  }

  public isCrouched(): boolean {
    return this.physicsController.isCrouched;
  }

  public isGrounded(): boolean {
    const st = this.world.getComponent(this.entityId, CharacterStateComponent);
    return st ? st.grounded : true;
  }

  public execute(world: World, context: SystemTickContext): void {
    const tf = world.getComponent(this.entityId, CharacterTransformComponent);
    const st = world.getComponent(this.entityId, CharacterStateComponent);
    if (!tf || !st) return;

    const dt = context.dtSec;

    // 1. Snapshot previous fixed-step pose for smooth postUpdate render interpolation
    tf.prevX = tf.currX;
    tf.prevY = tf.currY;
    tf.prevZ = tf.currZ;
    tf.prevYawRad = tf.currYawRad;
    st.stateElapsedSec += dt;

    // When Free Diagnostic Camera mode is active, ignore player WASD so camera can fly freely
    const snap = this.input.state;
    const rawMoveX = this.enabled ? snap.moveX : 0;
    const rawMoveY = this.enabled ? snap.moveY : 0;
    const inputMag = Math.min(1.0, Math.hypot(rawMoveX, rawMoveY));
    const hasMoveInput = inputMag > 0.04;

    const standingAction = snap.jumpJustPressed || snap.basicAttackJustPressed ||
      snap.heavyAttackJustPressed || snap.dodgeJustPressed;
    st.crouched = this.physicsController.setCrouched(
      this.enabled && st.grounded && !this.activeOverrideHandler &&
      !standingAction && snap.crouchHeld,
    );
    if (this.enabled && !st.crouched && snap.jumpJustPressed) {
      st.jumpBufferTimerSec = this.config.jumpBufferSec;
    } else if (st.jumpBufferTimerSec > 0) {
      st.jumpBufferTimerSec = Math.max(0, st.jumpBufferTimerSec - dt);
    }

    if (st.landingTimerSec > 0) {
      st.landingTimerSec = Math.max(0, st.landingTimerSec - dt);
    }

    // 2. Transform normalized 2D input into camera-relative world XZ direction
    let worldDirX = 0;
    let worldDirZ = 0;
    if (hasMoveInput) {
      const camYaw = this.getCameraYawRad();
      const sinYaw = Math.sin(camYaw);
      const cosYaw = Math.cos(camYaw);

      // Camera looks along (-sinYaw, *, -cosYaw); right is (+cosYaw, *, -sinYaw)
      const fwdX = -sinYaw;
      const fwdZ = -cosYaw;
      const rightX = cosYaw;
      const rightZ = -sinYaw;

      const combinedX = rightX * rawMoveX + fwdX * rawMoveY;
      const combinedZ = rightZ * rawMoveX + fwdZ * rawMoveY;
      const len = Math.hypot(combinedX, combinedZ);
      if (len > 1e-5) {
        worldDirX = combinedX / len;
        worldDirZ = combinedZ / len;
      }
    }
    st.moveDirWorldX = worldDirX;
    st.moveDirWorldZ = worldDirZ;

    // 3. Optional future custom state override (M4–M6 dodge/climb/combat hook)
    let combatOverrideYawRad: number | undefined;
    if (this.activeOverrideHandler) {
      const overrideOut = this.activeOverrideHandler.updateFixed(dt);
      st.velX = overrideOut.desiredVelX;
      st.velY = overrideOut.desiredVelY;
      st.velZ = overrideOut.desiredVelZ;
      combatOverrideYawRad = overrideOut.desiredYawRad;
      if (overrideOut.finished) {
        this.activeOverrideHandler = null;
      }
    } else {
      // 4. Determine desired horizontal speed & accelerate/decelerate smoothly
      const isWalkGait =
        this.enabled && (snap.walkModifierActive || (hasMoveInput && inputMag < 0.55));
      const isSprintGait = this.enabled && snap.sprintHeld && hasMoveInput;

      let targetSpeed = 0;
      if (hasMoveInput) {
        if (st.crouched) {
          targetSpeed = this.config.crouchSpeedMps;
        } else if (isSprintGait) {
          targetSpeed = this.config.sprintSpeedMps;
        } else if (isWalkGait) {
          targetSpeed = this.config.walkSpeedMps;
        } else {
          targetSpeed = this.config.runSpeedMps * inputMag;
        }
      }

      const targetVx = worldDirX * targetSpeed;
      const targetVz = worldDirZ * targetSpeed;

      if (st.grounded) {
        const rate = hasMoveInput
          ? this.config.groundAccelerationMps2
          : this.config.groundDecelerationMps2;
        const maxStep = rate * dt;
        const dvx = targetVx - st.velX;
        const dvz = targetVz - st.velZ;
        const dvLen = Math.hypot(dvx, dvz);
        if (dvLen <= maxStep || dvLen < 1e-5) {
          st.velX = targetVx;
          st.velZ = targetVz;
        } else {
          const inv = maxStep / dvLen;
          st.velX += dvx * inv;
          st.velZ += dvz * inv;
        }
      } else {
        // Responsive airborne directional steering while preserving launch momentum
        if (hasMoveInput) {
          const maxAirStep = this.config.airAccelerationMps2 * dt;
          const dvx = targetVx - st.velX;
          const dvz = targetVz - st.velZ;
          const dvLen = Math.hypot(dvx, dvz);
          if (dvLen <= maxAirStep || dvLen < 1e-5) {
            st.velX = targetVx;
            st.velZ = targetVz;
          } else {
            const inv = maxAirStep / dvLen;
            st.velX += dvx * inv;
            st.velZ += dvz * inv;
          }
        } else {
          // Subtle air resistance when stick/keys are released mid-air
          const dragStep = this.config.airDragMps2 * dt;
          const curSpeed = Math.hypot(st.velX, st.velZ);
          if (curSpeed <= dragStep) {
            st.velX = 0;
            st.velZ = 0;
          } else if (curSpeed > 1e-5) {
            const scale = (curSpeed - dragStep) / curSpeed;
            st.velX *= scale;
            st.velZ *= scale;
          }
        }
      }

      // 5. Coyote time, Jump launch, Gravity & Steep-Slope sliding
      const maxClimbRad = (this.config.maxSlopeClimbDeg * Math.PI) / 180;
      const onSteepUnwalkableSlope = st.grounded && st.groundSlopeRad > maxClimbRad + 0.03;

      if (st.grounded && !onSteepUnwalkableSlope) {
        st.coyoteTimerSec = this.config.coyoteTimeSec;
      } else if (st.coyoteTimerSec > 0) {
        st.coyoteTimerSec = Math.max(0, st.coyoteTimerSec - dt);
      }

      const canLaunchJump =
        st.jumpBufferTimerSec > 0 &&
        (st.grounded || st.coyoteTimerSec > 0) &&
        !onSteepUnwalkableSlope;

      if (canLaunchJump) {
        st.velY = this.config.jumpVelocityMps;
        st.grounded = false;
        st.coyoteTimerSec = 0;
        st.jumpBufferTimerSec = 0;
        st.landingTimerSec = 0;
        st.airborneTimeSec = 0;
        this.setState(st, 'jump');
      } else if (st.grounded && !onSteepUnwalkableSlope) {
        // Light downward contact epsilon keeps Rapier grounded=true without fighting uphill climbs;
        // Rapier's snapToGround handles downhill slope locking automatically.
        st.velY = -0.15;
      } else {
        st.velY = Math.max(
          -this.config.maxFallSpeedMps,
          st.velY - this.config.gravityMps2 * dt,
        );
      }
    }

    // 6. Execute Rapier KinematicCharacterController movement
    const allowSnapToGround = st.grounded && st.velY <= 0;
    const preMoveFallSpeed = Math.max(0, -st.velY);
    const wasGrounded = st.grounded;

    const moveRes = this.physicsController.move(
      st.velX * dt,
      st.velY * dt,
      st.velZ * dt,
      allowSnapToGround,
    );

    if (moveRes.hitCeiling && st.velY > 0) {
      st.velY = 0;
    }

    // Reconcile horizontal velocity against solid wall deflections (accounting for upward slope climb!)
    if (dt > 1e-5) {
      const actualVx = moveRes.appliedDx / dt;
      const actualVyUp = Math.max(0, moveRes.appliedDy / dt);
      const actualVz = moveRes.appliedDz / dt;
      const actualSurfaceSpeed = Math.hypot(actualVx, actualVyUp, actualVz);
      const intendedPlanar = Math.hypot(st.velX, st.velZ);
      if (actualSurfaceSpeed < intendedPlanar * 0.85) {
        st.velX = actualVx;
        st.velZ = actualVz;
      }
    }

    // Apply natural downhill slide if perched on an unwalkable cliff face
    const maxClimbRad = (this.config.maxSlopeClimbDeg * Math.PI) / 180;
    if (moveRes.grounded && moveRes.groundSlopeRad > maxClimbRad + 0.04) {
      const nx = moveRes.groundNormalX;
      const nz = moveRes.groundNormalZ;
      const nHoriz = Math.hypot(nx, nz);
      if (nHoriz > 1e-4) {
        const slideAccel = this.config.steepSlopeSlideAccelMps2 * dt;
        st.velX += (nx / nHoriz) * slideAccel;
        st.velZ += (nz / nHoriz) * slideAccel;
      }
    }

    tf.currX = moveRes.footX;
    tf.currY = moveRes.footY;
    tf.currZ = moveRes.footZ;

    // Void safety guard
    if (tf.currY < -20.0) {
      this.respawnAtOrigin();
      return;
    }

    st.grounded = moveRes.grounded && st.velY <= 0.05;
    st.groundSlopeRad = moveRes.groundSlopeRad;
    st.planarSpeedMps = Math.hypot(st.velX, st.velZ);

    // 7. Smooth Character Orientation toward combat target/lunge OR active movement direction (+Z model forward)
    if (combatOverrideYawRad !== undefined) {
      const deltaYaw = shortestAngleDelta(tf.currYawRad, combatOverrideYawRad);
      const maxTurnStep = 24.0 * dt;
      if (Math.abs(deltaYaw) <= maxTurnStep) {
        tf.currYawRad = wrapAnglePi(combatOverrideYawRad);
      } else {
        tf.currYawRad = wrapAnglePi(tf.currYawRad + Math.sign(deltaYaw) * maxTurnStep);
      }
    } else if (
      !this.activeOverrideHandler &&
      hasMoveInput &&
      (Math.abs(worldDirX) > 1e-4 || Math.abs(worldDirZ) > 1e-4)
    ) {
      const desiredYaw = Math.atan2(worldDirX, worldDirZ);
      const deltaYaw = shortestAngleDelta(tf.currYawRad, desiredYaw);
      const turnRate = st.grounded
        ? this.config.groundTurnSpeedRadSec
        : this.config.airTurnSpeedRadSec;
      const maxTurnStep = turnRate * dt;
      if (Math.abs(deltaYaw) <= maxTurnStep) {
        tf.currYawRad = wrapAnglePi(desiredYaw);
      } else {
        tf.currYawRad = wrapAnglePi(tf.currYawRad + Math.sign(deltaYaw) * maxTurnStep);
      }
    }

    // 8. State Machine Resolution (Idle / Walk / Run / Sprint / Jump / Fall / Land)
    if (!this.activeOverrideHandler) {
      if (!st.grounded) {
        st.airborneTimeSec += dt;
        if (st.state === 'jump' && st.velY > 0.35) {
          // Remain in 'jump' upward trajectory
        } else {
          this.setState(st, 'fall');
        }
      } else {
        // Just touched down from airborne state!
        if (!wasGrounded && st.airborneTimeSec > 0.07) {
          st.lastLandingImpactSpeedMps = preMoveFallSpeed;
          st.landingTimerSec = hasMoveInput
            ? this.config.landingHoldSec * 0.55
            : this.config.landingHoldSec;
          st.airborneTimeSec = 0;
          this.setState(st, 'land');
          this.eventBus.emit('character:landed', { impactSpeed: preMoveFallSpeed });
        } else {
          st.airborneTimeSec = 0;
          if (st.crouched) {
            this.setState(st, hasMoveInput ? 'crouch-walk' : 'crouch-idle');
          } else if (st.landingTimerSec > 0) {
            this.setState(st, 'land');
          } else if (!hasMoveInput && st.planarSpeedMps < 0.16) {
            this.setState(st, 'idle');
          } else if (this.enabled && snap.sprintHeld && hasMoveInput) {
            this.setState(st, 'sprint');
          } else if (
            this.enabled &&
            (snap.walkModifierActive || (hasMoveInput && inputMag < 0.55))
          ) {
            this.setState(st, 'walk');
          } else {
            this.setState(st, 'run');
          }
        }
      }
    }
  }

  public dispose(): void {
    this.world.destroyEntity(this.entityId);
  }

  private setState(st: CharacterStateData, next: CharacterActionStateId): void {
    if (st.state === next) return;
    const prev = st.state;
    st.previousState = prev;
    st.state = next;
    st.stateElapsedSec = 0;
    this.eventBus.emit('character:state-changed', {
      previous: prev,
      current: next,
      planarSpeed: st.planarSpeedMps,
    });
  }
}

/**
 * PostUpdate interpolation & visual/animation synchronization system (priority 10).
 * Interpolates fixed-step transforms using `context.alpha` and drives `CharacterVisualRig`.
 */
export class CharacterVisualSyncSystem implements ISystem {
  public readonly id = 'character-visual-sync';
  public readonly phase = 'postUpdate' as const;
  public readonly priority = 10;

  public constructor(
    private readonly controllerEntityId: EntityId,
    private readonly visualRig: CharacterVisualRig,
  ) {}

  public execute(world: World, context: SystemTickContext): void {
    const tf = world.getComponent(this.controllerEntityId, CharacterTransformComponent);
    const st = world.getComponent(this.controllerEntityId, CharacterStateComponent);
    if (!tf || !st) return;

    const alpha = context.alpha;
    tf.interpX = tf.prevX + (tf.currX - tf.prevX) * alpha;
    tf.interpY = tf.prevY + (tf.currY - tf.prevY) * alpha;
    tf.interpZ = tf.prevZ + (tf.currZ - tf.prevZ) * alpha;
    tf.interpYawRad = wrapAnglePi(
      tf.prevYawRad + shortestAngleDelta(tf.prevYawRad, tf.currYawRad) * alpha,
    );

    this.visualRig.syncTransformAndAnimation(
      tf.interpX,
      tf.interpY,
      tf.interpZ,
      tf.interpYawRad,
      st.state,
      st.planarSpeedMps,
      st.grounded,
      context.dtSec,
    );
  }
}

export function shortestAngleDelta(fromRad: number, toRad: number): number {
  let diff = (toRad - fromRad) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

export function wrapAnglePi(angleRad: number): number {
  let a = angleRad % (Math.PI * 2);
  if (a > Math.PI) a -= Math.PI * 2;
  if (a < -Math.PI) a += Math.PI * 2;
  return a;
}
