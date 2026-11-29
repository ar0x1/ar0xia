import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { World } from '../../src/core/ecs/World';
import type { EngineEventMap } from '../../src/core/EngineEvents';
import { EventBus } from '../../src/core/EventBus';
import { InputManager } from '../../src/core/input/InputManager';
import { KeyboardMouseAdapter } from '../../src/core/input/KeyboardMouseAdapter';
import { RuntimeErrorReporter } from '../../src/core/RuntimeErrorReporter';
import { DiagnosticCameraSystem } from '../../src/rendering/DiagnosticCameraSystem';

describe('DiagnosticCameraSystem & RuntimeErrorReporter', () => {
  it('orbits, zooms within bounds, pans camera focus via keyboard/mouse, and resets on R', () => {
    const camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.25, 2000);
    const input = new InputManager();
    const km = new KeyboardMouseAdapter();
    input.registerAdapter(km);

    const world = new World();
    const camSys = new DiagnosticCameraSystem(camera, input);
    world.registerSystem(camSys);

    const initialPos = camera.position.clone();

    // Simulate mouse orbit drag + zoom-in + forward pan
    km.simulateMouseDrag(120, -45, -2.0);
    km.simulateKeyDown('KeyW');
    input.pollFrame();
    world.runPhase('postUpdate', 1 / 60, 0, 1);

    expect(camera.position.equals(initialPos)).toBe(false);
    expect(camera.position.y).toBeGreaterThanOrEqual(0.45);

    // Reset view with KeyR and converge over smoothing steps
    km.simulateKeyUp('KeyW');
    km.simulateKeyDown('KeyR');
    input.pollFrame();
    world.runPhase('postUpdate', 1 / 60, 0, 2);
    km.simulateKeyUp('KeyR');

    for (let i = 0; i < 60; i += 1) {
      input.pollFrame();
      world.runPhase('postUpdate', 1 / 30, 0, i + 3);
    }

    expect(camera.position.distanceTo(initialPos)).toBeLessThan(0.05);
  });

  it('captures bounded runtime error history and emits engine:error events', () => {
    const bus = new EventBus<EngineEventMap>();
    const reporter = new RuntimeErrorReporter(bus, 4);
    const seenMessages: string[] = [];

    bus.on('engine:error', (rec) => {
      seenMessages.push(`${rec.severity}:${rec.message}`);
    });

    reporter.report('warning', 'TestSuite', 'Minor fallback notice');
    reporter.report('error', 'TestSuite', new Error('Simulated shader failure'));

    expect(seenMessages).toEqual([
      'warning:Minor fallback notice',
      'error:Simulated shader failure',
    ]);
    expect(reporter.getLatestFatalOrError()?.message).toBe('Simulated shader failure');

    reporter.dispose();
    expect(reporter.getRecords().length).toBe(0);
  });
});
