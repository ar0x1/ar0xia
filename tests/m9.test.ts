import { buildRegionalTerrainGeometry } from "../src/world/RegionalTerrainGeometry";
import { EnemySystem } from "../src/ai/enemy/EnemySystem";
import { EnvironmentAssetPipeline } from "../src/assets/EnvironmentAssetPipeline";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { AssetHandle } from "../src/assets/AssetManager";
import { MaterialLibrary } from "../src/rendering/MaterialLibrary";
import { HealthSystemService } from "../src/gameplay/combat/HealthComponent";
import { HitDetectionService } from "../src/gameplay/combat/HitDetectionService";
import { describe, it, expect } from "vitest";
import * as THREE from "three/webgpu";
import {
  WORLD_REGIONS,
  EXPANSION_REGIONS,
  regionAt,
  inPlayableWorld,
} from "../src/world/WorldRegions";
import {
  EXPANSION_LANDMARKS,
  REGIONAL_ACTORS,
  REGIONAL_QUESTS,
  SETTLEMENTS,
} from "../src/world/ExpansionContent";
import {
  REGIONAL_ARCHETYPES,
  REGIONAL_ENEMIES,
} from "../src/ai/enemy/RegionalEnemies";
import { TerrainHeightfield } from "../src/rendering/environment/TerrainHeightfield";
import { RegionalWorldSystem } from "../src/world/RegionalWorldSystem";
import { WorldStreaming } from "../src/world/living/WorldStreaming";
import { AssetManager } from "../src/assets/AssetManager";
import { EventBus } from "../src/core/EventBus";
import type { EngineEventMap } from "../src/core/EngineEvents";
import { PhysicsWorld } from "../src/physics/PhysicsWorld";
import {
  freshRpgState,
  validateRpgState,
} from "../src/gameplay/rpg/RpgPersistence";
import { RpgService } from "../src/gameplay/rpg/RpgService";
import { ITEMS } from "../src/gameplay/rpg/RpgContent";
import { World } from "../src/core/ecs/World";
const terrain = new TerrainHeightfield();
const service = () =>
  new RpgService(freshRpgState(), new EventBus<EngineEventMap>());
describe("M9 authored connected world", () => {
  it("registers exact adjacent regions, navigable content and valid reward dependencies", () => {
    expect(WORLD_REGIONS).toHaveLength(3);
    expect(new Set(WORLD_REGIONS.map((r) => r.id)).size).toBe(3);
    for (const r of EXPANSION_REGIONS) {
      expect(r.connections).toContain(WORLD_REGIONS[0]!.id);
      expect(regionAt(...r.entry)?.id).toBe(r.id);
    }
    for (const s of SETTLEMENTS)
      expect(regionAt(s.x, s.z)?.id).toBe(s.regionId);
    for (const l of EXPANSION_LANDMARKS)
      expect(inPlayableWorld(l.x, l.z)).toBe(true);
    for (const a of REGIONAL_ACTORS) {
      expect(inPlayableWorld(a.homeX, a.homeZ)).toBe(true);
      for (const r of a.schedule) expect(inPlayableWorld(r.x, r.z)).toBe(true);
    }
    for (const q of REGIONAL_QUESTS) {
      for (const i of q.reward.items ?? []) expect(ITEMS[i.id]).toBeDefined();
      for (const o of q.objectives)
        if (o.kind === "interact")
          expect(EXPANSION_LANDMARKS.some((l) => l.id === o.target)).toBe(true);
    }
  });
  it("keeps exact terrain seams and gentle pass-center grades", () => {
    for (let x = -240; x <= 240; x += 16)
      expect(
        Math.abs(
          terrain.sampleHeight(x, -288.0001) - terrain.sampleHeight(x, -288),
        ),
      ).toBeLessThan(0.01);
    for (let z = -240; z <= 240; z += 16)
      expect(
        Math.abs(
          terrain.sampleHeight(288.0001, z) - terrain.sampleHeight(288, z),
        ),
      ).toBeLessThan(0.01);
    for (let z = -190; z >= -360; z -= 2)
      expect(
        Math.abs(
          terrain.sampleHeight(24, z) - terrain.sampleHeight(24, z - 2),
        ) / 2,
      ).toBeLessThan(0.85);
    for (let x = 200; x <= 360; x += 2)
      expect(
        Math.abs(
          terrain.sampleHeight(x, -44) - terrain.sampleHeight(x + 2, -44),
        ) / 2,
      ).toBeLessThan(0.85);
    expect(terrain.resolveBiomeZone(76, 104).id).toBe("windchime-hamlet");
    expect(terrain.resolveBiomeZone(-40, -435).id).toBe("nacre-highlands");
  });
  it("uses distinct committed attacks and a deterministic readable boss pattern", () => {
    expect(
      new Set(REGIONAL_ARCHETYPES.slice(0, 3).map((a) => a.primaryAttack.id))
        .size,
    ).toBe(3);
    const boss = REGIONAL_ARCHETYPES.find((a) => a.id === "flood-warden")!;
    expect(boss.attackPatterns).toHaveLength(3);
    expect(boss.respawnDelaySec).toBe(Infinity);
    for (const a of REGIONAL_ARCHETYPES)
      for (const m of a.attackPatterns ?? [a.primaryAttack]) {
        expect(m.activeStartSec).toBeGreaterThanOrEqual(0.44);
        expect(m.totalDurationSec).toBeGreaterThan(m.activeEndSec);
        expect(a.recoverDurationSec).toBeGreaterThan(0);
      }
    expect(Object.values(REGIONAL_ENEMIES).flat()).toHaveLength(6);
  });
  it("completes all regional stories and sides with unique rewards and reconciles preaccept discoveries", () => {
    const s = service();
    for (const q of REGIONAL_QUESTS) {
      expect(s.accept(q.id)).toBe(true);
      for (const o of q.objectives) {
        if (o.kind === "interact") s.landmark(o.target);
        else if (o.kind === "defeat") s.defeated(o.target);
      }
      if (q.turnIn) expect(s.turnIn(q.id)).toBe(true);
      expect(s.quests.get(q.id)?.status).toBe("completed");
      expect(s.turnIn(q.id)).toBe(false);
    }
    const xp = s.state.xp;
    s.defeated("nacre-warden");
    expect(s.state.xp).toBe(xp);
    expect(s.state.claimed).toContain("boss:nacre-warden");
    const early = service();
    early.landmark("nacre-cave");
    early.accept("dry-pages");
    expect(early.quests.get("dry-pages")?.status).toBe("ready");
    expect(early.inventory.quantity("nacre-case")).toBe(1);
  });
  it("migrates existing RPG saves and round-trips real extension positions without accepting void coordinates", () => {
    const state = freshRpgState();
    state.position = { x: 650, z: -44 };
    expect(validateRpgState(state)?.position).toEqual(state.position);
    const legacy = { ...state, schemaVersion: 1, position: { x: 74, z: 102 } };
    expect(validateRpgState(legacy)?.schemaVersion).toBe(2);
    state.position = { x: 650, z: -650 };
    expect(validateRpgState(state)).toBeNull();
    state.position = { x: Infinity, z: 0 };
    expect(validateRpgState(state)).toBeNull();
  });
  it("actually mounts and releases geometry and Rapier terrain through the shared chunk registry", async () => {
    const bus = new EventBus<EngineEventMap>(),
      assets = new AssetManager(bus),
      physics = await PhysicsWorld.create(),
      world = new World(),
      scene = new THREE.Scene(),
      streaming = new WorldStreaming();
    streaming.registerExpansion();
    const regions = new RegionalWorldSystem({
      scene,
      assets,
      physics,
      terrain,
      streaming,
      position: () => ({ x: 24, z: -300 }),
      enemyPlacements: () => [],
      makeEnemies: () => {
        throw Error("No encounter expected at the pass");
      },
      isDiscovered: () => false,
      discoverRegion: () => {},
    });
    expect(streaming.chunks.size).toBe(243);
    regions.ensureAt(24, -300);
    expect(regions.getDiagnostics().tiles).toBeGreaterThan(0);
    expect(physics.colliderCount).toBeGreaterThan(0);
    expect(scene.children.length).toBeGreaterThan(0);
    regions.ensureAt(20, 12);
    expect(regions.getDiagnostics().tiles).toBe(0);
    expect(physics.colliderCount).toBe(0);
    expect(assets.getDiagnostics().residentCount).toBe(0);
    expect(scene.children).toHaveLength(0);
    regions.dispose();
    world.dispose();
    physics.dispose();
    assets.disposeAll();
  });
  it("cancels an in-flight enemy source without creating late physics or ECS instances", async () => {
    const bus = new EventBus<EngineEventMap>(),
      assets = new AssetManager(bus),
      physics = await PhysicsWorld.create(),
      world = new World(),
      scene = new THREE.Scene();
    let finish!: (handle: AssetHandle<GLTF>) => void;
    const pending = new Promise<AssetHandle<GLTF>>((resolve) => {
      finish = resolve;
    });
    const pipeline = {
      loadGltf: () => pending,
    } as unknown as EnvironmentAssetPipeline;
    const library = new MaterialLibrary(assets, pipeline),
      health = new HealthSystemService(world, bus),
      hits = new HitDetectionService(world, physics, health);
    const enemies = new EnemySystem(
      world,
      scene,
      physics,
      terrain,
      assets,
      pipeline,
      library,
      health,
      hits,
      bus,
      world.createEntity(),
      true,
    );
    const loading = enemies.spawnEnemy(
      REGIONAL_ENEMIES["region-02-nacre-highlands"]![0]!,
    );
    enemies.dispose();
    const source = assets.registerImmediate(
      "test:late-model",
      "gltf",
      { scene: new THREE.Group(), animations: [] } as unknown as GLTF,
      { dispose: () => {} },
    );
    finish(source);
    expect(await loading).toBe(-1);
    expect(physics.colliderCount).toBe(0);
    expect(enemies.totalSpawnedCount).toBe(0);
    expect(scene.children).toHaveLength(0);
    expect(assets.getDiagnostics().residentCount).toBe(0);
    physics.dispose();
    world.dispose();
    assets.disposeAll();
  });

  it("shares analytic edge normals and uses hidden skirts without changing walkable top samples", () => {
    const r = EXPANSION_REGIONS[0]!,
      a = buildRegionalTerrainGeometry(terrain, r, 0, -384),
      b = buildRegionalTerrainGeometry(terrain, r, 64, -384);
    for (let row = 0; row <= 16; row++) {
      const i = row * 17 + 16,
        j = row * 17;
      expect(a.attributes.position!.getY(i)).toBe(
        b.attributes.position!.getY(j),
      );
      for (const k of ["getX", "getY", "getZ"] as const)
        expect(a.attributes.normal![k](i)).toBeCloseTo(
          b.attributes.normal![k](j),
          6,
        );
    }
    expect(a.attributes.position!.count).toBeGreaterThan(289);
    a.dispose();
    b.dispose();
  });
});
