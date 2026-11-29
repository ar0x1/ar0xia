import { describe, expect, it, vi } from "vitest";
import * as THREE from "three/webgpu";
import { GrassInstanceBuffer } from "../src/rendering/GrassInstanceBuffer";
import { CharacterPreview } from "../src/rendering/CharacterPreview";
import { DistanceCadence } from "../src/core/DistanceCadence";
import {
  ClientSettingsStore,
  validateClientSettings,
} from "../src/persistence/ClientSettings";
import { resolveEngineConfig } from "../src/config/EngineConfig";
import { LoadingProgress } from "../src/ui/LoadingProgress";
import {
  disposeInstanceHierarchy,
  disposeSkeletonInstances,
} from "../src/assets/EnvironmentAssetPipeline";
import { WorldStreaming } from "../src/world/living/WorldStreaming";
import { worldToChunkCoord } from "../src/world/RegionConfig";
function grass() {
  const mesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshBasicMaterial(),
    5,
  );
  for (let i = 0; i < 5; i++) {
    mesh.setMatrixAt(
      i,
      new THREE.Matrix4().makeTranslation(i * 50 - 100, 0, 0),
    );
    mesh.setColorAt(i, new THREE.Color(i / 5, 0, 0));
  }
  return { mesh, buffer: new GrassInstanceBuffer(mesh) };
}
describe("M8 bounded optimizations", () => {
  it("submits exactly the original quality-prefix samples within the guarded fade radius", () => {
    const { mesh, buffer } = grass();
    buffer.update(0, 0, 40, 5);
    expect(mesh.count).toBe(3);
    const matrix = new THREE.Matrix4();
    const positions = [];
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      positions.push(matrix.elements[12]);
    }
    expect(positions.sort((a, b) => a! - b!)).toEqual([-50, 0, 50]);
    buffer.update(0, 0, 40, 2);
    expect(mesh.count).toBe(1);
    mesh.getMatrixAt(0, matrix);
    expect(matrix.elements[12]).toBe(-50);
    buffer.update(0, 0, 40, 5);
    expect(mesh.count).toBe(3);
    mesh.dispose();
    mesh.geometry.dispose();
    (mesh.material as THREE.Material).dispose();
  });
  it("keeps stable instance buffers and bounded refreshes, including empty and re-entry views", () => {
    const { mesh, buffer } = grass(),
      destination = mesh.instanceMatrix.array;
    expect(buffer.update(0, 0, 40, 5)).toBe(true);
    expect(buffer.update(7, 0, 40, 5)).toBe(false);
    expect(buffer.update(9, 0, 40, 5)).toBe(true);
    expect(mesh.instanceMatrix.array).toBe(destination);
    buffer.update(1000, 1000, 40, 5);
    expect(mesh.count).toBe(0);
    buffer.update(-100, 0, 40, 5);
    expect(mesh.count).toBe(2);
    expect(buffer.sourceBytes).toBe(5 * (16 + 3) * 4);
    mesh.dispose();
    mesh.geometry.dispose();
    (mesh.material as THREE.Material).dispose();
  });
  it("does not remove samples that could become visible before the next refresh", () => {
    const { mesh, buffer } = grass();
    buffer.update(0, 0, 40, 5);
    const matrix = new THREE.Matrix4();
    const submitted = new Set();
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      submitted.add(matrix.elements[12]);
    }
    for (const cameraX of [-7.99, 0, 7.99])
      for (const x of [-100, -50, 0, 50, 100])
        if (Math.abs(x - cameraX) <= 40) expect(submitted.has(x)).toBe(true);
    mesh.dispose();
    mesh.geometry.dispose();
    (mesh.material as THREE.Material).dispose();
  });
  it("schedules calm far work at reduced cadence while preserving elapsed time", () => {
    const cadence = new DistanceCadence();
    let calls = 0,
      time = 0;
    for (let i = 0; i < 60; i++) {
      const dt = cadence.take(1 / 60, 200, false);
      if (dt) {
        calls++;
        time += dt;
      }
    }
    expect(calls).toBe(2);
    expect(time).toBeCloseTo(1);
    expect(cadence.skipped).toBe(58);
  });
  it("immediately promotes near or engaged enemies without a catch-up leap", () => {
    const cadence = new DistanceCadence();
    for (let i = 0; i < 12; i++) cadence.take(1 / 60, 200, false);
    expect(cadence.take(1 / 60, 20, false)).toBe(1 / 60);
    expect(cadence.take(1 / 60, 200, true)).toBe(1 / 60);
  });
  it("keeps the existing 64m chunk mapping including negative boundaries", () => {
    const streaming = new WorldStreaming();
    for (const x of [-288, -96.1, -32.1, -32, 0, 31.99, 32, 288])
      for (const z of [-100, 0, 104])
        expect(streaming.chunkKey(x, z)).toBe(worldToChunkCoord(x, z).key);
    streaming.step(0, 0, 0);
    expect(streaming.chunks.get("0:0")?.npc).toBe("full");
  });
  it("releases each cloned skeleton once without disposing shared geometry/material", () => {
    const root = new THREE.Group(),
      bone = new THREE.Bone(),
      skeleton = new THREE.Skeleton([bone]);
    skeleton.computeBoneTexture();
    const geometry = new THREE.BoxGeometry(),
      material = new THREE.MeshBasicMaterial();
    for (let i = 0; i < 2; i++) {
      const mesh = new THREE.SkinnedMesh(geometry, material);
      mesh.bind(skeleton);
      root.add(mesh);
    }
    const dispose = vi.spyOn(skeleton, "dispose"),
      geometryDispose = vi.spyOn(geometry, "dispose"),
      materialDispose = vi.spyOn(material, "dispose");
    disposeSkeletonInstances(root);
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(skeleton.boneTexture).toBeNull();
    expect(geometryDispose).not.toHaveBeenCalled();
    expect(materialDispose).not.toHaveBeenCalled();
    geometry.dispose();
    material.dispose();
  });
  it("releases renderer instance listeners without disposing source-owned shared assets", () => {
    const root = new THREE.Group(),
      geometry = new THREE.BoxGeometry(),
      material = new THREE.MeshBasicMaterial(),
      mesh = new THREE.Mesh(geometry, material);
    root.add(mesh);
    const objectDispose = vi.fn(),
      geoDispose = vi.spyOn(geometry, "dispose"),
      materialDispose = vi.spyOn(material, "dispose");
    mesh.addEventListener("dispose", objectDispose);
    disposeInstanceHierarchy(root);
    expect(objectDispose).toHaveBeenCalledTimes(1);
    expect(geoDispose).not.toHaveBeenCalled();
    expect(materialDispose).not.toHaveBeenCalled();
    geometry.dispose();
    material.dispose();
  });
  it("isolates the actual character and restores camera and every touched layer", () => {
    const scene = new THREE.Scene(),
      player = new THREE.Group(),
      child = new THREE.Object3D(),
      light = new THREE.DirectionalLight(),
      camera = new THREE.PerspectiveCamera();
    player.add(child);
    scene.add(player, light);
    player.position.set(12, 2, 4);
    camera.position.set(1, 2, 3);
    child.layers.enable(4);
    const originalPosition = camera.position.clone(),
      childMask = child.layers.mask;
    const render = vi.fn();
    const preview = new CharacterPreview(scene, camera, player, render);
    preview.setActive(true);
    expect(camera.layers.mask).toBe(2 ** 31);
    expect(player.layers.test(camera.layers)).toBe(true);
    expect(light.layers.test(camera.layers)).toBe(true);
    preview.setActive(true);
    preview.setActive(false);
    expect(camera.position).toEqual(originalPosition);
    expect(camera.layers.mask).toBe(1);
    expect(child.layers.mask).toBe(childMask);
    expect(player.layers.mask).toBe(1);
    expect(light.layers.mask).toBe(1);
    expect(render).toHaveBeenCalledTimes(3);
  });
  it("saves and reloads bounded settings without touching gameplay schemas", () => {
    let json: string | null = null;
    const store = new ClientSettingsStore({
      getItem: () => json,
      setItem: (_, value) => {
        json = value;
      },
    });
    const settings = {
      version: 1 as const,
      preset: "ultra" as const,
      muted: true,
      resolutionScale: 0.75,
    };
    expect(store.save(settings)).toBe(true);
    expect(store.load()).toEqual(settings);
    expect(
      resolveEngineConfig("", false, store.load()!.preset).initialPreset,
    ).toBe("ultra");
    expect(
      resolveEngineConfig("?preset=low", false, "ultra").initialPreset,
    ).toBe("low");
  });
  it("rejects malformed/unknown settings and tolerates denied storage", () => {
    for (const bad of [
      null,
      {},
      { version: 2, preset: "low", muted: false, resolutionScale: null },
      { version: 1, preset: "low", muted: false, resolutionScale: NaN },
    ])
      expect(validateClientSettings(bad)).toBeNull();
    const store = new ClientSettingsStore({
      getItem: () => {
        throw Error("blocked");
      },
      setItem: () => {
        throw Error("full");
      },
    });
    expect(store.load()).toBeNull();
    expect(
      store.save({
        version: 1,
        preset: "low",
        muted: true,
        resolutionScale: null,
      }),
    ).toBe(false);
  });
  it("does not move boot progress backwards or update it from streamed assets after boot", () => {
    const progress = new LoadingProgress();
    expect(progress.advance(0.35)).toBe(true);
    expect(progress.advance(0.1)).toBe(false);
    expect(progress.fraction).toBe(0.35);
    progress.finish();
    expect(progress.advance(0.8)).toBe(false);
    expect(progress.fraction).toBe(1);
  });
});
