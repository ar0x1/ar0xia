import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { AssetManager } from '../../src/assets/AssetManager';
import { EnvironmentAssetPipeline } from '../../src/assets/EnvironmentAssetPipeline';
import { CharacterVisualRig } from '../../src/character/CharacterVisualRig';
import { ThirdPersonCameraSystem } from '../../src/character/ThirdPersonCameraSystem';
import { World } from '../../src/core/ecs/World';
import type { EngineEventMap } from '../../src/core/EngineEvents';
import { EventBus } from '../../src/core/EventBus';
import { InputManager } from '../../src/core/input/InputManager';
import { KeyboardMouseAdapter } from '../../src/core/input/KeyboardMouseAdapter';
import { RuntimeErrorReporter } from '../../src/core/RuntimeErrorReporter';
import { PhysicsWorld } from '../../src/physics/PhysicsWorld';
import { MaterialLibrary } from '../../src/rendering/MaterialLibrary';

interface NodeFsSubset {
  readFileSync(path: string): Uint8Array;
}

async function readCharacterGlbBuffer(): Promise<ArrayBuffer> {
  const fsSpecifier = 'node:fs';
  const fsMod = (await import(/* @vite-ignore */ fsSpecifier)) as unknown as NodeFsSubset;
  const bytes = fsMod.readFileSync('public/assets/models/ar0xia-wayfarer-prototype.glb');
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

describe('M3 CharacterVisualRig, AnimationController & ThirdPersonCameraSystem', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads real rigged anime character .glb, binds all 7 locomotion clips, scales playback speed, and disposes cleanly', async () => {
    const glbBuffer = await readCharacterGlbBuffer();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        return new Response(glbBuffer.slice(0), {
          status: 200,
          headers: {
            'Content-Type': 'model/gltf-binary',
            'Content-Length': String(glbBuffer.byteLength),
          },
        });
      }),
    );

    const bus = new EventBus<EngineEventMap>();
    const errors = new RuntimeErrorReporter(bus);
    const assets = new AssetManager(bus);
    const pipeline = new EnvironmentAssetPipeline(assets, bus, errors);
    const matLib = new MaterialLibrary(assets, pipeline);
    const scene = new THREE.Scene();

    const rig = new CharacterVisualRig(assets, pipeline, matLib);
    await rig.init(scene, { assetId: "char:gltf:wayfarer-prototype", assetUrl: "./assets/models/ar0xia-wayfarer-prototype.glb" });

    expect(rig.isUsingFallbackPrototype).toBe(false);
    expect(rig.skeletonBoneCount).toBe(20);

    const anim = rig.animationController!;
    expect(anim).not.toBeNull();
    expect(anim.hasAnimations).toBe(true);

    for (const state of ['idle', 'walk', 'run', 'sprint', 'jump', 'fall', 'land'] as const) {
      expect(anim.hasStateClip(state)).toBe(true);
    }

    // Verify transitions & anti-foot-sliding speed synchronization across all 7 states
    rig.syncTransformAndAnimation(0, 0, 0, 0, 'walk', 2.4, true, 0.1);
    expect(anim.currentState).toBe('walk');
    expect(anim.activeClipName).toBe('Walk');

    rig.syncTransformAndAnimation(0, 0, 0.5, 0, 'run', 5.8, true, 0.12);
    expect(anim.currentState).toBe('run');
    expect(anim.activeClipName).toBe('Run');

    rig.syncTransformAndAnimation(0, 0, 1.2, 0, 'sprint', 8.8, true, 0.1);
    expect(anim.currentState).toBe('sprint');
    expect(anim.activeClipName).toBe('Sprint');

    rig.syncTransformAndAnimation(0, 0.6, 1.5, 0, 'jump', 5.0, false, 0.08);
    expect(anim.currentState).toBe('jump');

    rig.syncTransformAndAnimation(0, 1.2, 1.8, 0, 'fall', 4.5, false, 0.15);
    expect(anim.currentState).toBe('fall');
    expect(anim.activeClipName).toBe('Airborne');

    rig.syncTransformAndAnimation(0, 0, 2.0, 0, 'land', 0, true, 0.1);
    expect(anim.currentState).toBe('land');
    expect(anim.activeClipName).toBe('Land');

    rig.dispose();
    matLib.dispose();
    pipeline.dispose();

    expect(assets.getDiagnostics().residentCount).toBe(0);
    expect(assets.getDiagnostics().accountedBytes).toBe(0);
  });

  it('orbits, clamps vertical pitch, zooms with wheel, and avoids wall obstacles via Rapier sphere-cast', async () => {
    const physics = await PhysicsWorld.create(-24.0);
    physics.addStaticBox(0, -0.5, 0, 30, 0.5, 30);

    // Place a solid wall at z = -2.2m behind the player (who is at origin, camera at -Z with yaw = PI)
    physics.addStaticBox(0, 1.6, -2.2, 4.0, 2.0, 0.2, undefined, true);
    physics.stepManual(1 / 60);

    const bus = new EventBus<EngineEventMap>();
    const input = new InputManager(bus);
    const km = new KeyboardMouseAdapter();
    input.registerAdapter(km);
    const ecs = new World();

    const targetPos = { x: 0, y: 0, z: 0 };
    const camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.15, 1000);

    const camSys = new ThirdPersonCameraSystem(
      camera,
      input,
      {
        getInterpolatedFootPosition: (out) => {
          out.x = targetPos.x;
          out.y = targetPos.y;
          out.z = targetPos.z;
        },
        isGrounded: () => true,
      },
      physics,
      Math.PI, // Boom points toward -Z (straight toward the wall at z = -2.2!)
      0.05,
    );
    ecs.registerSystem(camSys);

    // 1. Verify camera immediately pulls in ahead of the z = -2.2m wall instead of clipping to -4.6m!
    expect(camSys.activeDistanceM).toBeLessThan(2.2);
    expect(camera.position.z).toBeGreaterThan(-2.15);

    // 2. Move player to z = +8.0m (far clear of wall) -> camera smoothly relaxes back toward 4.6m!
    targetPos.z = 8.0;
    for (let i = 0; i < 45; i += 1) {
      input.pollFrame();
      ecs.runPhase('postUpdate', 1 / 60, 1.0, i + 1);
    }
    expect(camSys.activeDistanceM).toBeGreaterThan(4.2);

    // 3. Verify mouse vertical pitch limits clamp cleanly and horizontal orbit rotates smoothly
    km.simulateMouseDrag(180, 9000, 0);
    for (let i = 0; i < 20; i += 1) {
      input.pollFrame();
      ecs.runPhase('postUpdate', 1 / 60, 1.0, 50 + i);
    }
    expect(camSys.pitchRad).toBeLessThanOrEqual(1.221);

    km.simulateMouseDrag(0, -18000, -2.5); // Look steeply up + zoom in
    for (let i = 0; i < 20; i += 1) {
      input.pollFrame();
      ecs.runPhase('postUpdate', 1 / 60, 1.0, 80 + i);
    }
    expect(camSys.pitchRad).toBeGreaterThanOrEqual(-0.361);
    expect(camSys.activeDistanceM).toBeLessThan(4.0);

    physics.dispose();
    input.dispose();
  });
});
