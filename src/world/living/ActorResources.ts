import { disposeInstanceHierarchy } from "../../assets/EnvironmentAssetPipeline";
import * as THREE from "three/webgpu";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { AssetHandle, AssetManager } from "../../assets/AssetManager";
import type { EnvironmentAssetPipeline } from "../../assets/EnvironmentAssetPipeline";
import type { ActorKind } from "./LivingTypes";
export const LIVING_MODEL_MANIFEST: Record<
  ActorKind,
  { id: string; url: string }
> = {
  npc: {
    id: "m6:gltf:civilian",
    url: "./assets/models/windchime-civilian.glb",
  },
  deer: { id: "m6:gltf:moonhart", url: "./assets/models/aurelia-moonhart.glb" },
  bird: { id: "m6:gltf:skyfinch", url: "./assets/models/crested-skyfinch.glb" },
};
export interface ActorVisual {
  root: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  clips: THREE.AnimationClip[];
  clip: string;
  handle: AssetHandle<GLTF>;
  opacity: number;
  accessory?: AssetHandle<THREE.BufferGeometry>;
}
export class ActorResources {
  private disposed = false;
  private readonly material: AssetHandle<THREE.MeshStandardNodeMaterial>;
  public pending = 0;
  public failures = 0;
  public constructor(
    private readonly assets: AssetManager,
    private readonly pipeline: EnvironmentAssetPipeline,
    private readonly scene: THREE.Scene,
  ) {
    this.material = assets.registerImmediate(
      "m6:mat:living",
      "material",
      new THREE.MeshStandardNodeMaterial({
        vertexColors: true,
        roughness: 0.85,
      }),
      { bytes: 512, dispose: (m) => m.dispose() },
    );
  }
  public async load(
    kind: ActorKind,
    name: string,
  ): Promise<ActorVisual | null> {
    if (this.disposed || this.pending >= 2) return null;
    this.pending++;
    try {
      const model = LIVING_MODEL_MANIFEST[kind];
      const handle = await this.pipeline.loadGltf(model.id, model.url);
      if (this.disposed) {
        handle.release();
        return null;
      }
      const root = this.pipeline.instantiateSkinnedGltfScene(
        handle,
        () => this.material.data,
      );
      root.name = `Living_${name}`;
      let accessory: AssetHandle<THREE.BufferGeometry> | undefined;
      if (
        kind === "npc" &&
        (name.startsWith("Vesna") || name.startsWith("Ilyan"))
      ) {
        const g = new THREE.BoxGeometry(
          name.startsWith("Vesna") ? 0.58 : 0.38,
          0.08,
          0.38,
        );
        const count = g.attributes.position!.count,
          colors = new Float32Array(count * 3),
          c = new THREE.Color(name.startsWith("Vesna") ? 0xb9a9cf : 0xd6b877);
        for (let i = 0; i < count; i++) c.toArray(colors, i * 3);
        g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
        accessory = this.assets.registerImmediate(
          `m9:accessory:${name}`,
          "geometry",
          g,
          { bytes: 2048, dispose: (v) => v.dispose() },
        );
        const hat = new THREE.Mesh(g, this.material.data);
        hat.position.y = 1.66;
        const bone = root.getObjectByName("Head") ?? root;
        bone.add(hat);
        if (bone !== root) hat.position.y = 0.16;
      }
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.castShadow = true;
          m.frustumCulled = false;
        }
      });
      root.scale.setScalar(0.001);
      this.scene.add(root);
      return {
        root,
        mixer: new THREE.AnimationMixer(root),
        clips: handle.data.animations,
        clip: "",
        handle,
        opacity: 0,
        accessory,
      };
    } catch (err) {
      this.failures++;
      console.warn("[AR0XIA:M6] Living model unavailable", kind, err);
      return null;
    } finally {
      this.pending--;
    }
  }
  public animate(v: ActorVisual, name: string, dt: number): void {
    if (v.clip !== name) {
      const clip =
        v.clips.find((c) => c.name === name) ??
        v.clips.find((c) => c.name === "Idle");
      if (clip) {
        const next = v.mixer.clipAction(clip);
        next.reset().fadeIn(0.3).play();
        for (const c of v.clips)
          if (c !== clip) v.mixer.existingAction(c)?.fadeOut(0.3);
        v.clip = name;
      }
    }
    v.mixer.update(dt);
  }
  public release(v: ActorVisual): void {
    v.mixer.stopAllAction();
    v.mixer.uncacheRoot(v.root);
    disposeInstanceHierarchy(v.root);
    v.root.removeFromParent();
    v.handle.release();
    v.accessory?.release();
  }
  public dispose(): void {
    this.disposed = true;
    this.material.release();
    void this.assets;
  }
}
