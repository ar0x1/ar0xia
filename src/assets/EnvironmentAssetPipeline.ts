import * as THREE from "three/webgpu";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import {
  GLTFLoader,
  type GLTF,
} from "three/examples/jsm/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import type { EngineEventMap } from "../core/EngineEvents";
import type { EventBus } from "../core/EventBus";
import type { RuntimeErrorReporter } from "../core/RuntimeErrorReporter";
import type { AssetHandle, AssetManager } from "./AssetManager";

export interface GltfLoadOptions {
  readonly castShadow?: boolean;
  readonly receiveShadow?: boolean;
  readonly onProgress?: (
    fraction: number,
    loadedBytes: number,
    totalBytes: number,
  ) => void;
}

export interface TextureLoadOptions {
  readonly colorSpace?: THREE.ColorSpace;
  readonly wrapS?: THREE.Wrapping;
  readonly wrapT?: THREE.Wrapping;
  readonly anisotropy?: number;
  readonly repeatX?: number;
  readonly repeatY?: number;
}

export const ENVIRONMENT_ASSET_MANIFEST = {
  models: {
    ancientWaystoneArch: {
      id: "env:gltf:ancient-waystone-arch",
      url: "./assets/models/ancient-waystone-arch.glb",
    },
    heliosAetherSpire: {
      id: "env:gltf:helios-aether-spire",
      url: "./assets/models/helios-aether-spire.glb",
    },
    windchimeCottage: {
      id: "env:gltf:windchime-cottage",
      url: "./assets/models/windchime-cottage.glb",
    },
    sceneryKit: {
      id: "env:gltf:imported-scenery-kit",
      url: "./assets/models/scenery-kit.glb",
    },
    kawaii: {
      id: "char:gltf:kawaii",
      url: "./assets/models/kawaii.glb",
    },
    wayfarerPrototype: {
      id: "char:gltf:wayfarer-prototype",
      url: "./assets/models/ar0xia-wayfarer-prototype.glb",
    },
    darkNightSamurai: {
      id: "combat:gltf:dark-night-samurai",
      url: "./assets/models/dark-night-samurai.glb",
    },
    azureDragonKatana: {
      id: "combat:gltf:azure-dragon-katana",
      url: "./assets/models/azure-dragon-katana.glb",
    },
    aetherAstralBlade: {
      id: "combat:gltf:aether-astral-blade",
      url: "./assets/models/aether-astral-blade.glb",
    },
    hollowAetherConstruct: {
      id: "enemy:gltf:hollow-aether-construct",
      url: "./assets/models/hollow-aether-construct.glb",
    },
  },
  transcoders: {
    basisPath: "./assets/transcoders/basis/",
  },
} as const;

/**
 * M2 Environment Asset Workflow built atop M1's reference-counted AssetManager.
 *
 * Provides:
 * - GLB/GLTF loading with Meshopt + KTX2 compressed texture support
 * - Standard & KTX2 texture loading with color-space and anisotropy setup
 * - Progress events, structured error reporting, and ref-counted caching
 * - Deep GPU resource byte estimation and deterministic hierarchy disposal
 */
export class EnvironmentAssetPipeline {
  private readonly gltfLoader: GLTFLoader;
  private readonly textureLoader: THREE.TextureLoader;
  private ktx2Loader: KTX2Loader | null = null;
  private defaultAnisotropy = 4;
  private disposed = false;

  public constructor(
    private readonly assetManager: AssetManager,
    private readonly eventBus?: EventBus<EngineEventMap>,
    private readonly errorReporter?: RuntimeErrorReporter,
  ) {
    this.gltfLoader = new GLTFLoader();
    this.gltfLoader.setMeshoptDecoder(MeshoptDecoder);
    this.textureLoader = new THREE.TextureLoader();
  }

  /**
   * Attaches the initialized WebGPURenderer so KTX2 hardware block-compression
   * support (BC7 / ASTC / ETC2) and max anisotropy are configured accurately.
   */
  public attachRenderer(
    renderer: THREE.WebGPURenderer,
    anisotropy: number,
  ): void {
    this.defaultAnisotropy = Math.max(
      1,
      Math.min(anisotropy, renderer.getMaxAnisotropy()),
    );

    if (!this.ktx2Loader && typeof Worker !== "undefined") {
      try {
        const ktx2 = new KTX2Loader();
        ktx2.setTranscoderPath(
          ENVIRONMENT_ASSET_MANIFEST.transcoders.basisPath,
        );
        ktx2.setWorkerLimit(2);
        ktx2.detectSupport(renderer);
        this.ktx2Loader = ktx2;
        this.gltfLoader.setKTX2Loader(ktx2);
      } catch (err) {
        this.errorReporter?.report(
          "warning",
          "EnvironmentAssetPipeline.KTX2",
          err instanceof Error ? err.message : String(err),
        );
      }
    }
  }

  public setDefaultAnisotropy(anisotropy: number): void {
    this.defaultAnisotropy = Math.max(1, anisotropy);
  }

  /**
   * Loads (or retrieves from ref-counted cache) a .glb / .gltf asset.
   */
  public async loadGltf(
    id: string,
    url: string,
    options?: GltfLoadOptions,
  ): Promise<AssetHandle<GLTF>> {
    return this.assetManager.acquire<GLTF>({
      id,
      kind: "gltf",
      load: async (signal) => {
        const buffer = await this.fetchBinaryWithProgress(
          id,
          url,
          signal,
          options?.onProgress,
        );
        const basePath = extractBaseUrl(url);
        const gltf = await this.gltfLoader.parseAsync(buffer, basePath);

        const castShadow = options?.castShadow ?? true;
        const receiveShadow = options?.receiveShadow ?? true;
        gltf.scene.traverse((node) => {
          if (node instanceof THREE.Mesh) {
            node.castShadow = castShadow;
            node.receiveShadow = receiveShadow;
          }
        });

        return gltf;
      },
      estimateBytes: (gltf) => estimateObject3DBytes(gltf.scene),
      dispose: (gltf) => disposeObject3DHierarchy(gltf.scene),
    });
  }

  /**
   * Loads an image or .ktx2 compressed texture through the ref-counted AssetManager.
   */
  public async loadTexture(
    id: string,
    url: string,
    options?: TextureLoadOptions,
  ): Promise<AssetHandle<THREE.Texture>> {
    const isKtx2 = url.toLowerCase().endsWith(".ktx2");

    return this.assetManager.acquire<THREE.Texture>({
      id,
      kind: "texture",
      load: async (signal) => {
        if (signal.aborted) {
          throw new Error(`Texture load aborted for "${id}".`);
        }

        let texture: THREE.Texture;
        if (isKtx2) {
          if (!this.ktx2Loader) {
            throw new Error(`KTX2Loader is not initialized to load "${url}".`);
          }
          const buffer = await this.fetchBinaryWithProgress(id, url, signal);
          texture = await new Promise<THREE.CompressedTexture>(
            (resolve, reject) => {
              this.ktx2Loader!.parse(buffer, resolve, reject);
            },
          );
        } else {
          texture = await this.textureLoader.loadAsync(url);
        }

        this.configureTexture(texture, options);
        return texture;
      },
      estimateBytes: (tex) => estimateTextureBytes(tex),
      dispose: (tex) => tex.dispose(),
    });
  }

  /**
   * Creates and registers a procedural tileable DataTexture with mipmaps and anisotropy.
   */
  public registerProceduralTexture(
    id: string,
    width: number,
    height: number,
    pixels: Uint8Array,
    options?: TextureLoadOptions,
  ): AssetHandle<THREE.DataTexture> {
    const tex = new THREE.DataTexture(pixels, width, height, THREE.RGBAFormat);
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    this.configureTexture(tex, options);
    tex.needsUpdate = true;

    return this.assetManager.registerImmediate(id, "texture", tex, {
      bytes: Math.round(pixels.byteLength * 1.33),
      dispose: (t) => t.dispose(),
    });
  }

  /**
   * Clones an acquired GLTF scene hierarchy so multiple world placements share
   * underlying BufferGeometries and Textures without duplicating VRAM.
   */
  public instantiateGltfScene(
    handle: AssetHandle<GLTF>,
    materialReplacer?: (
      meshName: string,
      originalMaterial: THREE.Material,
    ) => THREE.Material | null,
  ): THREE.Group {
    const clone = handle.data.scene.clone(true);
    if (materialReplacer) {
      clone.traverse((child) => {
        if (child instanceof THREE.Mesh && !Array.isArray(child.material)) {
          const replacement = materialReplacer(child.name, child.material);
          if (replacement) {
            child.material = replacement;
          }
        }
      });
    }
    return clone;
  }

  /**
   * Clones a rigged/skinned GLTF hierarchy (rebinding SkinnedMesh skeletons cleanly
   * via SkeletonUtils) so character rigs share underlying GPU geometry buffers.
   */
  public instantiateSkinnedGltfScene(
    handle: AssetHandle<GLTF>,
    materialReplacer?: (
      meshName: string,
      originalMaterial: THREE.Material,
    ) => THREE.Material | null,
  ): THREE.Object3D {
    const clone = SkeletonUtils.clone(handle.data.scene);
    if (materialReplacer) {
      clone.traverse((child) => {
        if (child instanceof THREE.Mesh && !Array.isArray(child.material)) {
          const replacement = materialReplacer(child.name, child.material);
          if (replacement) {
            child.material = replacement;
          }
        }
      });
    }
    return clone;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.ktx2Loader) {
      this.ktx2Loader.dispose();
      this.ktx2Loader = null;
    }
  }

  private configureTexture(
    texture: THREE.Texture,
    options?: TextureLoadOptions,
  ): void {
    texture.colorSpace = options?.colorSpace ?? THREE.SRGBColorSpace;
    texture.wrapS = options?.wrapS ?? THREE.RepeatWrapping;
    texture.wrapT = options?.wrapT ?? THREE.RepeatWrapping;
    texture.anisotropy = options?.anisotropy ?? this.defaultAnisotropy;
    if (options?.repeatX !== undefined || options?.repeatY !== undefined) {
      texture.repeat.set(options?.repeatX ?? 1, options?.repeatY ?? 1);
    }
  }

  private async fetchBinaryWithProgress(
    assetId: string,
    url: string,
    signal: AbortSignal,
    onProgress?: (
      fraction: number,
      loadedBytes: number,
      totalBytes: number,
    ) => void,
  ): Promise<ArrayBuffer> {
    let response: Response;
    try {
      response = await fetch(url, { signal });
    } catch (err) {
      this.errorReporter?.report(
        "error",
        `EnvironmentAssetPipeline(${assetId})`,
        err,
      );
      throw err;
    }

    if (!response.ok) {
      const error = new Error(
        `Failed to load asset "${assetId}" from "${url}" (HTTP ${response.status}).`,
      );
      this.errorReporter?.report("error", "EnvironmentAssetPipeline", error);
      throw error;
    }

    const contentLengthHeader = response.headers.get("content-length");
    const totalBytes = contentLengthHeader
      ? Math.max(0, Number(contentLengthHeader))
      : 0;

    if (!response.body || typeof response.body.getReader !== "function") {
      const buffer = await response.arrayBuffer();
      this.emitProgress(
        assetId,
        url,
        buffer.byteLength,
        buffer.byteLength,
        onProgress,
      );
      return buffer;
    }

    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let loadedBytes = 0;

    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        loadedBytes += value.byteLength;
        this.emitProgress(
          assetId,
          url,
          loadedBytes,
          totalBytes || loadedBytes,
          onProgress,
        );
      }
    }

    const merged = new Uint8Array(loadedBytes);
    let offset = 0;
    for (let i = 0; i < chunks.length; i += 1) {
      const chunk = chunks[i]!;
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }

    this.emitProgress(assetId, url, loadedBytes, loadedBytes, onProgress);
    return merged.buffer;
  }

  private emitProgress(
    assetId: string,
    url: string,
    loadedBytes: number,
    totalBytes: number,
    callback?: (
      fraction: number,
      loadedBytes: number,
      totalBytes: number,
    ) => void,
  ): void {
    const fraction = totalBytes > 0 ? Math.min(1, loadedBytes / totalBytes) : 1;
    callback?.(fraction, loadedBytes, totalBytes);
    this.eventBus?.emit("assets:progress", {
      assetId,
      url,
      loadedBytes,
      totalBytes,
      fraction,
    });
  }
}

function extractBaseUrl(url: string): string {
  const slashIdx = url.lastIndexOf("/");
  return slashIdx >= 0 ? url.slice(0, slashIdx + 1) : "./";
}

export function estimateTextureBytes(texture: THREE.Texture): number {
  const img = texture.image as {
    width?: number;
    height?: number;
    data?: { byteLength?: number };
  } | null;
  if (!img) return 4096;
  if (img.data?.byteLength) {
    return Math.round(img.data.byteLength * 1.33);
  }
  const w = img.width ?? 256;
  const h = img.height ?? 256;
  return Math.round(w * h * 4 * 1.33);
}

export function estimateObject3DBytes(root: THREE.Object3D): number {
  const seenGeos = new Set<THREE.BufferGeometry>();
  const seenTexs = new Set<THREE.Texture>();
  let bytes = 0;

  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      const geo = obj.geometry;
      if (geo && !seenGeos.has(geo)) {
        seenGeos.add(geo);
        for (const attr of Object.values(geo.attributes)) {
          if (attr instanceof THREE.BufferAttribute) {
            bytes += attr.array.byteLength;
          }
        }
        if (geo.index) {
          bytes += geo.index.array.byteLength;
        }
      }

      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!mat) continue;
        bytes += 1024;
        for (const val of Object.values(mat)) {
          if (val instanceof THREE.Texture && !seenTexs.has(val)) {
            seenTexs.add(val);
            bytes += estimateTextureBytes(val);
          }
        }
      }
    }
  });

  return Math.max(1024, bytes);
}

/** Release only clone-owned skeleton/bone textures. Geometry/material/textures stay with source asset handles. */
export function disposeSkeletonInstances(root: THREE.Object3D): void {
  const skeletons = new Set<THREE.Skeleton>();
  root.traverse((obj) => {
    const mesh = obj as THREE.SkinnedMesh;
    if (mesh.isSkinnedMesh && !skeletons.has(mesh.skeleton)) {
      skeletons.add(mesh.skeleton);
      mesh.skeleton.dispose();
    }
  });
}

/** Three r187 keeps RenderObjects until Object3D.dispose, even after removeFromParent.
 * Dispose only instance state here; shared geometry/material belong to the source handle.
 */
export function disposeInstanceHierarchy(root: THREE.Object3D): void {
  root.traverse((object) => object.dispose());
  disposeSkeletonInstances(root);
}

export function disposeObject3DHierarchy(root: THREE.Object3D): void {
  disposeInstanceHierarchy(root);
  const disposedGeos = new Set<THREE.BufferGeometry>();
  const disposedMats = new Set<THREE.Material>();
  const disposedTexs = new Set<THREE.Texture>();

  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      if (obj.geometry && !disposedGeos.has(obj.geometry)) {
        disposedGeos.add(obj.geometry);
        obj.geometry.dispose();
      }
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!mat || disposedMats.has(mat)) continue;
        disposedMats.add(mat);
        for (const val of Object.values(mat)) {
          if (val instanceof THREE.Texture && !disposedTexs.has(val)) {
            disposedTexs.add(val);
            val.dispose();
          }
        }
        mat.dispose();
      }
    }
  });
}
