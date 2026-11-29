import * as T from "three/webgpu";
import type RAPIER from "@dimforge/rapier3d-simd-compat";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { AssetHandle } from "../assets/AssetManager";
import {
  ENVIRONMENT_ASSET_MANIFEST,
  type EnvironmentAssetPipeline,
} from "../assets/EnvironmentAssetPipeline";
import type { PhysicsWorld } from "../physics/PhysicsWorld";
import type { TerrainHeightfield } from "../rendering/environment/TerrainHeightfield";
import { planScenery, type SceneryPlacement } from "./SceneryPlacement";

export class ImportedSceneryKit {
  private handle: AssetHandle<GLTF> | null = null;
  private models = new Map<string, T.Mesh>();
  private disposed = false;
  public async init(pipeline: EnvironmentAssetPipeline): Promise<void> {
    const m = ENVIRONMENT_ASSET_MANIFEST.models.sceneryKit;
    const handle = await pipeline.loadGltf(m.id, m.url);
    if (this.disposed) {
      handle.release();
      return;
    }
    this.handle = handle;
    handle.data.scene.traverse((n) => {
      if (n instanceof T.Mesh) this.models.set(n.name, n);
    });
    if (!this.models.has("broadleafA") || !this.models.has("purpleFlower")) {
      this.handle.release();
      this.handle = null;
      this.models.clear();
      throw Error("Imported scenery kit is incomplete");
    }
  }
  public mount(
    parent: T.Object3D,
    terrain: TerrainHeightfield,
    bounds: readonly [number, number, number, number],
    physics: PhysicsWorld | null,
    colliders: RAPIER.Collider[],
    quality: string,
  ): T.Group {
    const root = new T.Group();
    root.name = "ImportedBiomeScenery";
    root.userData.bounds = [...bounds];
    const placements = planScenery(terrain, bounds),
      byVariant = new Map<string, SceneryPlacement[]>();
    for (const p of placements) {
      const group = byVariant.get(p.variant) ?? [];
      group.push(p);
      byVariant.set(p.variant, group);
    }
    const dummy = new T.Object3D();
    for (const [id, points] of byVariant) {
      const source = this.models.get(id);
      if (!source) throw Error("Missing scenery variant: " + id);
      const mesh = new T.InstancedMesh(
        source.geometry,
        source.material,
        points.length,
      );
      mesh.name = "ImportedScenery_" + id;
      mesh.castShadow =
        points[0]!.kind === "tree" || points[0]!.kind === "rock";
      mesh.receiveShadow = true;
      mesh.userData.fullCount = points.length;
      mesh.userData.kind = points[0]!.kind;
      mesh.userData.placements = points;
      points.forEach((p, i) => {
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.yaw, 0);
        dummy.scale.setScalar(p.scale);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        if (physics && p.kind === "tree")
          colliders.push(
            physics.addStaticCylinder(
              p.x,
              p.y + 1.6 * p.scale,
              p.z,
              1.65 * p.scale,
              0.23 * p.scale,
              false,
            ),
          );
        if (physics && p.kind === "rock" && id === "rockB")
          colliders.push(
            physics.addStaticBall(
              p.x,
              p.y + 0.5 * p.scale,
              p.z,
              0.48 * p.scale,
              false,
            ),
          );
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      root.add(mesh);
    }
    this.applyQuality(root, quality);
    parent.add(root);
    return root;
  }
  public mountFord(
    parent: T.Object3D,
    terrain: TerrainHeightfield,
    physics: PhysicsWorld | null,
    colliders: RAPIER.Collider[],
  ): void {
    const source = this.models.get("rockA")!;
    const stones = new T.InstancedMesh(source.geometry, source.material, 7);
    stones.name = "ImportedFordStones";
    source.geometry.computeBoundingBox();
    const size = source.geometry.boundingBox!.getSize(new T.Vector3());
    const dummy = new T.Object3D();
    for (let i = -3; i <= 3; i++) {
      const x = terrain.RiverCenterX(4.5) + i * 1.95,
        z = 4.5 + Math.sin(i * 1.3) * 0.65,
        y = -0.24;
      dummy.position.set(x, y - 0.34, z);
      dummy.rotation.y = i * 0.7;
      dummy.scale.set(1.84 / size.x, 0.68 / size.y, 1.84 / size.z);
      dummy.updateMatrix();
      stones.setMatrixAt(i + 3, dummy.matrix);
      if (physics)
        colliders.push(physics.addStaticCylinder(x, y, z, 0.34, 0.92, false));
    }
    stones.receiveShadow = true;
    stones.computeBoundingSphere();
    parent.add(stones);
  }
  public applyQuality(root: T.Object3D, quality: string): void {
    const ratio =
      quality === "low"
        ? 0.45
        : quality === "medium"
          ? 0.7
          : quality === "high"
            ? 0.88
            : 1;
    root.traverse((n) => {
      if (n instanceof T.InstancedMesh && n.name.startsWith("ImportedScenery_"))
        n.count = Math.ceil(
          n.userData.fullCount *
            (["tree", "rock"].includes(n.userData.kind) ? 1 : ratio),
        );
    });
  }
  public dispose(): void {
    this.disposed = true;
    this.models.clear();
    this.handle?.release();
    this.handle = null;
  }
}
