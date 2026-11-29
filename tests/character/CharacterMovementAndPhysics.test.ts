import { describe, expect, it } from 'vitest';
import {
  CharacterControllerSystem,
  shortestAngleDelta,
} from '../../src/character/CharacterControllerSystem';
import type { ICharacterStateOverrideHandler } from '../../src/character/CharacterStates';
import { World } from '../../src/core/ecs/World';
import type { EngineEventMap } from '../../src/core/EngineEvents';
import { EventBus } from '../../src/core/EventBus';
import { InputManager } from '../../src/core/input/InputManager';
import { KeyboardMouseAdapter } from '../../src/core/input/KeyboardMouseAdapter';
import { PhysicsWorld } from '../../src/physics/PhysicsWorld';

describe('M3 CharacterControllerSystem & Rapier Physics Integration', () => {
  it('supports standing ground contact, walk/run/sprint in all directions, camera-relative movement, and smooth rotation', async () => {
    const physics = await PhysicsWorld.create(-24.0);
    // Flat 80m x 80m stone floor at Y = 0
    physics.addStaticBox(0, -0.5, 0, 40, 0.5, 40);
    physics.stepManual(1 / 60);

    const bus = new EventBus<EngineEventMap>();
    const input = new InputManager(bus);
    const km = new KeyboardMouseAdapter();
    input.registerAdapter(km);

    const ecs = new World();
    const charPhys = physics.createCharacterController({
      footX: 0,
      footY: 0,
      footZ: 0,
    });

    let cameraYaw = Math.PI; // Camera at -Z looking +Z -> pressing W moves along +Z!
    const controller = new CharacterControllerSystem(ecs, input, charPhys, bus, {
      spawnFootX: 0,
      spawnFootY: 0,
      spawnFootZ: 0,
      spawnYawRad: 0,
      getCameraYawRad: () => cameraYaw,
    });

    ecs.registerSystem(controller);
    ecs.registerSystem(physics);

    // 1. Settle standing idle on ground
    for (let i = 0; i < 5; i += 1) {
      input.pollFrame();
      ecs.runPhase('fixedUpdate', 1 / 60, 0, i + 1);
    }
    expect(controller.getStateSnapshot()?.state).toBe('idle');
    expect(controller.getStateSnapshot()?.grounded).toBe(true);
    expect(controller.getTransformSnapshot()?.currY).toBeCloseTo(0, 1);

    // 2. Walk forward (+Z) using AltLeft walk modifier (~2.4 m/s)
    km.simulateKeyDown('AltLeft');
    km.simulateKeyDown('KeyW');
    for (let i = 0; i < 30; i += 1) {
      input.pollFrame();
      ecs.runPhase('fixedUpdate', 1 / 60, 0, i + 10);
    }
    expect(controller.getStateSnapshot()?.state).toBe('walk');
    expect(controller.getStateSnapshot()?.planarSpeedMps).toBeCloseTo(2.4, 1);
    expect(controller.getTransformSnapshot()?.currZ).toBeGreaterThan(0.8);

    // 3. Release AltLeft -> accelerate smoothly to Run (~5.8 m/s)
    km.simulateKeyUp('AltLeft');
    for (let i = 0; i < 30; i += 1) {
      input.pollFrame();
      ecs.runPhase('fixedUpdate', 1 / 60, 0, i + 40);
    }
    expect(controller.getStateSnapshot()?.state).toBe('run');
    expect(controller.getStateSnapshot()?.planarSpeedMps).toBeCloseTo(5.8, 1);

    // 4. Hold ShiftLeft -> Sprint (~8.8 m/s) & verify diagonal normalization (W + D)
    km.simulateKeyDown('ShiftLeft');
    km.simulateKeyDown('KeyD');
    for (let i = 0; i < 30; i += 1) {
      input.pollFrame();
      ecs.runPhase('fixedUpdate', 1 / 60, 0, i + 70);
    }
    expect(controller.getStateSnapshot()?.state).toBe('sprint');
    expect(controller.getStateSnapshot()?.planarSpeedMps).toBeCloseTo(8.8, 1);

    // 5. Release all movement -> smooth deceleration to 0 m/s Idle
    km.simulateKeyUp('ShiftLeft');
    km.simulateKeyUp('KeyD');
    km.simulateKeyUp('KeyW');
    for (let i = 0; i < 30; i += 1) {
      input.pollFrame();
      ecs.runPhase('fixedUpdate', 1 / 60, 0, i + 100);
    }
    expect(controller.getStateSnapshot()?.state).toBe('idle');
    expect(controller.getStateSnapshot()?.planarSpeedMps).toBe(0);

    // 6. Rotate camera 90 deg (cameraYaw = +PI/2 -> forward is -X) & verify smooth character turn
    cameraYaw = Math.PI * 0.5;
    const yawBefore = controller.getTransformSnapshot()!.currYawRad;
    const xBefore = controller.getTransformSnapshot()!.currX;
    km.simulateKeyDown('KeyW');

    // Frame 1: rotation must turn partially (smooth, NOT instant snap!)
    input.pollFrame();
    ecs.runPhase('fixedUpdate', 1 / 60, 0, 140);
    const yawFrame1 = controller.getTransformSnapshot()!.currYawRad;
    expect(Math.abs(shortestAngleDelta(yawBefore, yawFrame1))).toBeGreaterThan(0.05);
    expect(Math.abs(shortestAngleDelta(yawFrame1, -Math.PI * 0.5))).toBeGreaterThan(0.2);

    // After 25 frames (~0.4s): character faces -X (-PI/2) and moved along -X
    for (let i = 0; i < 25; i += 1) {
      input.pollFrame();
      ecs.runPhase('fixedUpdate', 1 / 60, 0, 141 + i);
    }
    expect(
      Math.abs(
        shortestAngleDelta(controller.getTransformSnapshot()!.currYawRad, -Math.PI * 0.5),
      ),
    ).toBeLessThan(0.05);
    expect(controller.getTransformSnapshot()!.currX).toBeLessThan(xBefore - 1.2);

    // Also verify Backward (S) reverses velocity and moves along +X
    km.simulateKeyUp('KeyW');
    km.simulateKeyDown('KeyS');
    const xBeforeBack = controller.getTransformSnapshot()!.currX;
    for (let i = 0; i < 35; i += 1) {
      input.pollFrame();
      ecs.runPhase('fixedUpdate', 1 / 60, 0, 170 + i);
    }
    expect(controller.getTransformSnapshot()!.currX).toBeGreaterThan(xBeforeBack + 0.5);

    controller.dispose();
    charPhys.dispose();
    physics.dispose();
    input.dispose();
  });

  it('executes jump launch, gravity apex, falling, landing event, and recovery to idle', async () => {
    const physics = await PhysicsWorld.create(-24.0);
    physics.addStaticBox(0, -0.5, 0, 30, 0.5, 30);
    physics.stepManual(1 / 60);

    const bus = new EventBus<EngineEventMap>();
    const input = new InputManager(bus);
    const km = new KeyboardMouseAdapter();
    input.registerAdapter(km);

    const ecs = new World();
    const charPhys = physics.createCharacterController({ footX: 0, footY: 0, footZ: 0 });
    const controller = new CharacterControllerSystem(ecs, input, charPhys, bus, {
      spawnFootX: 0,
      spawnFootY: 0,
      spawnFootZ: 0,
      getCameraYawRad: () => Math.PI,
    });
    ecs.registerSystem(controller);
    ecs.registerSystem(physics);

    let landedCount = 0;
    const seenStates = new Set<string>();
    bus.on('character:landed', () => {
      landedCount += 1;
    });
    bus.on('character:state-changed', ({ current }) => {
      seenStates.add(current);
    });

    // Settle on ground
    for (let i = 0; i < 3; i += 1) {
      input.pollFrame();
      ecs.runPhase('fixedUpdate', 1 / 60, 0, i + 1);
    }

    // Trigger Jump!
    km.simulateKeyDown('Space');
    input.pollFrame();
    ecs.runPhase('fixedUpdate', 1 / 60, 0, 10);
    km.simulateKeyUp('Space');

    expect(controller.getStateSnapshot()?.state).toBe('jump');
    expect(controller.getStateSnapshot()?.grounded).toBe(false);

    let maxHeightReached = 0;
    for (let i = 0; i < 75; i += 1) {
      input.pollFrame();
      ecs.runPhase('fixedUpdate', 1 / 60, 0, 11 + i);
      maxHeightReached = Math.max(
        maxHeightReached,
        controller.getTransformSnapshot()!.currY,
      );
    }

    expect(maxHeightReached).toBeGreaterThan(1.35);
    expect(seenStates.has('jump')).toBe(true);
    expect(seenStates.has('fall')).toBe(true);
    expect(seenStates.has('land')).toBe(true);
    expect(landedCount).toBe(1);
    expect(controller.getStateSnapshot()?.state).toBe('idle');
    expect(controller.getStateSnapshot()?.grounded).toBe(true);

    controller.dispose();
    charPhys.dispose();
    physics.dispose();
    input.dispose();
  });

  it('climbs 28 deg slopes, autosteps 0.25m stairs, blocks against solid walls, and supports future state overrides', async () => {
    const physics = await PhysicsWorld.create(-24.0);
    physics.addStaticBox(0, -0.5, 0, 40, 0.5, 40);

    // 28-degree walkable slope along +Z starting at z = 2.0
    const slopeRad = (28 * Math.PI) / 180;
    physics.addStaticBox(0, 1.1, 5.0, 2.0, 0.2, 4.0, { rx: -slopeRad });

    // Solid blocking wall at x = 4.0
    physics.addStaticBox(4.0, 1.5, 0, 0.4, 2.0, 4.0);

    // 0.25m autostep curb at z = -3.0
    physics.addStaticBox(0, 0.125, -4.0, 2.0, 0.125, 1.5);
    physics.stepManual(1 / 60);

    const bus = new EventBus<EngineEventMap>();
    const input = new InputManager(bus);
    const km = new KeyboardMouseAdapter();
    input.registerAdapter(km);

    const ecs = new World();
    const charPhys = physics.createCharacterController({ footX: 0, footY: 0, footZ: 0 });
    const controller = new CharacterControllerSystem(ecs, input, charPhys, bus, {
      spawnFootX: 0,
      spawnFootY: 0,
      spawnFootZ: 0,
      getCameraYawRad: () => Math.PI, // W moves +Z
    });
    ecs.registerSystem(controller);
    ecs.registerSystem(physics);

    // 1. Run up the 28-degree ramp (+Z)
    km.simulateKeyDown('KeyW');
    for (let i = 0; i < 65; i += 1) {
      input.pollFrame();
      ecs.runPhase('fixedUpdate', 1 / 60, 0, i + 1);
    }
    km.simulateKeyUp('KeyW');
    expect(controller.getTransformSnapshot()!.currY).toBeGreaterThan(1.0);
    expect(controller.getStateSnapshot()!.grounded).toBe(true);

    // 2. Respawn at origin & run into solid wall (+X via KeyA when cameraYaw=PI -> rightX=-1, so KeyA moves +X)
    controller.respawnAtOrigin();
    km.simulateKeyDown('KeyA');
    for (let i = 0; i < 60; i += 1) {
      input.pollFrame();
      ecs.runPhase('fixedUpdate', 1 / 60, 0, 100 + i);
    }
    km.simulateKeyUp('KeyA');
    // Wall front face is at x = 3.6; capsule radius 0.32 stops cleanly near x ~ 3.26
    expect(controller.getTransformSnapshot()!.currX).toBeLessThan(3.4);
    expect(controller.getTransformSnapshot()!.currX).toBeGreaterThan(2.8);

    // 3. Respawn & autostep up the 0.25m stone step (-Z via KeyS) without jumping!
    controller.respawnAtOrigin();
    km.simulateKeyDown('KeyS');
    for (let i = 0; i < 55; i += 1) {
      input.pollFrame();
      ecs.runPhase('fixedUpdate', 1 / 60, 0, 200 + i);
    }
    km.simulateKeyUp('KeyS');
    expect(controller.getTransformSnapshot()!.currY).toBeCloseTo(0.25, 1);

    // 4. Verify future action-RPG state override hook (e.g. M5 'dodge')
    let ticksRemaining = 5;
    const mockDodgeHandler: ICharacterStateOverrideHandler = {
      stateId: 'dodge',
      updateFixed: () => {
        ticksRemaining -= 1;
        return {
          finished: ticksRemaining <= 0,
          desiredVelX: 0,
          desiredVelY: 0,
          desiredVelZ: 12.0,
        };
      },
    };
    controller.registerStateOverride(mockDodgeHandler);
    expect(controller.triggerStateOverride('dodge')).toBe(true);
    expect(controller.getStateSnapshot()?.state).toBe('dodge');

    for (let i = 0; i < 25; i += 1) {
      input.pollFrame();
      ecs.runPhase('fixedUpdate', 1 / 60, 0, 300 + i);
    }
    expect(controller.getStateSnapshot()?.state).toBe('idle');

    controller.dispose();
    charPhys.dispose();
    physics.dispose();
    input.dispose();
  });
});
