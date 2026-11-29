import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import {
  getNextLightingMood,
  resolveEngineConfig,
} from '../../src/config/EngineConfig';
import type { EngineEventMap } from '../../src/core/EngineEvents';
import { EventBus } from '../../src/core/EventBus';
import { InputManager } from '../../src/core/input/InputManager';
import {
  DiagnosticCameraSystem,
  ENVIRONMENT_SCENIC_VIEWPOINTS,
} from '../../src/rendering/DiagnosticCameraSystem';

describe('M2 EngineConfig & Scenic Camera Viewpoints', () => {
  it('parses M2 URL overrides for mood, scene mode, and FOV clamping', () => {
    const defaults = resolveEngineConfig('', false);
    expect(defaults.milestone).toMatch(/^M\d/);
    expect(defaults.sceneMode).toBe('environment');
    expect(defaults.initialLightingMood).toBe('morning');
    expect(defaults.runtime.initialCameraFovDeg).toBe(55);

    const custom = resolveEngineConfig(
      '?scene=calibration&mood=golden-hour&fov=75&preset=ultra',
      false,
    );
    expect(custom.sceneMode).toBe('calibration');
    expect(custom.initialLightingMood).toBe('golden-hour');
    expect(custom.runtime.initialCameraFovDeg).toBe(75);
    expect(custom.initialPreset).toBe('ultra');

    // Clamp extreme FOV query values into [40, 85]
    const clampedHigh = resolveEngineConfig('?fov=150', false);
    expect(clampedHigh.runtime.initialCameraFovDeg).toBe(85);
    const clampedLow = resolveEngineConfig('?fov=12', false);
    expect(clampedLow.runtime.initialCameraFovDeg).toBe(38);
  });

  it('cycles lighting moods in deterministic chronological order', () => {
    expect(getNextLightingMood('morning')).toBe('midday');
    expect(getNextLightingMood('midday')).toBe('golden-hour');
    expect(getNextLightingMood('golden-hour')).toBe('twilight');
    expect(getNextLightingMood('twilight')).toBe('morning');
  });

  it('cycles scenic viewpoints and respects ground height clearance', () => {
    const bus = new EventBus<EngineEventMap>();
    const input = new InputManager(bus);
    const camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.15, 1200);
    const camSys = new DiagnosticCameraSystem(camera, input, ENVIRONMENT_SCENIC_VIEWPOINTS);

    expect(camSys.currentViewpoint.label).toBe('Valley & Sanctuary Vista');
    const nextVp = camSys.cycleViewpoint();
    expect(nextVp.label).toBe('Crystal River Crossing');

    // Enforce terrain clearance when terrain height exceeds camera orbital Y
    camSys.setGroundHeightSampler(() => 25.0);
    expect(camera.position.y).toBeGreaterThanOrEqual(25.8);
  });
});
