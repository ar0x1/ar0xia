import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { AssetManager } from '../../src/assets/AssetManager';
import { GRAPHICS_PRESETS } from '../../src/config/EngineConfig';
import { World } from '../../src/core/ecs/World';
import { VerificationEnvironment } from '../../src/rendering/VerificationEnvironment';

describe('AssetManager & VerificationEnvironment Disposal', () => {
  it('deduplicates concurrent loads and disposes exactly once when refCount hits zero', async () => {
    const assets = new AssetManager();
    let loadCalls = 0;
    let disposeCalls = 0;

    const descriptor = {
      id: 'test:mesh:stone',
      kind: 'geometry' as const,
      load: async () => {
        loadCalls += 1;
        await new Promise((resolve) => setTimeout(resolve, 10));
        return { vertices: 128 };
      },
      estimateBytes: () => 4096,
      dispose: () => {
        disposeCalls += 1;
      },
    };

    const [h1, h2] = await Promise.all([
      assets.acquire(descriptor),
      assets.acquire(descriptor),
    ]);

    expect(loadCalls).toBe(1);
    expect(assets.getRefCount('test:mesh:stone')).toBe(2);
    expect(assets.getDiagnostics().accountedBytes).toBe(4096);

    h1.release();
    // Idempotent double release on h1 must not decrement h2's reference!
    h1.release();
    expect(assets.getRefCount('test:mesh:stone')).toBe(1);
    expect(disposeCalls).toBe(0);

    h2.release();
    expect(assets.getRefCount('test:mesh:stone')).toBe(0);
    expect(assets.hasResident('test:mesh:stone')).toBe(false);
    expect(assets.getDiagnostics().accountedBytes).toBe(0);
    expect(disposeCalls).toBe(1);
  });

  it('initializes, steps, and cleanly disposes all M1 VerificationEnvironment resources', () => {
    const scene = new THREE.Scene();
    const world = new World();
    const assets = new AssetManager();
    const env = new VerificationEnvironment(scene, world, assets);

    env.init(GRAPHICS_PRESETS.high, true);

    expect(world.entityCount).toBeGreaterThanOrEqual(2);
    expect(assets.getDiagnostics().residentCount).toBeGreaterThanOrEqual(10);
    expect(assets.getDiagnostics().accountedBytes).toBeGreaterThan(0);

    // Step fixed motion + interpolation phases to verify transform updates
    world.runPhase('fixedUpdate', 1 / 60, 0, 1);
    world.runPhase('postUpdate', 1 / 60, 0.5, 1);

    env.setGridVisible(false);
    expect(env.isGridVisible).toBe(false);
    env.applyGraphicsPreset(GRAPHICS_PRESETS.low);

    env.dispose();
    expect(world.entityCount).toBe(0);
    expect(assets.getDiagnostics().residentCount).toBe(0);
    expect(assets.getDiagnostics().accountedBytes).toBe(0);
  });
});
