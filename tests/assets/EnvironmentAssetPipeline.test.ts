import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { AssetManager } from '../../src/assets/AssetManager';
import {
  ENVIRONMENT_ASSET_MANIFEST,
  EnvironmentAssetPipeline,
} from '../../src/assets/EnvironmentAssetPipeline';
import type { EngineEventMap } from '../../src/core/EngineEvents';
import { EventBus } from '../../src/core/EventBus';
import { RuntimeErrorReporter } from '../../src/core/RuntimeErrorReporter';

interface NodeFsSubset {
  readFileSync(path: string): Uint8Array;
}

async function readWorkspaceBinary(relativePath: string): Promise<ArrayBuffer> {
  const fsSpecifier = 'node:fs';
  const fsMod = (await import(/* @vite-ignore */ fsSpecifier)) as unknown as NodeFsSubset;
  const bytes = fsMod.readFileSync(relativePath);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

describe('EnvironmentAssetPipeline (.glb loading, caching, instancing, disposal)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads real ancient-waystone-arch.glb binary, emits progress, deduplicates cache, clones instances, and disposes', async () => {
    const arrayBuffer = await readWorkspaceBinary(
      'public/assets/models/ancient-waystone-arch.glb',
    );

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        return new Response(arrayBuffer, {
          status: 200,
          headers: {
            'Content-Type': 'model/gltf-binary',
            'Content-Length': String(arrayBuffer.byteLength),
          },
        });
      }),
    );

    const bus = new EventBus<EngineEventMap>();
    const errors = new RuntimeErrorReporter(bus);
    const assets = new AssetManager(bus);
    const pipeline = new EnvironmentAssetPipeline(assets, bus, errors);

    const progressEvents: number[] = [];
    bus.on('assets:progress', (ev) => {
      progressEvents.push(ev.fraction);
    });

    const manifestEntry = ENVIRONMENT_ASSET_MANIFEST.models.ancientWaystoneArch;
    const [handleA, handleB] = await Promise.all([
      pipeline.loadGltf(manifestEntry.id, manifestEntry.url),
      pipeline.loadGltf(manifestEntry.id, manifestEntry.url),
    ]);

    expect(progressEvents.length).toBeGreaterThan(0);
    expect(progressEvents[progressEvents.length - 1]).toBe(1);
    expect(assets.getDiagnostics().residentCount).toBe(1);
    expect(assets.getDiagnostics().accountedBytes).toBeGreaterThan(10000);

    const overrideMat = new THREE.MeshStandardNodeMaterial({ color: 0xffffff });
    const instanceGroup = pipeline.instantiateGltfScene(handleA, () => overrideMat);

    const meshNames: string[] = [];
    instanceGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        meshNames.push(obj.name);
        expect(obj.castShadow).toBe(true);
        expect(obj.receiveShadow).toBe(true);
      }
    });

    expect(meshNames).toContain('SanctuaryStonework');
    expect(meshNames.some((n) => n.includes('Rune') || n.includes('Crystal') || n.includes('Resonance'))).toBe(true);

    handleA.release();
    expect(assets.getDiagnostics().residentCount).toBe(1);
    handleB.release();
    expect(assets.getDiagnostics().residentCount).toBe(0);
    expect(assets.getDiagnostics().accountedBytes).toBe(0);

    overrideMat.dispose();
    pipeline.dispose();
  });

  it('reports structured errors when a GLB HTTP fetch fails', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('Not Found', { status: 404, statusText: 'Not Found' })),
    );

    const bus = new EventBus<EngineEventMap>();
    const errors = new RuntimeErrorReporter(bus);
    const assets = new AssetManager(bus);
    const pipeline = new EnvironmentAssetPipeline(assets, bus, errors);

    await expect(
      pipeline.loadGltf('m2:missing-model', '/assets/models/missing.glb'),
    ).rejects.toThrow(/404/);

    expect(errors.getRecords().length).toBe(1);
    expect(errors.getRecords()[0]?.source).toBe('EnvironmentAssetPipeline');

    pipeline.dispose();
    consoleSpy.mockRestore();
  });
});
