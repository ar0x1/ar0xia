import { importedSceneryResponse } from '../../assets/ImportedSceneryFixture';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { AssetManager } from '../../../src/assets/AssetManager';
import { EnvironmentAssetPipeline } from '../../../src/assets/EnvironmentAssetPipeline';
import { World } from '../../../src/core/ecs/World';
import { EventBus } from '../../../src/core/EventBus';
import type { EngineEventMap } from '../../../src/core/EngineEvents';
import { InputManager } from '../../../src/core/input/InputManager';
import { KeyboardMouseAdapter } from '../../../src/core/input/KeyboardMouseAdapter';
import { PhysicsWorld } from '../../../src/physics/PhysicsWorld';
import { AnimeEnvironmentScene } from '../../../src/rendering/environment/AnimeEnvironmentScene';
import {
  GRAPHICS_PRESETS,
  LIGHTING_MOODS,
} from '../../../src/config/EngineConfig';
import { MemoryWorldSave } from '../../../src/persistence/WorldSaveStore';
import { LivingWorldEngine } from '../../../src/world/living/LivingWorldEngine';
import { LIVING_ACTORS } from '../../../src/world/living/LivingTypes';
import { LocalNavigation } from '../../../src/world/living/LocalNavigation';
import { TerrainHeightfield } from '../../../src/rendering/environment/TerrainHeightfield';

async function file(path: string): Promise<ArrayBuffer> {
  const specifier = 'node:fs';
  const fs = (await import(/* @vite-ignore */ specifier)) as {
    readFileSync(path: string): Uint8Array;
  };
  const data = fs.readFileSync(path);
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  return copy.buffer;
}
async function drain(): Promise<void> {
  for (let i = 0; i < 30; i++)
    await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('M6 real world / living assets / physics / streaming integration', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
  it('loads original living rigs, routes NPCs, greets, keeps legacy storms dry, unloads resources and restores persistent state with zero tracked leaks', async () => {
    const buffers = new Map<string, ArrayBuffer>();
    for (const name of [
      'ancient-waystone-arch',
      'helios-aether-spire',
      'windchime-cottage',
      'windchime-civilian',
      'aurelia-moonhart',
      'crested-skyfinch',
    ])
      buffers.set(name, await file(`public/assets/models/${name}.glb`));
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        const scenery = importedSceneryResponse(String(url)); if (scenery) return scenery;
        const name = String(url).split('/').pop()!.replace('.glb', '');
        const buffer = buffers.get(name);
        if (!buffer) return new Response('missing', { status: 404 });
        return new Response(buffer.slice(0), {
          headers: { 'Content-Type': 'model/gltf-binary' },
        });
      }),
    );
    const world = new World(),
      bus = new EventBus<EngineEventMap>(),
      assets = new AssetManager(bus),
      pipeline = new EnvironmentAssetPipeline(assets, bus);
    const physics = await PhysicsWorld.create();
    world.registerSystem(physics);
    const scene = new THREE.Scene(),
      environment = new AnimeEnvironmentScene(
        scene,
        world,
        assets,
        pipeline,
        GRAPHICS_PRESETS.high,
        LIGHTING_MOODS.morning,
        false,
      );
    await environment.init(physics);
    const input = new InputManager(bus),
      keyboard = new KeyboardMouseAdapter();
    input.registerAdapter(keyboard);
    const player = {
      x: 72,
      y: environment.heightfield.sampleHeight(72, 103),
      z: 103,
    };
    const backend = new MemoryWorldSave();
    const living = new LivingWorldEngine({
      scene,
      world,
      assets,
      pipeline,
      physics,
      environment,
      input,
      bus,
      backend,
      getPlayer: (out) => {
        Object.assign(out, player);
        return true;
      },
    });
    await living.init();
    world.registerSystem(living);
    world.registerSystem(living.renderSystem);
    living.clock.speed = 0;
    living.clock.setHour(9);
    const step = (count: number) => {
      for (let f = 0; f < count; f++) {
        input.pollFrame();
        world.runPhase('fixedUpdate', 1 / 60, 0, f);
        bus.flush();
        world.runPhase('postUpdate', 1 / 60, 1, f);
      }
    };
    for (let i = 0; i < 18; i++) {
      step(2);
      await drain();
    }
    let d = living.getDiagnostics();
    expect(d.loadedVisuals).toBeGreaterThan(5);
    expect(d.failures).toBe(0);
    expect(d.activeNpcs).toBe(6);
    const npc = living.actors.actors.find((a) => a.def.id === 'mira')!;
    expect(npc.visual?.clips.map((c) => c.name)).toContain('Sitting');
    expect(
      npc.visual?.clips.find((c) => c.name === 'Talking')?.tracks.length,
    ).toBeGreaterThan(0);
    const deer = living.actors.actors.find((a) => a.def.kind === 'deer')!,
      bird = living.actors.actors.find((a) => a.def.kind === 'bird')!;
    for (const a of [npc, deer, bird]) {
      let bones = 0;
      a.visual?.root.traverse((o) => {
        if ((o as THREE.SkinnedMesh).isSkinnedMesh)
          bones = (o as THREE.SkinnedMesh).skeleton.bones.length;
      });
      expect(bones).toBeGreaterThan(2);
    }
    const initial = { ...npc.record };
    step(300);
    expect(
      Math.hypot(npc.record.x - initial.x, npc.record.z - initial.z),
    ).toBeGreaterThan(0.2);
    expect(npc.physics).not.toBeNull();
    expect(npc.record.y).toBeGreaterThan(2.5);
    player.x = npc.record.x + 1;
    player.z = npc.record.z;
    player.y = npc.record.y;
    let greeted = false;
    bus.on('living:npc-interaction', (e) => {
      if (e.id === 'mira') greeted = true;
    });
    step(1);
    keyboard.simulateKeyDown('KeyF');
    step(1);
    keyboard.simulateKeyUp('KeyF');
    bus.flush();
    expect(greeted).toBe(true);
    expect(npc.record.state).toBe('talking');
    living.actors.disturb(deer.record.x, deer.record.z, 5);
    expect(deer.record.state).toBe('fleeing');
    living.selectWeather('heavy-rain');
    step(600);
    expect(living.weather.target).toBe('cloudy');
    expect(living.precipitation.rain.visible).toBe(false);
    expect(living.precipitation.rain.geometry.drawRange.count).toBe(0);
    expect(living.ambience.weights.rain).toBe(0);
    const legacyStorm = living.snapshot();
    legacyStorm.weather.target = 'heavy-rain';
    legacyStorm.weather.current.rain = 1;
    legacyStorm.weather.current.wetness = 1;
    living.restore(legacyStorm);
    expect(living.weather.target).toBe('cloudy');
    expect(living.weather.current.rain).toBe(0);
    expect(living.weather.current.wetness).toBe(0);
    living.clock.setHour(0);
    step(16);
    expect(environment.lightingSystem.directionalSunLight.intensity).toBe(0);
    const savedPosition = { ...npc.record };
    await living.save();
    expect(living.persistence.status).toBe('saved');
    const checkpoint = await living.persistence.load();
    expect(checkpoint?.actors.find((a) => a.id === 'mira')?.x).toBe(
      savedPosition.x,
    );
    const beforeUnload = assets.getDiagnostics().accountedBytes;
    player.x = -265;
    player.z = -265;
    step(790);
    await drain();
    d = living.getDiagnostics();
    expect(d.loadedVisuals).toBe(0);
    expect(d.physics).toBe(0);
    expect(d.full + d.simplified).toBe(0);
    expect(assets.getDiagnostics().accountedBytes).toBeLessThan(beforeUnload);
    expect(npc.record.x).toBe(savedPosition.x);
    living.restore(checkpoint!);
    expect(living.clock.hour).toBeCloseTo(0.0044, 1);
    expect(npc.record.x).toBe(savedPosition.x);
    player.x = 72;
    player.z = 103;
    for (let i = 0; i < 18; i++) {
      step(1);
      await drain();
    }
    expect(living.getDiagnostics().loadedVisuals).toBeGreaterThan(0);
    living.dispose();
    await drain();
    environment.dispose();
    physics.dispose();
    world.dispose();
    input.dispose();
    pipeline.dispose();
    assets.disposeAll();
    expect(assets.getDiagnostics().residentCount).toBe(0);
    expect(assets.getDiagnostics().accountedBytes).toBe(0);
  }, 30000);

  it('bounds local navigation around obstacles and rejects water / steep terrain', async () => {
    const terrain = new TerrainHeightfield();
    const physics = await PhysicsWorld.create();
    physics.addTerrainCollider((x, z) => terrain.sampleHeight(x, z), 160, 80);
    physics.addStaticBox(70, 4.5, 103, 1.5, 2, 1.5);
    physics.stepManual(1 / 60);
    const nav = new LocalNavigation(terrain, physics);
    expect(nav.walkable(terrain.RiverCenterX(75), 75)).toBe(false);
    const route = nav.route({ x: 65, z: 103 }, { x: 75, z: 103 });
    expect(route.length).toBeGreaterThan(1);
    expect(route.some((p) => Math.abs(p.z - 103) > 1)).toBe(true);
    physics.dispose();
  });

  it('measures realistic 24-actor full-world CPU updates and distant simulation throttling', async () => {
    const world = new World(),
      bus = new EventBus<EngineEventMap>(),
      assets = new AssetManager(bus),
      pipeline = new EnvironmentAssetPipeline(assets, bus);
    // Real world geometry; missing network assets intentionally use existing environment fallbacks.
    const buffers = new Map<string, ArrayBuffer>();
    for (const name of [
      'ancient-waystone-arch',
      'helios-aether-spire',
      'windchime-cottage',
      'windchime-civilian',
      'aurelia-moonhart',
      'crested-skyfinch',
    ])
      buffers.set(name, await file(`public/assets/models/${name}.glb`));
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async (url: string) =>
          importedSceneryResponse(String(url)) ?? new Response(
            buffers
              .get(String(url).split('/').pop()!.replace('.glb', ''))!
              .slice(0),
          ),
      ),
    );
    const physics = await PhysicsWorld.create();
    world.registerSystem(physics);
    const scene = new THREE.Scene();
    const environment = new AnimeEnvironmentScene(
      scene,
      world,
      assets,
      pipeline,
      GRAPHICS_PRESETS.high,
      LIGHTING_MOODS.morning,
      false,
    );
    await environment.init(physics);
    const input = new InputManager();
    const player = { x: 72, y: 3.3, z: 103 };
    const living = new LivingWorldEngine({
      scene,
      world,
      assets,
      pipeline,
      physics,
      environment,
      input,
      bus,
      backend: new MemoryWorldSave(),
      getPlayer: (out) => {
        Object.assign(out, player);
        return true;
      },
    });
    await living.init();
    world.registerSystem(living);
    world.registerSystem(living.renderSystem);
    living.clock.setHour(12);
    const tick = () => {
      world.runPhase('fixedUpdate', 1 / 60, 0, 0);
      bus.flush();
      world.runPhase('postUpdate', 1 / 60, 1, 0);
    };
    for (let i = 0; i < 18; i++) {
      tick();
      await drain();
    }
    for (let i = 0; i < 180; i++) tick();
    const times: number[] = [];
    for (let i = 0; i < 600; i++) {
      const start = performance.now();
      tick();
      times.push(performance.now() - start);
    }
    const mean = times.reduce((a, b) => a + b, 0) / times.length;
    times.sort((a, b) => a - b);
    console.info(
      'M6_WORLD_CPU',
      JSON.stringify({
        actors: LIVING_ACTORS.length,
        samples: times.length,
        meanMs: mean,
        p95Ms: times[570],
        maxMs: times[times.length - 1],
        living: (({ actors: _actors, chunkStates: _chunks, ...summary }) =>
          summary)(living.getDiagnostics()),
        colliders: physics.colliderCount,
        assets: assets.getDiagnostics(),
      }),
    );
    expect(mean).toBeLessThan(8);
    player.x = -270;
    player.z = -270;
    tick();
    expect(
      living.getDiagnostics().full + living.getDiagnostics().simplified,
    ).toBe(0);
    living.dispose();
    await drain();
    environment.dispose();
    physics.dispose();
    input.dispose();
    pipeline.dispose();
    world.dispose();
    assets.disposeAll();
    expect(assets.getDiagnostics().residentCount).toBe(0);
  }, 30000);
});
