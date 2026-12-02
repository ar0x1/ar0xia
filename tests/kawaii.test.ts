import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import * as T from "three/webgpu";
import { CharacterVisualRig } from "../src/character/CharacterVisualRig";
import { CharacterAnimationController } from "../src/animation/CharacterAnimationController";
import { AssetManager } from "../src/assets/AssetManager";
import { EnvironmentAssetPipeline } from "../src/assets/EnvironmentAssetPipeline";
import { MaterialLibrary } from "../src/rendering/MaterialLibrary";

const bytes = () => readFileSync("public/assets/models/kawaii.glb");
const json = () => {
  const b = bytes();
  return JSON.parse(b.toString("utf8", 20, 20 + b.readUInt32LE(12)));
};

describe("Kawaii textured animated character import", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("ships self-contained textures, canonical skinning and all game animation aliases", () => {
    const j = json();
    for (const file of [
      "assets/source/sasha",
      "public/assets/models/sasha.glb",
      "public/assets/models/sasha.source.json",
    ])
      expect(existsSync(file)).toBe(false);
    expect(
      j.nodes.some((n: { name?: string }) => n.name?.startsWith("Plane")),
    ).toBe(false);
    expect(
      j.meshes.some((m: { primitives: { targets?: unknown[] }[] }) =>
        m.primitives.some((p) => p.targets && p.targets.length >= 12),
      ),
    ).toBe(true);
    expect(j.buffers.every((b: { uri?: string }) => !b.uri)).toBe(true);
    expect(j.images).toHaveLength(3);
    expect(
      j.images.every(
        (i: { bufferView?: number; uri?: string }) =>
          i.bufferView !== undefined && !i.uri,
      ),
    ).toBe(true);
    expect(j.meshes).toHaveLength(6);
    expect(
      j.skins.every((s: { joints: number[] }) => s.joints.length === 116),
    ).toBe(true);
    for (const n of ["HandR", "J_Bip_C_Hips", "J_Bip_R_Hand"])
      expect(
        j.nodes.filter((v: { name: string }) => v.name === n),
      ).toHaveLength(1);
    for (const name of [
      "Idle",
      "CrouchIdle",
      "CrouchWalk",
      "Walk",
      "Run",
      "Sprint",
      "JumpStart",
      "Airborne",
      "Land",
      "Dodge",
      "Attack1",
      "Attack2",
      "Attack3",
      "HeavyAttack",
      "HitReact",
      "Defeat",
    ]) {
      expect(j.animations.some((a: { name: string }) => a.name === name)).toBe(
        true,
      );
    }
    for (const m of j.materials.filter(
      (m: { name: string }) => m.name !== "Outline",
    )) {
      expect(m.pbrMetallicRoughness.baseColorTexture).toBeDefined();
      expect(m.extensions.KHR_materials_unlit).toBeDefined();
    }
    const provenance = JSON.parse(
      readFileSync("public/assets/models/kawaii.source.json", "utf8"),
    );
    expect(createHash("sha256").update(bytes()).digest("hex")).toBe(
      provenance.runtime.sha256,
    );
    for (const source of provenance.inputs) {
      expect(
        createHash("sha256")
          .update(readFileSync(source.localFile))
          .digest("hex"),
      ).toBe(source.sha256);
    }
  });

  it("loads the real skin, keeps authored mapped materials, moves bones and releases assets", async () => {
    // Real GLB structure/animation parse. Image decoding is asserted in Chromium;
    // this Node-only bitmap stub deliberately does not claim to decode PNGs.
    vi.stubGlobal("self", globalThis);
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(async () => ({ width: 2048, height: 2048, close() {} })),
    );
    const nativeFetch = globalThis.fetch;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
        String(input).startsWith("blob:")
          ? nativeFetch(input, init)
          : new Response(new Uint8Array(bytes())),
      ),
    );
    const assets = new AssetManager(),
      pipeline = new EnvironmentAssetPipeline(assets),
      materials = new MaterialLibrary(assets, pipeline);
    const rig = new CharacterVisualRig(assets, pipeline, materials),
      scene = new T.Scene();
    await rig.init(scene);
    expect(rig.isUsingFallbackPrototype).toBe(false);
    expect(rig.skeletonBoneCount).toBe(116);
    const hand = rig.findBoneByName("HandR")!,
      wrist = rig.findBoneByName("J_Bip_R_Hand")!;
    expect(hand.parent).toBe(wrist);
    expect(wrist.scale.x).toBeCloseTo(1, 5);
    const found = new Set<string>();
    rig.rootGroup.traverse((n) => {
      if (n instanceof T.SkinnedMesh) {
        expect(n.skeleton.bones).toHaveLength(116);
        const m = n.material as T.MeshBasicMaterial;
        found.add(m.name);
        if (m.name !== "Outline") {
          expect(m.map).toBeTruthy();
          expect(m.map!.colorSpace).toBe(T.SRGBColorSpace);
          expect(m.isMeshBasicMaterial).toBe(true);
        }
      }
    });
    expect([...found].sort()).toEqual(["Body", "Clothes", "Hair"]);
    // Actual imported-rig socket fit, not an identity-bone fixture.
    const grip = new T.Group();
    hand.add(grip);
    grip.position.set(0.008, -0.013685, 0.002592);
    grip.rotation.set(0.18, Math.PI / 2, 0);
    rig.setSwordCarry(true, grip);
    const upper = rig.findBoneByName("J_Bip_R_UpperArm")!,
      lower = rig.findBoneByName("J_Bip_R_LowerArm")!,
      jointLengths = [lower.position.length(), wrist.position.length()];
    for (const [state, speed] of [
      ["idle", 0],
      ["walk", 2.4],
      ["run", 5.8],
      ["sprint", 8.8],
      ["crouch-idle", 0],
      ["crouch-walk", 1.6],
    ] as const) {
      for (let frame = 0; frame < 120; frame++) {
        rig.syncTransformAndAnimation(0, 0, 0, 0, state, speed, true, 1 / 60);
        rig.rootGroup.updateMatrixWorld(true);
        const center = wrist.worldToLocal(
          grip.getWorldPosition(new T.Vector3()),
        );
        expect(center.distanceTo(new T.Vector3(0, 0.072, -0.015))).toBeLessThan(
          0.0001,
        );
        expect(lower.position.length()).toBeCloseTo(jointLengths[0]!, 6);
        expect(wrist.position.length()).toBeCloseTo(jointLengths[1]!, 6);
        expect(
          upper.getWorldPosition(new T.Vector3()).y -
            lower.getWorldPosition(new T.Vector3()).y,
        ).toBeGreaterThan(0.15);
        for (const name of ["Index", "Middle", "Ring", "Little"]) {
          const knuckle = wrist.worldToLocal(
            rig
              .findBoneByName(`J_Bip_R_${name}1`)!
              .getWorldPosition(new T.Vector3()),
          );
          const tip = wrist.worldToLocal(
            rig
              .findBoneByName(`J_Bip_R_${name}3`)!
              .getWorldPosition(new T.Vector3()),
          );
          expect(tip.z).toBeLessThan(knuckle.z); // curl toward palm, not sideways
          expect(tip.distanceTo(center)).toBeLessThan(0.06);
        }
      }
    }
    rig.setSwordCarry(false);
    // Fully blend out the carry before the raw-clip checks below.
    for (let i = 0; i < 60; i++)
      rig.syncTransformAndAnimation(0, 0, 0, 0, "idle", 0, true, 1 / 60);
    const anim = rig.animationController!;
    const actionsForGaits = (
      anim.mixer as unknown as { _actions: T.AnimationAction[] }
    )._actions;
    // Exact endpoint copies make loop wrapping continuous, even after retargeting.
    for (const action of actionsForGaits.filter((a) =>
      ["Idle", "Walk", "Run", "Sprint", "Airborne", "Swim"].includes(
        a.getClip().name,
      ),
    )) {
      for (const track of action.getClip().tracks) {
        const size = track.getValueSize();
        expect(Array.from(track.values.slice(0, size))).toEqual(
          Array.from(track.values.slice(-size)),
        );
      }
    }
    for (const [state, speed] of [
      ["idle", 0],
      ["walk", 2.4],
      ["run", 5.8],
      ["sprint", 8.8],
      ["jump", 4],
      ["fall", 4],
      ["land", 0],
    ] as const) {
      rig.syncTransformAndAnimation(
        0,
        0,
        0,
        0,
        state,
        speed,
        state !== "jump" && state !== "fall",
        1 / 60,
      );
      expect(anim.currentState).toBe(state);
    }
    rig.rootGroup.updateMatrixWorld(true);
    const before = wrist.getWorldPosition(new T.Vector3());
    expect(anim.playClipOverride(["Attack1"])).toBe(true);
    for (let i = 0; i < 12; i++) anim.syncAndStep("combat", 0, 1 / 60);
    rig.rootGroup.updateMatrixWorld(true);
    expect(
      before.distanceTo(wrist.getWorldPosition(new T.Vector3())),
    ).toBeGreaterThan(0.05);
    anim.clearClipOverride();
    for (let i = 0; i < 30; i++) anim.syncAndStep("idle", 0, 1 / 60);
    const actions = (anim.mixer as unknown as { _actions: T.AnimationAction[] })
      ._actions;
    expect(
      actions.find((a) => a.getClip().name === "Attack1")!.getEffectiveWeight(),
    ).toBe(0);
    expect(anim.activeClipName).toBe("Idle");
    rig.dispose();
    materials.dispose();
    pipeline.dispose();
    expect(assets.getDiagnostics().residentCount).toBe(0);
    expect(scene.children).toHaveLength(0);
  });

  it("retains the articulated fallback when character loading fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("", { status: 404 })),
    );
    const assets = new AssetManager(),
      pipeline = new EnvironmentAssetPipeline(assets),
      materials = new MaterialLibrary(assets, pipeline);
    const rig = new CharacterVisualRig(assets, pipeline, materials);
    await rig.init(new T.Scene());
    expect(rig.isUsingFallbackPrototype).toBe(true);
    expect(rig.animationController?.hasAnimations).toBe(true);
    rig.dispose();
    materials.dispose();
    pipeline.dispose();
    expect(assets.getDiagnostics().residentCount).toBe(0);
  });

  it("does not mount a rig or retain its handle after disposal during an async load", async () => {
    let release!: (r: Response) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            release = resolve;
          }),
      ),
    );
    const assets = new AssetManager(),
      pipeline = new EnvironmentAssetPipeline(assets),
      materials = new MaterialLibrary(assets, pipeline);
    const rig = new CharacterVisualRig(assets, pipeline, materials),
      scene = new T.Scene();
    const pending = rig.init(scene);
    await vi.waitFor(() => expect(release).toBeTypeOf("function"));
    rig.dispose();
    // Use the original texture-free prototype for this lifecycle-only test.
    release(
      new Response(
        new Uint8Array(
          readFileSync("public/assets/models/ar0xia-wayfarer-prototype.glb"),
        ),
      ),
    );
    await pending;
    expect(scene.children).toHaveLength(0);
    expect(rig.animationController).toBeNull();
    materials.dispose();
    pipeline.dispose();
    expect(assets.getDiagnostics().residentCount).toBe(0);
  });
});

describe("smooth animation handoffs", () => {
  const setup = () => {
    const root = new T.Group(),
      hip = new T.Bone();
    hip.name = "Hips";
    root.add(hip);
    const clip = (name: string, duration: number) =>
      new T.AnimationClip(name, duration, [
        new T.VectorKeyframeTrack(
          "Hips.position",
          [0, duration],
          [0, 1, 0, 0, 1, 0],
        ),
      ]);
    return new CharacterAnimationController(root, [
      clip("Idle", 2),
      clip("Walk", 1),
      clip("Run", 0.6),
      clip("Sprint", 0.5),
      clip("Attack1", 0.44),
    ]);
  };
  it("crossfades an explicitly cleared override instead of leaving its final pose at full weight", () => {
    const anim = setup();
    anim.transitionTo("idle");
    anim.playClipOverride(["Attack1"]);
    anim.syncAndStep("combat", 0, 0.2);
    anim.clearClipOverride();
    for (let i = 0; i < 30; i++) anim.syncAndStep("idle", 0, 1 / 60);
    const actions = (anim.mixer as unknown as { _actions: T.AnimationAction[] })
      ._actions;
    expect(
      actions.find((a) => a.getClip().name === "Attack1")!.getEffectiveWeight(),
    ).toBe(0);
    expect(
      actions.find((a) => a.getClip().name === "Idle")!.getEffectiveWeight(),
    ).toBe(1);
    anim.dispose();
  });
  it("preserves normalized gait phase and damps playback-rate changes", () => {
    const anim = setup();
    anim.transitionTo("walk", 2.4);
    anim.syncAndStep("walk", 2.4, 0.25);
    anim.transitionTo("run", 5.8);
    const actions = (anim.mixer as unknown as { _actions: T.AnimationAction[] })
      ._actions;
    const run = actions.find((a) => a.getClip().name === "Run")!;
    expect(run.time / 0.6).toBeCloseTo(0.25, 5);
    anim.syncAndStep("run", 1, 1 / 60);
    expect(run.getEffectiveTimeScale()).toBeGreaterThan(0.68);
    expect(run.getEffectiveTimeScale()).toBeLessThan(1);
    for (let i = 0; i < 60; i++) anim.syncAndStep("run", 1, 1 / 60);
    expect(run.getEffectiveTimeScale()).toBeCloseTo(0.68, 4);
    anim.dispose();
  });
});
