import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import * as T from "three/webgpu";
import { AssetManager } from "../src/assets/AssetManager";
import { EnvironmentAssetPipeline } from "../src/assets/EnvironmentAssetPipeline";
import { ImportedSceneryKit } from "../src/world/ImportedSceneryKit";
import { planScenery } from "../src/world/SceneryPlacement";
import { TerrainHeightfield } from "../src/rendering/environment/TerrainHeightfield";
import { PhysicsWorld } from "../src/physics/PhysicsWorld";
import { InputManager } from "../src/core/input/InputManager";
import { KeyboardMouseAdapter } from "../src/core/input/KeyboardMouseAdapter";
import { DEFAULT_KEY_BINDINGS } from "../src/core/input/InputActions";
import { validateSettings } from "../src/ui/menu/SettingsStore";
import { ThirdPersonCameraSystem } from "../src/character/ThirdPersonCameraSystem";
import { CharacterControllerSystem } from "../src/character/CharacterControllerSystem";
import { World } from "../src/core/ecs/World";
import { EventBus } from "../src/core/EventBus";
import type { EngineEventMap } from "../src/core/EngineEvents";

describe("Imported biome scenery", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("ships grounded, indexed LOD geometry with source palette colors and embedded detail texture", () => {
    const source = JSON.parse(
      readFileSync("public/assets/models/scenery-kit.source.json", "utf8"),
    );
    expect(
      createHash("sha256")
        .update(readFileSync(source.sourceFile))
        .digest("hex"),
    ).toBe(source.sourceSha256);
    const b = readFileSync(source.runtimeFile),
      j = JSON.parse(b.toString("utf8", 20, 20 + b.readUInt32LE(12)));
    expect(createHash("sha256").update(b).digest("hex")).toBe(
      source.runtimeSha256,
    );
    expect(j.meshes).toHaveLength(46);
    expect(j.images).toHaveLength(1);
    expect(j.images[0].bufferView).toBeDefined();
    expect(j.textures).toHaveLength(1);
    expect(j.materials[0].emissiveFactor ?? [0,0,0]).toEqual([0,0,0]);
    for (const mesh of j.meshes)
      for (const p of mesh.primitives) {
        expect(p.indices).toBeDefined();
        expect(p.attributes.COLOR_0).toBeDefined();
        expect(j.accessors[p.attributes.POSITION].min[1]).toBeCloseTo(0, 5);
      }
  });
  it("is deterministic across cells, keeps paths clear and separates biome palettes", () => {
    const terrain = new TerrainHeightfield(),
      bounds = [-288, -288, 288, 288] as const;
    const p = planScenery(terrain, bounds);
    expect(p).toEqual(planScenery(terrain, bounds));
    expect(p.filter((p) => p.kind === "tree").length).toBeGreaterThan(200);
    for (const point of p) {
      expect(
        terrain.samplePathInfo(point.x, point.z).distanceM,
      ).toBeGreaterThanOrEqual(
        point.kind === "tree" ? 6 : point.kind === "rock" ? 4.5 : 2.8,
      );
      expect(point.y).toBeLessThanOrEqual(
        terrain.sampleHeight(point.x, point.z),
      );
    }
    const forest = p.filter(
      (p) => p.biome === "whisperwood-forest" && p.kind === "tree",
    );
    expect(forest.length).toBeGreaterThan(10);
    expect(
      forest.every((p) =>
        ["broadleafA", "broadleafB", "coniferB"].includes(p.variant),
      ),
    ).toBe(true);
    const north = planScenery(terrain, [-288, -864, 288, -288]);
    expect(
      north
        .filter((p) => p.kind === "tree")
        .every((p) => ["coniferA", "coniferB", "autumn"].includes(p.variant)),
    ).toBe(true);
    const coast = planScenery(terrain, [288, -288, 864, 288]);
    expect(
      coast
        .filter((p) => p.kind === "tree")
        .every((p) => ["coastal", "broadleafA"].includes(p.variant)),
    ).toBe(true);
    const full = planScenery(terrain, [-128, 64, 0, 128]);
    const split = [
      ...planScenery(terrain, [-128, 64, -64, 128]),
      ...planScenery(terrain, [-64, 64, 0, 128]),
    ];
    const keys = (a: typeof full) =>
      a.map((p) => `${p.kind}:${p.x}:${p.z}:${p.variant}`).sort();
    expect(keys(full)).toEqual(keys(split));
  });
  it("shares real geometry, keeps collidable trees/rocks at low quality, and releases the kit", async () => {
    vi.stubGlobal("self", globalThis);
    vi.stubGlobal("createImageBitmap", vi.fn(async () => ({width:192,height:64,close(){}})));
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            new Uint8Array(
              readFileSync("public/assets/models/scenery-kit.glb"),
            ),
          ),
      ),
    );
    const assets = new AssetManager(),
      pipeline = new EnvironmentAssetPipeline(assets),
      kit = new ImportedSceneryKit();
    await kit.init(pipeline);
    const scene = new T.Scene(),
      terrain = new TerrainHeightfield(),
      root = kit.mount(
        scene,
        terrain,
        [-288, -288, 288, 288],
        null,
        [],
        "ultra",
      );
    const counts: Record<string, number> = {};
    root.traverse((n) => {
      if (n instanceof T.InstancedMesh) counts[n.name] = n.count;
    });
    kit.applyQuality(root, "low");
    root.traverse((n) => {
      if (n instanceof T.InstancedMesh) {
        expect(n.count).toBeLessThanOrEqual(counts[n.name]!);
        if (["tree", "rock"].includes(n.userData.kind))
          expect(n.count).toBe(counts[n.name]);
        n.dispose();
      }
    });
    root.removeFromParent();
    kit.dispose();
    pipeline.dispose();
    expect(assets.getDiagnostics().residentCount).toBe(0);
  });
});

describe("C crouch and capsule headroom", () => {
  it("smoothly lowers the camera pivot for crouch and restores its standing height", () => {
    const input = new InputManager(),
      world = new World(),
      camera = new T.PerspectiveCamera();
    let crouched = false;
    const system = new ThirdPersonCameraSystem(
      camera,
      input,
      {
        getInterpolatedFootPosition(out) {
          Object.assign(out, { x: 0, y: 0, z: 0 });
        },
        isGrounded: () => true,
        isCrouched: () => crouched,
      },
      null,
    );
    world.registerSystem(system);
    const standing = camera.position.y;
    crouched = true;
    world.runPhase("postUpdate", 1 / 60, 1, 1);
    expect(camera.position.y).toBeLessThan(standing);
    expect(camera.position.y).toBeGreaterThan(standing - 0.46);
    for (let i = 0; i < 90; i++) world.runPhase("postUpdate", 1 / 60, 1, i);
    expect(camera.position.y).toBeCloseTo(standing - 0.46, 3);
    crouched = false;
    for (let i = 0; i < 90; i++) world.runPhase("postUpdate", 1 / 60, 1, i);
    expect(camera.position.y).toBeCloseTo(standing, 3);
    input.dispose();
  });

  it("maps C to crouch, resets on blur/UI, and migrates old walk defaults without discarding custom settings", () => {
    const input = new InputManager(),
      keys = new KeyboardMouseAdapter();
    input.registerAdapter(keys);
    keys.simulateKeyDown("KeyC");
    expect(input.pollFrame().crouchHeld).toBe(true);
    expect(input.state.walkModifierActive).toBe(false);
    input.resetAllStates();
    expect(input.pollFrame().crouchHeld).toBe(false);
    input.pushContext("ui");
    keys.simulateKeyDown("KeyC");
    expect(input.pollFrame().crouchHeld).toBe(false);
    input.dispose();
    const { crouch: _crouch, ...oldBindings } =
      structuredClone(DEFAULT_KEY_BINDINGS);
    void _crouch;
    const old = { ...oldBindings, walkToggle: ["KeyC"], jump: ["KeyP"] };
    const settings = validateSettings({
      version: 2,
      bindings: old,
      sensitivity: 1.7,
    });
    expect(settings.bindings.crouch).toEqual(["KeyC"]);
    expect(settings.bindings.walkToggle).toEqual(["CapsLock"]);
    expect(settings.bindings.jump).toEqual(["KeyP"]);
    expect(settings.sensitivity).toBe(1.7);
  });
  it("lowers a real capsule without moving feet and refuses to stand beneath a low ceiling", async () => {
    const physics = await PhysicsWorld.create();
    physics.addStaticBox(0, -0.5, 0, 10, 0.5, 10);
    const roof = physics.addStaticBox(0, 1.45, 0, 2, 0.1, 2);
    const body = physics.createCharacterController({
      footX: 0,
      footY: 0.02,
      footZ: 0,
    });
    physics.stepManual(1 / 60);
    const before = { x: 0, y: 0, z: 0 },
      after = { x: 0, y: 0, z: 0 };
    body.getFootPosition(before);
    expect(body.setCrouched(true)).toBe(true);
    body.getFootPosition(after);
    expect(after.y).toBeCloseTo(before.y, 6);
    expect(body.halfHeight * 2 + body.radius * 2).toBeCloseTo(1.2, 5);
    expect(body.setCrouched(false)).toBe(true); // blocked: remains crouched
    physics.removeStaticCollider(roof);
    physics.stepManual(1 / 60);
    expect(body.setCrouched(false)).toBe(false);
    body.getFootPosition(after);
    expect(after.y).toBeCloseTo(before.y, 5);
    expect(body.halfHeight * 2 + body.radius * 2).toBeCloseTo(1.72, 5);
    physics.dispose();
  });
  it("selects crouch locomotion, caps movement speed, suppresses sprint and restores standing on release", async () => {
    const physics = await PhysicsWorld.create();
    physics.addStaticBox(0, -0.5, 0, 30, 0.5, 30);
    const world = new World(),
      input = new InputManager(),
      keys = new KeyboardMouseAdapter();
    input.registerAdapter(keys);
    const body = physics.createCharacterController({
        footX: 0,
        footY: 0.02,
        footZ: 0,
      }),
      controller = new CharacterControllerSystem(
        world,
        input,
        body,
        new EventBus<EngineEventMap>(),
        {
          spawnFootX: 0,
          spawnFootY: 0.02,
          spawnFootZ: 0,
          getCameraYawRad: () => 0,
        },
      );
    world.registerSystem(controller);
    world.registerSystem(physics);
    const step = (n: number) => {
      for (let i = 0; i < n; i++) {
        input.pollFrame();
        world.runPhase("fixedUpdate", 1 / 60, 0, i);
      }
    };
    step(10);
    keys.simulateKeyDown("KeyC");
    step(12);
    expect(controller.getStateSnapshot()!.state).toBe("crouch-idle");
    keys.simulateKeyDown("KeyW");
    keys.simulateKeyDown("ShiftLeft");
    step(40);
    expect(controller.getStateSnapshot()!.state).toBe("crouch-walk");
    expect(controller.getStateSnapshot()!.planarSpeedMps).toBeLessThanOrEqual(
      1.61,
    );
    keys.simulateKeyUp("KeyC");
    step(20);
    expect(controller.getStateSnapshot()!.crouched).toBe(false);
    expect(controller.getStateSnapshot()!.state).toBe("sprint");
    controller.dispose();
    physics.dispose();
    input.dispose();
  });
});
