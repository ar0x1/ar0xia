import { importedSceneryResponse } from '../assets/ImportedSceneryFixture';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { AssetManager } from '../../src/assets/AssetManager';
import { EnvironmentAssetPipeline } from '../../src/assets/EnvironmentAssetPipeline';
import {
  CharacterControllerSystem,
  CharacterVisualSyncSystem,
} from '../../src/character/CharacterControllerSystem';
import { CharacterVisualRig } from '../../src/character/CharacterVisualRig';
import { ThirdPersonCameraSystem } from '../../src/character/ThirdPersonCameraSystem';
import { GRAPHICS_PRESETS, LIGHTING_MOODS } from '../../src/config/EngineConfig';
import { World } from '../../src/core/ecs/World';
import type { EngineEventMap } from '../../src/core/EngineEvents';
import { EventBus } from '../../src/core/EventBus';
import { InputManager } from '../../src/core/input/InputManager';
import { KeyboardMouseAdapter } from '../../src/core/input/KeyboardMouseAdapter';
import { RuntimeErrorReporter } from '../../src/core/RuntimeErrorReporter';
import { PhysicsWorld } from '../../src/physics/PhysicsWorld';
import { AnimeEnvironmentScene } from '../../src/rendering/environment/AnimeEnvironmentScene';

interface NodeFsSubset {
  readFileSync(path: string): Uint8Array;
}

async function readBinaryFile(relPath: string): Promise<ArrayBuffer> {
  const fsSpecifier = 'node:fs';
  const fsMod = (await import(/* @vite-ignore */ fsSpecifier)) as unknown as NodeFsSubset;
  const bytes = fsMod.readFileSync(relPath);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

describe('M3 End-to-End Valley & MovementTestCourse Integration', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('spawns Wayfarer in M2 valley MovementTestCourse, traverses terrain & course, profiles <2.5ms/step CPU budget, and disposes cleanly', async () => {
    const sanctuaryBuffer = await readBinaryFile('public/assets/models/ancient-waystone-arch.glb');
    const spireBuffer = await readBinaryFile('public/assets/models/helios-aether-spire.glb');
    const cottageBuffer = await readBinaryFile('public/assets/models/windchime-cottage.glb');
    const wayfarerBuffer = await readBinaryFile('public/assets/models/ar0xia-wayfarer-prototype.glb');

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL | Request) => {
        const url = String(input);
        const scenery = importedSceneryResponse(url); if (scenery) return scenery;
        const buf = url.includes('wayfarer')
          ? wayfarerBuffer
          : url.includes('helios-aether-spire')
            ? spireBuffer
            : url.includes('windchime-cottage')
              ? cottageBuffer
              : sanctuaryBuffer;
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
    let runtimeErrorCount = 0;
    bus.on('engine:error', () => {
      runtimeErrorCount += 1;
    });

    const errors = new RuntimeErrorReporter(bus);
    const assets = new AssetManager(bus);
    const pipeline = new EnvironmentAssetPipeline(assets, bus, errors);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.15, 1200);
    const ecs = new World();
    const input = new InputManager(bus);
    const km = new KeyboardMouseAdapter();
    input.registerAdapter(km);

    const physics = await PhysicsWorld.create(-24.0);
    const env = new AnimeEnvironmentScene(
      scene,
      ecs,
      assets,
      pipeline,
      GRAPHICS_PRESETS.high,
      LIGHTING_MOODS.morning,
      false,
    );
    await env.init(physics);
    physics.stepManual(1 / 60);

    // Confirm terrain trimesh + test course + ruin colliders registered
    expect(physics.colliderCount).toBeGreaterThanOrEqual(40);

    const spawn = env.spawnInfo;
    expect(spawn.footX).toBeCloseTo(18.5, 1);
    expect(spawn.footZ).toBeCloseTo(4.0, 1);

    const rig = new CharacterVisualRig(assets, pipeline, env.materialLibrary);
    await rig.init(scene);

    const charPhys = physics.createCharacterController({
      footX: spawn.footX,
      footY: spawn.footY,
      footZ: spawn.footZ,
    });

    let camSysRef: ThirdPersonCameraSystem | null = null;
    const controller: CharacterControllerSystem = new CharacterControllerSystem(
      ecs,
      input,
      charPhys,
      bus,
      {
        spawnFootX: spawn.footX,
        spawnFootY: spawn.footY,
        spawnFootZ: spawn.footZ,
        spawnYawRad: spawn.initialYawRad,
        getCameraYawRad: (): number => (camSysRef ? camSysRef.yawRad : spawn.initialYawRad + Math.PI),
      },
    );

    const camSys: ThirdPersonCameraSystem = new ThirdPersonCameraSystem(
      camera,
      input,
      {
        getInterpolatedFootPosition: (out): void => controller.getInterpolatedFootPosition(out),
        isGrounded: (): boolean => controller.isGrounded(),
      },
      physics,
      spawn.initialYawRad + Math.PI,
      0.05,
    );
    camSysRef = camSys;

    const visualSync = new CharacterVisualSyncSystem(controller.entityId, rig);

    ecs.registerSystem(controller);
    ecs.registerSystem(physics);
    ecs.registerSystem(visualSync);
    ecs.registerSystem(camSys);

    // Profile 120 full preUpdate + fixedUpdate + postUpdate simulation steps while sprinting across the valley & test course
    km.simulateKeyDown('ShiftLeft');
    km.simulateKeyDown('KeyW');

    const t0 = performance.now();
    for (let f = 0; f < 120; f += 1) {
      input.pollFrame();
      ecs.runPhase('preUpdate', 1 / 60, 0.5, f + 1);
      ecs.runPhase('fixedUpdate', 1 / 60, 0.5, f + 1);
      ecs.runPhase('postUpdate', 1 / 60, 0.5, f + 1);
    }
    const avgFrameMs = (performance.now() - t0) / 120;

    // Combined Character + Rapier 128x128 Trimesh Physics + Skeleton AnimationMixer + Spring-Arm Camera < 2.5 ms/frame!
    expect(avgFrameMs).toBeLessThan(2.5);
    expect(runtimeErrorCount).toBe(0);

    // Teardown cleanly with zero asset leaks
    rig.dispose();
    controller.dispose();
    charPhys.dispose();
    env.dispose();
    pipeline.dispose();
    physics.dispose();
    input.dispose();

    expect(assets.getDiagnostics().residentCount).toBe(0);
    expect(assets.getDiagnostics().accountedBytes).toBe(0);
  });
});
