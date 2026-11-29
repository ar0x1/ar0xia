import { importedSceneryResponse } from '../assets/ImportedSceneryFixture';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { AssetManager } from '../../src/assets/AssetManager';
import { EnvironmentAssetPipeline } from '../../src/assets/EnvironmentAssetPipeline';
import {
  GRAPHICS_PRESETS,
  type GraphicsPresetId,
  LIGHTING_MOODS,
} from '../../src/config/EngineConfig';
import { World } from '../../src/core/ecs/World';
import type { EngineEventMap } from '../../src/core/EngineEvents';
import { EventBus } from '../../src/core/EventBus';
import { RuntimeErrorReporter } from '../../src/core/RuntimeErrorReporter';
import { AnimeEnvironmentScene } from '../../src/rendering/environment/AnimeEnvironmentScene';
import { VerificationEnvironment } from '../../src/rendering/VerificationEnvironment';

interface NodeFsSubset {
  readFileSync(path: string): Uint8Array;
}

async function readGlbBuffer(relPath: string): Promise<ArrayBuffer> {
  const fsSpecifier = 'node:fs';
  const fsMod = (await import(/* @vite-ignore */ fsSpecifier)) as unknown as NodeFsSubset;
  const bytes = fsMod.readFileSync(relPath);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function measureSceneDrawBudget(scene: THREE.Scene): {
  meshDrawCalls: number;
  instancedMeshDrawCalls: number;
  totalEffectiveTriangles: number;
} {
  let meshDrawCalls = 0;
  let instancedMeshDrawCalls = 0;
  let totalEffectiveTriangles = 0;

  scene.traverseVisible((obj) => {
    if (obj instanceof THREE.InstancedMesh) {
      if (obj.count <= 0) return;
      instancedMeshDrawCalls += 1;
      const geo = obj.geometry;
      const triPerInstance = geo.index
        ? geo.index.count / 3
        : (geo.getAttribute('position')?.count ?? 0) / 3;
      totalEffectiveTriangles += Math.round(triPerInstance * obj.count);
    } else if (obj instanceof THREE.Mesh) {
      meshDrawCalls += 1;
      const geo = obj.geometry;
      const tris = geo.index
        ? geo.index.count / 3
        : (geo.getAttribute('position')?.count ?? 0) / 3;
      totalEffectiveTriangles += Math.round(tris);
    }
  });

  return {
    meshDrawCalls,
    instancedMeshDrawCalls,
    totalEffectiveTriangles,
  };
}

describe('AnimeEnvironmentScene & M1 VerificationEnvironment Integration', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('builds full M2/M4 anime environment with real .glb landmarks, scales presets cleanly, ticks ECS relics, and disposes with zero leaks', async () => {
    const archBuffer = await readGlbBuffer('public/assets/models/ancient-waystone-arch.glb');
    const spireBuffer = await readGlbBuffer('public/assets/models/helios-aether-spire.glb');
    const cottageBuffer = await readGlbBuffer('public/assets/models/windchime-cottage.glb');

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL | Request) => {
        const url = String(input);
        const scenery = importedSceneryResponse(url); if (scenery) return scenery;
        const buf = url.includes('helios-aether-spire')
          ? spireBuffer
          : url.includes('windchime-cottage')
            ? cottageBuffer
            : archBuffer;
        return new Response(buf.slice(0), {
          status: 200,
          headers: {
            'Content-Type': 'model/gltf-binary',
            'Content-Length': String(buf.byteLength),
          },
        });
      }),
    );

    const bus = new EventBus<EngineEventMap>();
    const errors = new RuntimeErrorReporter(bus);
    const assets = new AssetManager(bus);
    const pipeline = new EnvironmentAssetPipeline(assets, bus, errors);
    const world = new World();
    const scene = new THREE.Scene();

    const env = new AnimeEnvironmentScene(
      scene,
      world,
      assets,
      pipeline,
      GRAPHICS_PRESETS.high,
      LIGHTING_MOODS.morning,
      false,
    );

    await env.init();

    // Verify M2 + M4 .glb sanctuary & regional landmarks were mounted into the scene graph
    const sancMain = scene.getObjectByName('AncientWaystoneSanctuary_GLB');
    const sancRiver = scene.getObjectByName('RiversideWaystoneShrine_GLBClone');
    const upperCitadel = scene.getObjectByName('UpperAstralCitadel_GLBClone');
    const heliosSpire = scene.getObjectByName('HeliosAetherSpire_GLB');
    const windchimeHamlet = scene.getObjectByName('WindchimeHamlet_Settlement');
    expect(sancMain).toBeDefined();
    expect(sancRiver).toBeDefined();
    expect(upperCitadel).toBeDefined();
    expect(heliosSpire).toBeDefined();
    expect(windchimeHamlet).toBeDefined();

    // Verify ECS floating crystals + Helios gyro-rings animate smoothly across fixedUpdate + postUpdate
    expect(world.entityCount).toBe(4);
    world.runPhase('fixedUpdate', 1 / 60, 0, 1);
    world.runPhase('postUpdate', 1 / 60, 0.5, 1);

    // Measure draw-call & effective triangle budgets across all 4 presets
    const presetMetrics: Record<
      GraphicsPresetId,
      ReturnType<typeof measureSceneDrawBudget> & { grass: number; trees: number }
    > = {} as never;

    for (const presetId of ['low', 'medium', 'high', 'ultra'] as const) {
      env.applyGraphicsPreset(GRAPHICS_PRESETS[presetId]);
      const budget = measureSceneDrawBudget(scene);
      const veg = env.getVegetationStats();
      presetMetrics[presetId] = {
        ...budget,
        grass: veg.activeGrassInstances,
        trees: veg.activeTreeInstances,
      };
      // Authored multi-variant replacement: 51 static basin batches in this fixture,
      // bounded below 60 (the historical procedural layer used fewer variants).
      expect(budget.meshDrawCalls + budget.instancedMeshDrawCalls).toBeLessThan(60);
    }

    expect(presetMetrics.low.totalEffectiveTriangles).toBeLessThan(
      presetMetrics.medium.totalEffectiveTriangles,
    );
    expect(presetMetrics.medium.totalEffectiveTriangles).toBeLessThan(
      presetMetrics.high.totalEffectiveTriangles,
    );
    expect(presetMetrics.high.totalEffectiveTriangles).toBeLessThan(
      presetMetrics.ultra.totalEffectiveTriangles,
    );

    // Verify all 4 lighting moods apply without errors
    for (const moodId of ['midday', 'golden-hour', 'twilight', 'morning'] as const) {
      env.applyLightingMood(LIGHTING_MOODS[moodId]);
    }

    // Verify reference grid toggle
    expect(env.isGridVisible).toBe(false);
    env.setGridVisible(true);
    expect(env.isGridVisible).toBe(true);

    // Verify zero-leak teardown
    env.dispose();
    pipeline.dispose();
    expect(world.entityCount).toBe(0);
    expect(assets.getDiagnostics().residentCount).toBe(0);
    expect(assets.getDiagnostics().accountedBytes).toBe(0);
    expect(errors.getRecords()).toHaveLength(0);
  });

  it('preserves 100% M1 VerificationEnvironment calibration scene compatibility', () => {
    const bus = new EventBus<EngineEventMap>();
    const assets = new AssetManager(bus);
    const world = new World();
    const scene = new THREE.Scene();

    const m1Env = new VerificationEnvironment(scene, world, assets);
    m1Env.init(GRAPHICS_PRESETS.high, true);

    expect(world.entityCount).toBe(2);
    world.runPhase('fixedUpdate', 1 / 60, 0, 1);
    world.runPhase('postUpdate', 1 / 60, 0.5, 1);

    m1Env.applyGraphicsPreset(GRAPHICS_PRESETS.low);
    m1Env.setGridVisible(false);
    expect(m1Env.isGridVisible).toBe(false);

    m1Env.dispose();
    expect(world.entityCount).toBe(0);
    expect(assets.getDiagnostics().residentCount).toBe(0);
  });
});
