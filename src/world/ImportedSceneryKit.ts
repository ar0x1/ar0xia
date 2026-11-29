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
  private readonly mounts = new Map<T.Group, T.InstancedMesh[]>();
  private focusX = Infinity;
  private focusZ = Infinity;
  private dirty = true;
  private quality = "high";
  private readonly dummy = new T.Object3D();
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
    const batches: T.InstancedMesh[] = [];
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
      batches.push(mesh);
      if (points[0]!.kind === "tree" || points[0]!.kind === "rock") {
        const reduced = this.models.get(id + "_LOD");
        if (!reduced) throw Error("Missing scenery LOD: " + id);
        const far = new T.InstancedMesh(
          reduced.geometry,
          reduced.material,
          points.length,
        );
        far.name = mesh.name + "_LOD";
        far.userData = { ...mesh.userData, farLod: true };
        far.count = 0;
        far.receiveShadow = true;
        root.add(far);
        batches.push(far);
      }
    }
    this.mounts.set(root, batches);
    this.dirty = true;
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
  /** Preserve the deterministic source placements; only compact the submitted
   * instance buffer. Collision ownership is independent of visibility/quality. */
  public applyQuality(root: T.Object3D, quality: string): void {
    this.quality = quality;
    const ratio =
      quality === "low"
        ? 0.45
        : quality === "medium"
          ? 0.7
          : quality === "high"
            ? 0.88
            : 1;
    root.traverse((n) => {
      if (
        !(n instanceof T.InstancedMesh) ||
        !n.name.startsWith("ImportedScenery_")
      )
        return;
      n.userData.qualityCount = Math.ceil(
        n.userData.fullCount *
          (["tree", "rock"].includes(n.userData.kind) ? 1 : ratio),
      );
      // Unit fixtures/init without a camera retain the complete nearby population.
      if (!Number.isFinite(this.focusX))
        n.count = n.userData.farLod ? 0 : n.userData.qualityCount;
    });
    this.dirty = true;
  }

  /** Shared by basin + streamed cells, also called while simulation is paused.
   * Rebuild only after 4m camera movement, a preset change or a mount/unmount. */
  public updateFocus(x: number, z: number): void {
    if (!this.dirty && Math.hypot(x - this.focusX, z - this.focusZ) < 4) return;
    this.focusX = x;
    this.focusZ = z;
    this.dirty = false;
    const low = this.quality === "low",
      medium = this.quality === "medium";
    const near = low ? 38 : medium ? 55 : 75,
      treeFar = low ? 230 : medium ? 300 : 400;
    for (const batches of this.mounts.values())
      for (const mesh of batches) {
        const points = mesh.userData.placements as SceneryPlacement[],
          kind = mesh.userData.kind;
        const distance =
          kind === "tree"
            ? treeFar
            : kind === "rock"
              ? low
                ? 95
                : 160
              : kind === "bush"
                ? low
                  ? 48
                  : 85
                : low
                  ? 34
                  : medium
                    ? 48
                    : 70;
        let count = 0;
        for (let i = 0; i < mesh.userData.qualityCount; i++) {
          const p = points[i]!,
            d2 = (p.x - x) ** 2 + (p.z - z) ** 2;
          if (d2 > distance * distance) continue;
          if (kind === "tree" || kind === "rock") {
            const limit = kind === "rock" ? 25 : near;
            if (mesh.userData.farLod ? d2 < limit * limit : d2 >= limit * limit)
              continue;
          }
          this.dummy.position.set(p.x, p.y, p.z);
          this.dummy.rotation.set(0, p.yaw, 0);
          this.dummy.scale.setScalar(p.scale);
          this.dummy.updateMatrix();
          mesh.setMatrixAt(count++, this.dummy.matrix);
        }
        mesh.count = count;
        // RenderObject bounds must describe the compacted buffer, not the old one.
        if (count) {
          mesh.instanceMatrix.needsUpdate = true;
          mesh.computeBoundingSphere();
        }
      }
  }

  /** The caller still owns instance disposal and physics collider removal. */
  public releaseMount(rootOrParent: T.Object3D): void {
    for (const root of this.mounts.keys())
      if (root === rootOrParent || root.parent === rootOrParent)
        this.mounts.delete(root);
    this.dirty = true;
  }
  public dispose(): void {
    this.disposed = true;
    this.models.clear();
    this.mounts.clear();
    this.handle?.release();
    this.handle = null;
  }
}
