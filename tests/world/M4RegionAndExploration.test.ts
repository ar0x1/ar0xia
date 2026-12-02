import { importedSceneryResponse } from '../assets/ImportedSceneryFixture';
import { afterEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three/webgpu";
import { AssetManager } from "../../src/assets/AssetManager";
import {
  ENVIRONMENT_ASSET_MANIFEST,
  EnvironmentAssetPipeline,
} from "../../src/assets/EnvironmentAssetPipeline";
import {
  CharacterControllerSystem,
  CharacterVisualSyncSystem,
} from "../../src/character/CharacterControllerSystem";
import { CharacterVisualRig } from "../../src/character/CharacterVisualRig";
import { ThirdPersonCameraSystem } from "../../src/character/ThirdPersonCameraSystem";
import {
  GRAPHICS_PRESETS,
  LIGHTING_MOODS,
} from "../../src/config/EngineConfig";
import { World } from "../../src/core/ecs/World";
import type { EngineEventMap } from "../../src/core/EngineEvents";
import { EventBus } from "../../src/core/EventBus";
import { InputManager } from "../../src/core/input/InputManager";
import { KeyboardMouseAdapter } from "../../src/core/input/KeyboardMouseAdapter";
import { RuntimeErrorReporter } from "../../src/core/RuntimeErrorReporter";
import { PhysicsWorld } from "../../src/physics/PhysicsWorld";
import { AnimeEnvironmentScene } from "../../src/rendering/environment/AnimeEnvironmentScene";
import { TerrainHeightfield } from "../../src/rendering/environment/TerrainHeightfield";
import {
  ENVIRONMENT_AUDIO_MANIFEST,
  EnvironmentAudioPrep,
} from "../../src/world/EnvironmentAudioPrep";
import { ExplorationSystem } from "../../src/world/ExplorationSystem";
import {
  BIOME_ZONES,
  EXPLORATION_LANDMARKS,
  EXPLORATION_PATHS,
  REGION_01_CONFIG,
  worldToChunkCoord,
} from "../../src/world/RegionConfig";

interface NodeFsSubset {
  readFileSync(path: string): Uint8Array;
}

async function readBinaryFile(relPath: string): Promise<ArrayBuffer> {
  const fsSpecifier = "node:fs";
  const fsMod = (await import(
    /* @vite-ignore */ fsSpecifier
  )) as unknown as NodeFsSubset;
  const bytes = fsMod.readFileSync(relPath);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

describe("M4 Aurelia Resonance Basin — Open-World Region, Biomes, Audio & Exploration", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("defines M0-compliant 576m × 576m (9×9 64m chunk) region, 7 geographic zones, walkable mountain road, waterfall, and fords", () => {
    expect(REGION_01_CONFIG.playableSizeM).toBe(576);
    expect(REGION_01_CONFIG.chunkSizeM).toBe(64);
    expect(REGION_01_CONFIG.chunksPerAxis).toBe(9);
    expect(
      BIOME_ZONES.filter(
        (z) => Math.abs(z.centerX) < 288 && Math.abs(z.centerZ) < 288,
      ),
    ).toHaveLength(7);
    expect(
      EXPLORATION_LANDMARKS.filter(
        (l) => Math.abs(l.x) < 288 && Math.abs(l.z) < 288,
      ),
    ).toHaveLength(7);
    expect(EXPLORATION_PATHS.length).toBeGreaterThanOrEqual(6);

    // Verify 64m chunk coordinate mapping across origin and region boundaries
    expect(worldToChunkCoord(0, 0).key).toBe("0:0");
    expect(worldToChunkCoord(-287, -287).key).toBe("-4:-4");
    expect(worldToChunkCoord(287, 287).key).toBe("4:4");

    const hf = new TerrainHeightfield();

    // Verify all 7 required geographic zones classify cleanly at their focal coordinates
    expect(hf.resolveBiomeZone(2.0, 22.0).id).toBe("sunbreeze-grasslands");
    expect(
      hf.resolveBiomeZone(
        TerrainHeightfield.FOREST_GLADE_POS.x,
        TerrainHeightfield.FOREST_GLADE_POS.z,
      ).id,
    ).toBe("whisperwood-forest");
    expect(
      hf.resolveBiomeZone(
        TerrainHeightfield.CROWNPEAK_SUMMIT_POS.x,
        TerrainHeightfield.CROWNPEAK_SUMMIT_POS.z,
      ).id,
    ).toBe("crownpeak-highlands");
    expect(
      hf.resolveBiomeZone(
        hf.RiverCenterX(TerrainHeightfield.WATERFALL_Z),
        TerrainHeightfield.WATERFALL_Z,
      ).id,
    ).toBe("silverveil-waterways");
    expect(
      hf.resolveBiomeZone(
        TerrainHeightfield.SANCTUARY_POS.x,
        TerrainHeightfield.SANCTUARY_POS.z,
      ).id,
    ).toBe("astral-ruins");
    expect(
      hf.resolveBiomeZone(
        TerrainHeightfield.HELIOS_SPIRE_POS.x,
        TerrainHeightfield.HELIOS_SPIRE_POS.z,
      ).id,
    ).toBe("helios-relay-mesa");
    expect(
      hf.resolveBiomeZone(
        TerrainHeightfield.HAMLET_PLAZA_POS.x,
        TerrainHeightfield.HAMLET_PLAZA_POS.z,
      ).id,
    ).toBe("windchime-hamlet");

    // Verify waterfall headwater terrace drops >14m into the plunge pool
    const wfX = hf.RiverCenterX(TerrainHeightfield.WATERFALL_Z);
    const upperBedY = hf.sampleHeight(
      wfX,
      TerrainHeightfield.WATERFALL_Z - 14.0,
    );
    const plungeBedY = hf.sampleHeight(
      wfX,
      TerrainHeightfield.WATERFALL_Z + 9.0,
    );
    expect(upperBedY).toBeGreaterThan(13.5);
    expect(plungeBedY).toBeLessThan(-1.2);
    expect(
      TerrainHeightfield.UPPER_WATER_LEVEL_Y - TerrainHeightfield.WATER_LEVEL_Y,
    ).toBeGreaterThan(14.5);

    // Verify both shallow river fords (z = +4.5 and z = +88.0) stay wading-shallow and walkable
    for (const fordZ of [4.5, 88.0]) {
      const cx = hf.RiverCenterX(fordZ);
      const bedY = hf.sampleHeight(cx, fordZ);
      const waterDepth = TerrainHeightfield.WATER_LEVEL_Y - bedY;
      expect(waterDepth).toBeGreaterThan(0.15);
      expect(waterDepth).toBeLessThan(0.5);
    }

    // Verify mountain switchback trail up to Crownpeak Summit (>22m elevation) stays <= 44° slope
    const summitY = hf.sampleHeight(
      TerrainHeightfield.CROWNPEAK_SUMMIT_POS.x,
      TerrainHeightfield.CROWNPEAK_SUMMIT_POS.z,
    );
    expect(summitY).toBeGreaterThan(22.0);

    const mountainPath = EXPLORATION_PATHS.find(
      (p) => p.id === "path-crownpeak-switchback",
    );
    expect(mountainPath).toBeDefined();
    if (mountainPath) {
      for (let s = 0; s < mountainPath.points.length - 1; s += 1) {
        const [ax, az] = mountainPath.points[s]!;
        const [bx, bz] = mountainPath.points[s + 1]!;
        const segLen = Math.hypot(bx - ax, bz - az);
        const steps = Math.max(4, Math.ceil(segLen / 4));
        for (let k = 0; k < steps; k += 1) {
          const t0 = k / steps;
          const t1 = (k + 1) / steps;
          const x0 = ax + (bx - ax) * t0;
          const z0 = az + (bz - az) * t0;
          const x1 = ax + (bx - ax) * t1;
          const z1 = az + (bz - az) * t1;
          const dy = Math.abs(
            hf.sampleHeight(x1, z1) - hf.sampleHeight(x0, z0),
          );
          const run = Math.hypot(x1 - x0, z1 - z0);
          const gradeDeg = (Math.atan2(dy, run) * 180) / Math.PI;
          expect(gradeDeg).toBeLessThan(44.0);
        }
      }

      // Confirm pathway mask registers cleanly on the mountain road
      const [mx, mz] = mountainPath.points[1]!;
      expect(hf.samplePathInfo(mx, mz).blend).toBeGreaterThan(0.9);
    }
  });

  it("prepares 5 environmental audio categories and computes continuous spatial blend weights", () => {
    expect(ENVIRONMENT_AUDIO_MANIFEST).toHaveLength(5);
    const categories = ENVIRONMENT_AUDIO_MANIFEST.map((m) => m.category);
    expect(categories).toEqual([
      "wind",
      "forest-ambience",
      "waterfall-river",
      "settlement-ambience",
      "ruins-ambience",
    ]);
    for (const stem of ENVIRONMENT_AUDIO_MANIFEST) {
      expect(stem.assetStatus).toBe("procedural-ready-awaiting-licensed-stem");
    }

    const hf = new TerrainHeightfield();
    const audioPrep = new EnvironmentAudioPrep(hf);

    // 1. Whisperwood Forest glade -> strong forest ambience
    const forestWeights = audioPrep.updateListenerPosition(
      TerrainHeightfield.FOREST_GLADE_POS.x,
      hf.sampleHeight(
        TerrainHeightfield.FOREST_GLADE_POS.x,
        TerrainHeightfield.FOREST_GLADE_POS.z,
      ),
      TerrainHeightfield.FOREST_GLADE_POS.z,
    );
    expect(forestWeights["forest-ambience"]).toBeGreaterThan(0.65);

    // 2. Crownpeak Summit -> elevated mountain wind
    const summitY = hf.sampleHeight(
      TerrainHeightfield.CROWNPEAK_SUMMIT_POS.x,
      TerrainHeightfield.CROWNPEAK_SUMMIT_POS.z,
    );
    const mountainWeights = audioPrep.updateListenerPosition(
      TerrainHeightfield.CROWNPEAK_SUMMIT_POS.x,
      summitY,
      TerrainHeightfield.CROWNPEAK_SUMMIT_POS.z,
    );
    expect(mountainWeights.wind).toBeGreaterThan(0.85);

    // 3. Silverveil Waterfall plunge pool -> dominant waterfall-river weight
    const wfX = hf.RiverCenterX(TerrainHeightfield.WATERFALL_Z);
    const waterWeights = audioPrep.updateListenerPosition(
      wfX + 8.0,
      1.0,
      TerrainHeightfield.WATERFALL_Z + 12.0,
    );
    expect(waterWeights["waterfall-river"]).toBeGreaterThan(0.8);

    // 4. Windchime Hamlet plaza -> dominant settlement ambience
    const hamletWeights = audioPrep.updateListenerPosition(
      TerrainHeightfield.HAMLET_PLAZA_POS.x,
      3.5,
      TerrainHeightfield.HAMLET_PLAZA_POS.z,
    );
    expect(hamletWeights["settlement-ambience"]).toBeGreaterThan(0.75);

    // 5. Helios Aether Spire -> strong ruins/resonance hum
    const spireWeights = audioPrep.updateListenerPosition(
      TerrainHeightfield.HELIOS_SPIRE_POS.x,
      14.0,
      TerrainHeightfield.HELIOS_SPIRE_POS.z,
    );
    expect(spireWeights["ruins-ambience"]).toBeGreaterThan(0.75);
  });

  it("traverses bridges, deep-water boundaries, mountains, hamlet, and [F] landmarks with M3 character & camera", async () => {
    const sanctuaryBuffer = await readBinaryFile(
      "public/assets/models/ancient-waystone-arch.glb",
    );
    const spireBuffer = await readBinaryFile(
      "public/assets/models/helios-aether-spire.glb",
    );
    const cottageBuffer = await readBinaryFile(
      "public/assets/models/windchime-cottage.glb",
    );
    const wayfarerBuffer = await readBinaryFile(
      "public/assets/models/ar0xia-wayfarer-prototype.glb",
    );

    expect(ENVIRONMENT_ASSET_MANIFEST.models.heliosAetherSpire.id).toBe(
      "env:gltf:helios-aether-spire",
    );
    expect(ENVIRONMENT_ASSET_MANIFEST.models.windchimeCottage.id).toBe(
      "env:gltf:windchime-cottage",
    );

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request) => {
        const url = String(input);
        const scenery = importedSceneryResponse(url); if (scenery) return scenery;
        const buf = url.includes("wayfarer")
          ? wayfarerBuffer
          : url.includes("helios-aether-spire")
            ? spireBuffer
            : url.includes("windchime-cottage")
              ? cottageBuffer
              : sanctuaryBuffer;
        return new Response(buf.slice(0), {
          status: 200,
          headers: {
            "Content-Type": "model/gltf-binary",
            "Content-Length": String(buf.byteLength),
          },
        });
      }),
    );

    const bus = new EventBus<EngineEventMap>();
    const visitedZones: string[] = [];
    const attunedEvents: Array<{ landmarkId: string; attunedCount: number }> =
      [];
    let latestPrompt: string | null = null;

    bus.on("world:zone-entered", (e) => {
      visitedZones.push(e.zoneId);
    });
    bus.on("world:interaction-prompt", (e) => {
      latestPrompt = e.promptText;
    });
    bus.on("world:landmark-attuned", (e) => {
      attunedEvents.push({
        landmarkId: e.landmarkId,
        attunedCount: e.attunedCount,
      });
    });

    const errors = new RuntimeErrorReporter(bus);
    const assets = new AssetManager(bus);
    const pipeline = new EnvironmentAssetPipeline(assets, bus, errors);
    const ecs = new World();
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.15, 2400);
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

    // Verify multi-species flora + regional colliders initialized cleanly
    const vegStats = env.getVegetationStats();
    expect(vegStats.activeGrassInstances).toBeGreaterThan(
      GRAPHICS_PRESETS.high.grassInstanceCount,
    );
    expect(vegStats.activeTreeInstances).toBeGreaterThan(200);
    expect(physics.colliderCount).toBeGreaterThan(150);

    const hf = env.heightfield;
    const spawn = env.spawnInfo;

    const rig = new CharacterVisualRig(assets, pipeline, env.materialLibrary);
    await rig.init(scene);

    const charPhys = physics.createCharacterController({
      footX: spawn.footX,
      footY: spawn.footY,
      footZ: spawn.footZ,
    });

    let camSysRef: ThirdPersonCameraSystem | null = null;
    const controller = new CharacterControllerSystem(
      ecs,
      input,
      charPhys,
      bus,
      {
        spawnFootX: spawn.footX,
        spawnFootY: spawn.footY,
        spawnFootZ: spawn.footZ,
        spawnYawRad: spawn.initialYawRad,
        getCameraYawRad: () =>
          camSysRef ? camSysRef.yawRad : spawn.initialYawRad + Math.PI,
      },
    );

    const camSys = new ThirdPersonCameraSystem(
      camera,
      input,
      {
        getInterpolatedFootPosition: (out) =>
          controller.getInterpolatedFootPosition(out),
        isGrounded: () => controller.isGrounded(),
      },
      physics,
      spawn.initialYawRad + Math.PI,
      0.05,
    );
    camSysRef = camSys;

    const visualSync = new CharacterVisualSyncSystem(controller.entityId, rig);
    const exploration = new ExplorationSystem(
      hf,
      input,
      bus,
      (out) => {
        controller.getInterpolatedFootPosition(out);
        return true;
      },
      (id) => env.markLandmarkAttuned(id),
    );

    ecs.registerSystem(controller);
    ecs.registerSystem(physics);
    ecs.registerSystem(visualSync);
    ecs.registerSystem(camSys);
    ecs.registerSystem(exploration);

    let frameCounter = 0;
    const stepFrames = (frames: number): void => {
      const dt = 1 / 60;
      for (let i = 0; i < frames; i += 1) {
        frameCounter += 1;
        input.pollFrame();
        ecs.runPhase("preUpdate", dt, 0.5, frameCounter);
        ecs.runPhase("fixedUpdate", dt, 0.5, frameCounter);
        ecs.runPhase("postUpdate", dt, 0.5, frameCounter);
        env.updatePlayerFocus(
          camera.position.x,
          camera.position.y,
          camera.position.z,
        );
      }
    };

    // 1. Initial tick in Sunbreeze Grasslands
    stepFrames(10);
    expect(visitedZones).toContain("sunbreeze-grasslands");

    // 2. Central Arched Stone Bridge at z = -2.2m: player stands solidly on bridge deck above river water
    const bridgeCenterX = hf.RiverCenterX(-2.2);
    controller.teleportTo(
      bridgeCenterX,
      TerrainHeightfield.WATER_LEVEL_Y + 2.2,
      -2.2,
      0,
    );
    stepFrames(25);
    const onBridgeTf = controller.getTransformSnapshot()!;
    expect(onBridgeTf.currY).toBeGreaterThan(
      TerrainHeightfield.WATER_LEVEL_Y + 0.55,
    );
    expect(controller.isGrounded()).toBe(true);

    // 3. Deep River Boundary Protection at z = +42.0m: walking west toward deep channel stops safely at bank
    const deepRiverX = hf.RiverCenterX(42.0);
    const eastBankX = deepRiverX + hf.riverHalfWidth(42.0) + 1.5;
    controller.teleportTo(
      eastBankX,
      hf.sampleHeight(eastBankX, 42.0) + 0.1,
      42.0,
      -Math.PI / 2,
    );
    camSys.resetBehindYaw(-Math.PI / 2);
    km.simulateKeyDown("KeyW");
    stepFrames(55);
    km.simulateKeyUp("KeyW");
    const bankTf = controller.getTransformSnapshot()!;
    expect(Math.abs(bankTf.currX - deepRiverX)).toBeGreaterThan(1.8);

    // 4. Crownpeak Highlands Summit Vista & Landmark [F] Attunement
    const crownLm = EXPLORATION_LANDMARKS.find(
      (l) => l.id === "landmark-crownpeak-cairn",
    )!;
    controller.teleportTo(
      crownLm.x + 1.4,
      hf.sampleHeight(crownLm.x + 1.4, crownLm.z + 1.4) + 0.15,
      crownLm.z + 1.4,
      0,
    );
    stepFrames(15);
    expect(visitedZones).toContain("crownpeak-highlands");
    expect(latestPrompt).toContain("[F]");
    expect(latestPrompt).toContain(crownLm.title);

    // Press [F] (`KeyF` -> `interactJustPressed`) to attune the landmark crystal!
    km.simulateKeyDown("KeyF");
    stepFrames(1);
    km.simulateKeyUp("KeyF");
    stepFrames(2);

    expect(attunedEvents).toHaveLength(1);
    expect(attunedEvents[0]?.landmarkId).toBe("landmark-crownpeak-cairn");
    expect(attunedEvents[0]?.attunedCount).toBe(1);
    expect(exploration.getSnapshot().attunedCount).toBe(1);
    expect(latestPrompt).toContain("[F] Inspect");

    // Re-pressing [F] re-opens lore inscription without double-incrementing attunedCount
    km.simulateKeyDown("KeyF");
    stepFrames(1);
    km.simulateKeyUp("KeyF");
    expect(attunedEvents).toHaveLength(2);
    expect(exploration.getSnapshot().attunedCount).toBe(1);

    // 5. Visit Windchime Hamlet & Helios Aether Spire and benchmark 60-step CPU frame cost
    const hamletLm = EXPLORATION_LANDMARKS.find(
      (l) => l.id === "landmark-windchime-well",
    )!;
    controller.teleportTo(
      hamletLm.x,
      hf.sampleHeight(hamletLm.x, hamletLm.z + 2.4) + 0.15,
      hamletLm.z + 2.4,
      0,
    );
    stepFrames(10);
    expect(visitedZones).toContain("windchime-hamlet");

    const spireLm = EXPLORATION_LANDMARKS.find(
      (l) => l.id === "landmark-helios-terminal",
    )!;
    controller.teleportTo(
      spireLm.x,
      hf.sampleHeight(spireLm.x, spireLm.z + 2.5) + 0.15,
      spireLm.z + 2.5,
      0,
    );
    const t0 = performance.now();
    km.simulateKeyDown("KeyW");
    stepFrames(60);
    km.simulateKeyUp("KeyW");
    const avgStepMs = (performance.now() - t0) / 60;

    expect(visitedZones).toContain("helios-relay-mesa");
    expect(avgStepMs).toBeLessThan(3.5);
    expect(Number.isFinite(camera.position.x)).toBe(true);
    expect(Number.isFinite(camera.position.y)).toBe(true);
    expect(Number.isFinite(camera.position.z)).toBe(true);

    // 6. Verify clean teardown with zero leaked assets or runtime errors
    rig.dispose();
    controller.dispose();
    charPhys.dispose();
    env.dispose();
    pipeline.dispose();
    physics.dispose();
    input.dispose();

    expect(assets.getDiagnostics().residentCount).toBe(0);
    expect(assets.getDiagnostics().accountedBytes).toBe(0);
    expect(errors.getRecords()).toHaveLength(0);
  });
});
