import { buildRegionalTerrainGeometry } from "./RegionalTerrainGeometry";
import type { EnemySpawnPlacement } from "../ai/enemy/EnemyTypes";
import * as THREE from "three/webgpu";
import {
  positionLocal,
  positionWorld,
  time,
  sin,
  vec3,
  max,
  uniform,
} from "three/tsl";
import type RAPIER from "@dimforge/rapier3d-simd-compat";
import type { ISystem, SystemTickContext } from "../core/ecs/System";
import type { World } from "../core/ecs/World";
import type { AssetHandle, AssetManager } from "../assets/AssetManager";
import { disposeInstanceHierarchy } from "../assets/EnvironmentAssetPipeline";
import type { PhysicsWorld } from "../physics/PhysicsWorld";
import type { TerrainHeightfield } from "../rendering/environment/TerrainHeightfield";
import type { EnemySystem } from "../ai/enemy/EnemySystem";
import type { WorldStreaming } from "./living/WorldStreaming";
import {
  EXPANSION_REGIONS,
  regionAt,
  type RegionDefinition,
} from "./WorldRegions";
import { EXPANSION_LANDMARKS, SETTLEMENTS } from "./ExpansionContent";
interface Tile {
  key: string;
  x: number;
  z: number;
  region: RegionDefinition;
  root: THREE.Group;
  colliders: RAPIER.Collider[];
  terrain: AssetHandle<THREE.BufferGeometry>;
}
interface Encounter {
  system: EnemySystem;
  ready: boolean;
  wanted: boolean;
}
export interface RegionalWorldOptions {
  scene: THREE.Scene;
  assets: AssetManager;
  physics: PhysicsWorld;
  terrain: TerrainHeightfield;
  streaming: WorldStreaming;
  position: () => { x: number; z: number };
  makeEnemies: (regionId: string) => EnemySystem;
  enemyPlacements: (regionId: string) => readonly EnemySpawnPlacement[];
  wind?: () => number;
  quality?: () => string;
  isDiscovered: (id: string) => boolean;
  discoverRegion: (id: string) => void;
  transition?: (from: string | null, to: string) => void;
}
/** Hybrid world extension: deterministic 64m cells, bounded mounting, hysteretic release.
 * The approved basin shell stays resident; extension visuals/physics are truly streamed.
 */
export class RegionalWorldSystem implements ISystem {
  public readonly id = "regional-world-streaming";
  public readonly phase = "preUpdate" as const;
  public readonly priority = 2;
  public readonly fixedSystem: ISystem;
  public readonly renderSystem: ISystem;
  private tiles = new Map<string, Tile>();
  private encounters = new Map<string, Encounter>();
  private loading = new Set<string>();
  private kitHandles: AssetHandle<unknown>[] = [];
  private geo = new Map<string, THREE.BufferGeometry>();
  private materials = new Map<string, THREE.MeshStandardNodeMaterial>();
  private readonly wind = uniform(0.25);
  private disposed = false;
  private currentRegion = "";
  private lastQuality = "";
  private lastX = Infinity;
  private lastZ = Infinity;
  public maxBudgetedMountMs = 0;
  public maxRestoreMountMs = 0;
  public mounted = 0;
  public released = 0;
  public lastMountMs = 0;
  public maxMountMs = 0;
  public errors: string[] = [];
  public constructor(private o: RegionalWorldOptions) {
    this.fixedSystem = {
      id: "regional-enemies-fixed",
      phase: "fixedUpdate",
      priority: 14,
      execute: (w, c) => {
        for (const e of this.encounters.values())
          if (e.ready) e.system.execute(w, c);
      },
    };
    this.renderSystem = {
      id: "regional-enemies-render",
      phase: "postUpdate",
      priority: 19,
      execute: (w, c) => {
        for (const e of this.encounters.values())
          if (e.ready) e.system.renderSyncSystem.execute(w, c);
      },
    };
  }
  public execute(_w: World, _c: SystemTickContext): void {
    if (this.disposed) return;
    const p = this.o.position();
    this.update(p.x, p.z, 2);
  }
  /** Boot/restore/debug teleports mount the safety ring before physics resumes. Normal traversal is budgeted. */
  public ensureAt(x: number, z: number): void {
    if (!this.disposed) this.update(x, z, Infinity);
  }
  private key(x: number, z: number): string {
    return `${Math.round(x / 64)}:${Math.round(z / 64)}`;
  }
  private update(x: number, z: number, budget: number): void {
    this.wind.value =
      0.12 +
      Math.min(1, (this.o.wind?.() ?? 0.2) + (regionAt(x, z)?.wind ?? 0)) *
        0.22;
    const quality = this.o.quality?.() ?? "high";
    if (this.lastQuality !== quality) {
      this.lastQuality = quality;
      for (const tile of this.tiles.values())
        tile.root.traverse((n) => {
          const inst = n as THREE.InstancedMesh;
          if (
            inst.isInstancedMesh &&
            typeof inst.userData.fullCount === "number"
          )
            inst.count = Math.ceil(
              inst.userData.fullCount *
                (quality === "low" ? 0.5 : quality === "medium" ? 0.75 : 1),
            );
        });
    }
    const current = regionAt(x, z);
    if (current && current.id !== this.currentRegion) {
      this.o.transition?.(this.currentRegion || null, current.id);
      this.currentRegion = current.id;
      this.o.discoverRegion(current.id);
    }
    const wanted: { r: RegionDefinition; x: number; z: number; d: number }[] =
      [];
    for (const r of EXPANSION_REGIONS)
      for (let tz = r.bounds[1] + 32; tz < r.bounds[3]; tz += 64)
        for (let tx = r.bounds[0] + 32; tx < r.bounds[2]; tx += 64) {
          const d = Math.hypot(tx - x, tz - z);
          if (d < 210 && !this.tiles.has(this.key(tx, tz)))
            wanted.push({ r, x: tx, z: tz, d });
        }
    wanted.sort((a, b) => a.d - b.d);
    const start = performance.now();
    let count = 0;
    for (const t of wanted) {
      if (
        count >= budget ||
        (budget !== Infinity && count > 0 && performance.now() - start > 3)
      )
        break;
      this.mount(t.r, t.x, t.z);
      count++;
    }
    this.lastMountMs = performance.now() - start;
    this.maxMountMs = Math.max(this.maxMountMs, this.lastMountMs);
    if (budget === Infinity)
      this.maxRestoreMountMs = Math.max(
        this.maxRestoreMountMs,
        this.lastMountMs,
      );
    else
      this.maxBudgetedMountMs = Math.max(
        this.maxBudgetedMountMs,
        this.lastMountMs,
      );
    for (const [key, t] of this.tiles)
      if (Math.hypot(t.x - x, t.z - z) > 280) {
        this.unmount(t);
        this.tiles.delete(key);
      }
    if (!this.tiles.size) this.releaseKit();
    // Encounters activate spatially, not merely because another part of a region is visible.
    const centers = [
      { id: EXPANSION_REGIONS[0]!.id, x: -20, z: -606 },
      { id: EXPANSION_REGIONS[1]!.id, x: 570, z: 0 },
    ];
    for (const c of centers) {
      const d = Math.hypot(x - c.x, z - c.z);
      const e = this.encounters.get(c.id);
      if (e) {
        e.wanted = d < 290;
        if (!e.wanted) {
          e.system.dispose();
          this.encounters.delete(c.id);
        }
      } else if (d < 235 && !this.loading.has(c.id)) {
        this.loading.add(c.id);
        const system = this.o.makeEnemies(c.id);
        system.setActivationPredicate((ex, ez) =>
          this.tiles.has(this.key(ex, ez)),
        );
        const record: Encounter = { system, ready: false, wanted: true };
        this.encounters.set(c.id, record);
        void system
          .initSpawns(this.o.enemyPlacements(c.id))
          .then(() => {
            this.loading.delete(c.id);
            if (this.disposed || this.encounters.get(c.id) !== record) {
              system.dispose();
              return;
            }
            record.ready = true;
          })
          .catch((error) => {
            this.loading.delete(c.id);
            system.dispose();
            if (this.encounters.get(c.id) === record)
              this.encounters.delete(c.id);
            if (!this.disposed) {
              this.errors.push(String(error));
              console.error("Regional encounter load failed", error);
            }
          });
      }
    }
    this.lastX = x;
    this.lastZ = z;
  }
  private initKit(): void {
    if (this.geo.size) return;
    const geometries: Record<string, THREE.BufferGeometry> = {
      box: new THREE.BoxGeometry(1, 1, 1),
      trunk: new THREE.CylinderGeometry(0.23, 0.42, 1, 5),
      cedar: new THREE.ConeGeometry(1, 1, 7),
      blade: new THREE.ConeGeometry(1, 1, 3),
      rock: new THREE.IcosahedronGeometry(1, 0),
      ring: new THREE.TorusGeometry(1, 0.065, 6, 48),
    };
    for (const [k, g] of Object.entries(geometries)) {
      this.geo.set(k, g);
      this.kitHandles.push(
        this.o.assets.registerImmediate(`m9:kit:${k}`, "geometry", g, {
          bytes:
            Object.values(g.attributes).reduce(
              (s, a) => s + a.array.byteLength,
              0,
            ) + (g.index?.array.byteLength ?? 0),
          dispose: (v) => v.dispose(),
        }),
      );
    }
    const palette: Record<string, number> = {
      stone: 0x99a7a0,
      slate: 0x435e68,
      wood: 0x686458,
      leaf: 0x4c8378,
      grass: 0x739b78,
      flower: 0xc6b5d8,
      alloy: 0xadb9bf,
      dark: 0x314f63,
      light: 0x8ccfc6,
      water: 0x65b9bb,
      sand: 0xd0c6a8,
    };
    for (const [k, color] of Object.entries(palette)) {
      const m = new THREE.MeshStandardNodeMaterial({
        color,
        roughness: k === "alloy" ? 0.5 : 0.88,
        metalness: k === "alloy" ? 0.3 : 0,
      });
      if (k === "leaf" || k === "grass")
        m.positionNode = positionLocal.add(
          vec3(
            sin(time.mul(1.7).add(positionWorld.x.mul(0.13)))
              .mul(this.wind)
              .mul(max(positionLocal.y, 0)),
            0,
            0,
          ),
        );
      if (k === "light") {
        m.emissive.setHex(0x2a706a);
        m.emissiveIntensity = 0.35;
      }
      this.materials.set(k, m);
      this.kitHandles.push(
        this.o.assets.registerImmediate(`m9:mat:${k}`, "material", m, {
          bytes: 2048,
          dispose: (v) => v.dispose(),
        }),
      );
    }
    for (const r of EXPANSION_REGIONS) {
      const m = new THREE.MeshStandardNodeMaterial({
        vertexColors: true,
        roughness: 0.95,
      });
      this.materials.set(r.id, m);
      this.kitHandles.push(
        this.o.assets.registerImmediate(`m9:mat:${r.id}`, "material", m, {
          bytes: 2048,
          dispose: (v) => v.dispose(),
        }),
      );
    }
  }
  private mount(r: RegionDefinition, x: number, z: number): void {
    this.initKit();
    const root = new THREE.Group();
    root.name = `M9_${r.id}_${x}_${z}`;
    const g = buildRegionalTerrainGeometry(this.o.terrain, r, x, z);
    const mesh = new THREE.Mesh(g, this.materials.get(r.id));
    mesh.receiveShadow = true;
    root.add(mesh);
    const key = this.key(x, z),
      terrain = this.o.assets.registerImmediate(
        `m9:terrain:${key}`,
        "geometry",
        g,
        {
          bytes:
            Object.values(g.attributes).reduce(
              (s, a) => s + a.array.byteLength,
              0,
            ) + (g.index?.array.byteLength ?? 0),
          dispose: (v) => v.dispose(),
        },
      );
    const tile: Tile = {
      key,
      x,
      z,
      region: r,
      root,
      terrain,
      colliders: [
        this.o.physics.addTerrainCollider(
          (wx, wz) => this.o.terrain.sampleHeight(wx, wz),
          64,
          16,
          x,
          z,
        ),
      ],
    };
    this.decorate(tile);
    this.o.scene.add(root);
    this.tiles.set(key, tile);
    const record = this.o.streaming.chunks.get(key);
    if (record) {
      record.visual = "streamed";
      record.physics = true;
    }
    this.mounted++;
  }
  private shape(
    t: Tile,
    kind: string,
    mat: string,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    solid = false,
  ): THREE.Mesh {
    const m = new THREE.Mesh(this.geo.get(kind)!, this.materials.get(mat)!);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.castShadow = true;
    m.receiveShadow = true;
    t.root.add(m);
    if (solid && kind === "box") {
      const collider = this.o.physics.addStaticBox(
        x,
        y,
        z,
        sx / 2,
        sy / 2,
        sz / 2,
      );
      t.colliders.push(collider);
      m.userData.collider = collider;
    }
    return m;
  }
  private owns(t: Tile, x: number, z: number): boolean {
    return x >= t.x - 32 && x < t.x + 32 && z >= t.z - 32 && z < t.z + 32;
  }
  private decorate(t: Tile): void {
    const north = t.region.id === EXPANSION_REGIONS[0]!.id;
    const height = (x: number, z: number) => this.o.terrain.sampleHeight(x, z);
    const shape = this.shape.bind(this, t);
    // Art-directed low-poly trees/flowers share one draw per part per chunk; clear public routes.
    const trees: { x: number; z: number; y: number; s: number }[] = [];
    let seed = (t.x * 571 + t.z * 997) >>> 0;
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < (north ? 25 : 12); i++) {
      const x = t.x - 30 + random() * 60,
        z = t.z - 30 + random() * 60;
      if (
        this.o.terrain.samplePathInfo(x, z).distanceM < 6 ||
        SETTLEMENTS.some((s) => Math.hypot(x - s.x, z - s.z) < 31) ||
        EXPANSION_LANDMARKS.some((l) => Math.hypot(x - l.x, z - l.z) < 12) ||
        Math.hypot(x + 20, z + 710) < 38
      )
        continue;
      trees.push({ x, z, y: height(x, z), s: 0.8 + random() * 0.7 });
    }
    for (const part of north
      ? ["trunk", "cedar", "cedar-upper", "flower"]
      : ["trunk", "cedar", "flower"]) {
      const instances = new THREE.InstancedMesh(
        this.geo.get(
          part === "flower" ? "rock" : part === "cedar-upper" ? "cedar" : part,
        )!,
        this.materials.get(
          part === "trunk" ? "wood" : part === "flower" ? "flower" : "leaf",
        )!,
        trees.length,
      );
      const o = new THREE.Object3D();
      trees.forEach((p, i) => {
        o.position.set(
          p.x,
          p.y +
            (part === "trunk"
              ? 3
              : part === "flower"
                ? 0.35
                : north
                  ? part === "cedar-upper"
                    ? 10
                    : 7
                  : 5) *
              p.s,
          p.z,
        );
        o.scale.set(
          part === "trunk"
            ? p.s
            : part === "flower"
              ? 0.45
              : north
                ? (part === "cedar-upper" ? 2.4 : 3.4) * p.s
                : 4 * p.s,
          part === "trunk"
            ? 6 * p.s
            : part === "flower"
              ? 0.5
              : north
                ? (part === "cedar-upper" ? 7 : 10) * p.s
                : 2 * p.s,
          part === "trunk"
            ? p.s
            : part === "flower"
              ? 0.45
              : (part === "cedar-upper" ? 2.2 : 3) * p.s,
        );
        o.updateMatrix();
        instances.setMatrixAt(i, o.matrix);
      });
      instances.userData.fullCount = trees.length;
      instances.count = Math.ceil(
        trees.length *
          (this.o.quality?.() === "low"
            ? 0.6
            : this.o.quality?.() === "medium"
              ? 0.8
              : 1),
      );
      instances.castShadow = true;
      instances.receiveShadow = true;
      instances.computeBoundingSphere();
      t.root.add(instances);
    }
    const grassPoints: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 230; i++) {
      const gx = t.x - 31 + random() * 62,
        gz = t.z - 31 + random() * 62,
        gy = height(gx, gz);
      if (
        this.o.terrain.samplePathInfo(gx, gz).distanceM < 3 ||
        SETTLEMENTS.some((s) => Math.hypot(gx - s.x, gz - s.z) < 27) ||
        gy < 0
      )
        continue;
      dummy.rotation.y = random() * 6.28;
      dummy.scale.set(0.12 + random() * 0.12, 0.35 + random() * 0.3, 0.12);
      // ConeGeometry is centered: bury its bottom, regardless of random height.
      dummy.position.set(gx, gy + dummy.scale.y * 0.5 - 0.03, gz);
      dummy.updateMatrix();
      grassPoints.push(dummy.matrix.clone());
    }
    const grass = new THREE.InstancedMesh(
      this.geo.get("blade")!,
      this.materials.get("grass")!,
      grassPoints.length,
    );
    grass.name = "RegionalMeadowGrass";
    grassPoints.forEach((m, i) => grass.setMatrixAt(i, m));
    grass.userData.fullCount = grassPoints.length;
    grass.count = Math.ceil(
      grassPoints.length *
        (this.o.quality?.() === "low"
          ? 0.5
          : this.o.quality?.() === "medium"
            ? 0.75
            : 1),
    );
    grass.computeBoundingSphere();
    t.root.add(grass);
    for (let i = 0; i < 3; i++) {
      const rx = t.x - 25 + random() * 50,
        rz = t.z - 25 + random() * 50;
      if (
        this.o.terrain.samplePathInfo(rx, rz).distanceM < 6 ||
        SETTLEMENTS.some((s) => Math.hypot(rx - s.x, rz - s.z) < 32)
      )
        continue;
      shape(
        "rock",
        north ? "stone" : "slate",
        rx,
        height(rx, rz) + 0.6,
        rz,
        1.5 + random() * 3,
        1 + random() * 2,
        2 + random() * 2,
      );
    }
    for (const s of SETTLEMENTS)
      if (this.owns(t, s.x, s.z)) {
        const ground = height(s.x, s.z);
        shape(
          "box",
          north ? "stone" : "dark",
          s.x,
          ground + 0.1,
          s.z,
          34,
          0.2,
          27,
        );
        for (const [dx, dz] of [
          [-15, -14],
          [0, -17],
          [15, -14],
          [-17, 10],
          [17, 10],
        ] as const) {
          const bx = s.x + dx,
            bz = s.z + dz,
            y = height(bx, bz);
          shape(
            "box",
            north ? "stone" : "alloy",
            bx,
            y + 2.3,
            bz,
            8,
            4.6,
            7,
            true,
          );
          const roof = shape(
            north ? "cedar" : "box",
            north ? "slate" : "dark",
            bx,
            y + 5.2,
            bz,
            north ? 7 : 10,
            north ? 3 : 1,
            north ? 7 : 9,
          );
          if (north) roof.rotation.y = Math.PI / 4;
          shape("box", "wood", bx, y + 1.5, bz + 3.6, 1.7, 3, 0.15);
          shape("box", "light", bx - 2, y + 2.6, bz + 3.62, 1.2, 1, 0.15);
          shape(
            "box",
            north ? "slate" : "dark",
            bx,
            y + 0.6,
            bz + 3.7,
            8,
            0.22,
            0.3,
          );
          shape("box", "wood", bx, y + 4.2, bz + 3.7, 8, 0.3, 0.4);
          for (const side of [-1, 1])
            shape(
              "box",
              north ? "slate" : "light",
              bx + side * 3.9,
              y + 2.3,
              bz + 3.55,
              0.25,
              4.6,
              0.3,
            );
          shape(
            "box",
            north ? "stone" : "alloy",
            bx,
            y + 0.12,
            bz + 5,
            5,
            0.24,
            2.5,
            true,
          );
          shape(
            "box",
            north ? "stone" : "alloy",
            bx + 2.7,
            y + 3.3,
            bz - 1,
            1,
            5,
            1,
          );
        }
        for (const dx of [-10, 10]) {
          shape(
            "box",
            "wood",
            s.x + dx,
            ground + 0.55,
            s.z + 3,
            4,
            0.5,
            1.2,
            true,
          );
          shape(
            "box",
            north ? "stone" : "alloy",
            s.x + dx,
            ground + 2.8,
            s.z - 4,
            0.35,
            5.5,
            0.35,
            true,
          );
          shape("box", "light", s.x + dx, ground + 5.5, s.z - 4, 0.7, 0.4, 0.7);
        }
      }
    for (const l of EXPANSION_LANDMARKS)
      if (this.owns(t, l.x, l.z)) {
        const y = height(l.x, l.z);
        shape("box", north ? "stone" : "alloy", l.x, y + 0.25, l.z, 4, 0.5, 4);
        const marker = shape(
          "rock",
          this.o.isDiscovered(l.id) ? "light" : "flower",
          l.x,
          y + 1.2,
          l.z,
          0.6,
          1,
          0.6,
        );
        marker.name = `activity:${l.id}`;
        if (l.visual === "bell") {
          for (const dx of [-14, 14]) {
            shape("box", "stone", l.x + dx, y + 15, l.z, 3, 30, 3, true);
            shape("box", "slate", l.x + dx, y + 29, l.z, 6, 2, 6);
          }
          shape("box", "stone", l.x, y + 30, l.z, 32, 3, 4);
          for (const dx of [-10, 0, 10])
            for (const dz of [-12, 12]) {
              shape(
                "box",
                "stone",
                l.x + dx,
                y + 6,
                l.z + dz,
                1.4,
                12,
                1.4,
                true,
              );
              shape("box", "slate", l.x + dx, y + 12, l.z + dz, 3, 1.2, 3);
            }
          for (let step = 0; step < 3; step++)
            shape(
              "box",
              "stone",
              l.x,
              y + step * 0.15,
              l.z + step * 2,
              28 - step * 3,
              0.2,
              22 - step * 3,
            );
          const ring = shape("ring", "stone", l.x, y + 20, l.z, 13, 13, 13);
          ring.rotation.y = 0.35;
          const bowl = shape("cedar", "slate", l.x, y + 12, l.z, 6, 7, 6);
          bowl.rotation.x = Math.PI;
          for (const dx of [-8, 8])
            shape("box", "stone", l.x + dx, y + 0.7, l.z + 9, 3, 1.4, 2, true);
        } else if (l.visual === "array") {
          shape("box", "dark", l.x, y + 1, l.z + 10, 42, 2, 12, true);
          for (let i = 0; i < 3; i++) {
            const ring = shape(
              "ring",
              i === 1 ? "light" : "alloy",
              l.x,
              y + 26,
              l.z,
              22 - i * 4,
              22 - i * 4,
              22 - i * 4,
            );
            ring.name = `alignment:${l.id}`;
            ring.rotation.y = this.o.isDiscovered(l.id)
              ? Math.atan2(-698, -606)
              : i * 0.65;
            ring.rotation.z = this.o.isDiscovered(l.id) ? 0 : i * 0.3;
          }
          for (const dx of [-24, 24])
            shape("box", "alloy", l.x + dx, y + 14, l.z, 2, 28, 4, true);
        } else if (l.visual === "shelter") {
          for (const dx of [-5, 5])
            shape(
              "box",
              north ? "stone" : "dark",
              l.x + dx,
              y + 3.5,
              l.z - 2,
              2,
              7,
              11,
              true,
            );
          shape(
            "box",
            north ? "stone" : "alloy",
            l.x,
            y + 7.2,
            l.z - 2,
            12,
            1.5,
            12,
            true,
          );
          shape("box", "dark", l.x, y + 3, l.z - 7, 10, 6, 1, true);
          for (let i = 0; i < 4; i++)
            shape(
              "rock",
              north ? "leaf" : "alloy",
              l.x - 5 + i * 3,
              y + 8,
              l.z - 2,
              3,
              2,
              4,
            );
        } else if (l.visual === "sluice") {
          for (let i = -1; i <= 1; i++) {
            shape("box", "slate", l.x + i * 3, y + 1, l.z - 5, 1.2, 2, 8, true);
            const channel = shape(
              "box",
              "water",
              l.x + i * 3 + 1,
              y + 0.15,
              l.z - 5,
              1.3,
              0.12,
              10,
            );
            channel.name = `channel:${l.id}`;
            channel.visible = this.o.isDiscovered(l.id);
          }
          const opened = this.o.isDiscovered(l.id);
          const gate = shape(
            "box",
            "wood",
            l.x,
            y + 1.2 + (opened ? 2 : 0),
            l.z - 1,
            8,
            2,
            0.3,
            true,
          );
          gate.name = `gate:${l.id}`;
          gate.userData.opened = opened;
        } else if (l.visual === "grounding-key") {
          shape("box", "dark", l.x + 3, y + 3, l.z, 2, 6, 2, true);
          const key = shape("ring", "light", l.x + 3, y + 5, l.z, 2, 2, 2);
          key.name = `key:${l.id}`;
          key.rotation.y = this.o.isDiscovered(l.id) ? Math.PI / 2 : 0;
        }
      }
    // Abandoned habitation: flood stains and empty roof frames above the valley.
    if (north && this.owns(t, 120, -736)) {
      const y = height(120, -736);
      for (let i = 0; i < 3; i++) {
        const ax = 112 + i * 12;
        shape("box", "stone", ax, y + 1.4, -736, 7, 2.8, 0.6, true);
        for (const dx of [-3, 3])
          shape("box", "wood", ax + dx, y + 3, -739, 0.35, 6, 0.35, true);
        shape("box", "slate", ax, y + 0.6, -735.6, 7, 0.18, 0.1);
      }
    }
    // Elevated broken coastal infrastructure with open gaps, not copied basin cottages.
    if (!north && this.owns(t, 600, -132)) {
      const y = height(600, -132);
      for (let i = 0; i < 5; i++) {
        const ax = 574 + i * 13;
        shape("box", "alloy", ax, y + 7, -132, 2, 14, 3, true);
        if (i !== 2)
          shape("box", "dark", ax + 5, y + 13.6, -132, 13, 1, 6, true);
        shape("box", "light", ax, y + 10, -130.4, 0.5, 4, 0.15);
      }
    }
    // Regional water features and old infrastructure at authored coordinates.
    if (north && this.owns(t, 70, -600)) {
      const y = height(70, -600);
      shape("box", "stone", 76, y + 4, -606, 8, 8, 9, true);
      shape("box", "water", 71, y + 4, -600, 2, 8, 0.3);
      shape("box", "water", 70, y + 0.2, -595, 14, 0.2, 12);
    }
    if (!north && t.x >= 704) {
      shape("box", "water", t.x, -0.35, t.z, 64, 0.12, 64);
    }
    if (north && this.owns(t, -92, -508)) {
      const y = height(-92, -508);
      for (const dx of [-8, 8])
        shape("box", "stone", -92 + dx, y + 2, -508, 2, 4, 3, true);
      shape("box", "stone", -92, y + 4.2, -508, 20, 1, 4, true);
    }
  }
  public markDiscovered(id: string): void {
    for (const t of this.tiles.values()) {
      const m = t.root.getObjectByName(`activity:${id}`) as
        | THREE.Mesh
        | undefined;
      if (m) m.material = this.materials.get("light")!;
      t.root.traverse((n) => {
        if (n.name === `alignment:${id}`) {
          n.rotation.y = Math.atan2(-698, -606);
          n.rotation.z = 0;
        }
        if (n.name === `channel:${id}`) n.visible = true;
        if (n.name === `key:${id}`) n.rotation.y = Math.PI / 2;
        if (n.name === `gate:${id}` && !n.userData.opened) {
          n.position.y += 2;
          const collider = n.userData.collider as RAPIER.Collider | undefined;
          if (collider)
            collider.setTranslation({
              x: n.position.x,
              y: n.position.y,
              z: n.position.z,
            });
          n.userData.opened = true;
        }
      });
    }
  }

  public enemyKey(id: number): string | null {
    for (const e of this.encounters.values()) {
      const key = e.system.getSpawnId(id);
      if (key) return key;
    }
    return null;
  }
  public notifyDamaged(
    ...args: Parameters<EnemySystem["notifyEnemyDamaged"]>
  ): void {
    for (const e of this.encounters.values())
      if (e.system.getSpawnId(args[0])) e.system.notifyEnemyDamaged(...args);
  }
  public getHudSnapshots() {
    return [...this.encounters.values()].flatMap((e) => [
      ...e.system.getHudSnapshots(),
    ]);
  }
  public getEnemySystems(): readonly EnemySystem[] {
    return [...this.encounters.values()].map((e) => e.system);
  }
  public getDiagnostics() {
    return {
      activeRegion: this.currentRegion,
      tiles: this.tiles.size,
      terrainColliders: [...this.tiles.values()].reduce(
        (n, t) => n + t.colliders.length,
        0,
      ),
      mounted: this.mounted,
      released: this.released,
      lastMountMs: this.lastMountMs,
      maxMountMs: this.maxMountMs,
      maxBudgetedMountMs: this.maxBudgetedMountMs,
      maxRestoreMountMs: this.maxRestoreMountMs,
      encounters: this.encounters.size,
      pendingEncounters: this.loading.size,
      errors: [...this.errors],
      position: { x: this.lastX, z: this.lastZ },
    };
  }
  private unmount(t: Tile): void {
    disposeInstanceHierarchy(t.root);
    t.root.removeFromParent();
    t.root.clear();
    t.terrain.release();
    for (const c of t.colliders) this.o.physics.removeStaticCollider(c);
    const record = this.o.streaming.chunks.get(t.key);
    if (record) {
      record.visual = "unloaded";
      record.physics = false;
    }
    this.released++;
  }
  private releaseKit(): void {
    for (const h of this.kitHandles) h.release();
    this.kitHandles = [];
    this.geo.clear();
    this.materials.clear();
  }
  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const t of this.tiles.values()) this.unmount(t);
    this.tiles.clear();
    for (const e of this.encounters.values()) e.system.dispose();
    this.encounters.clear();
    this.releaseKit();
  }
}
