import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import * as T from "three/webgpu";
import { AssetManager } from "../src/assets/AssetManager";
import { EnvironmentAssetPipeline } from "../src/assets/EnvironmentAssetPipeline";
import { ImportedSceneryKit } from "../src/world/ImportedSceneryKit";
import { TerrainHeightfield } from "../src/rendering/environment/TerrainHeightfield";
import {
  AETHER_ASTRAL_BLADE_WEAPON,
  DARK_NIGHT_SAMURAI_WEAPON,
  WeaponVisualAttachment,
} from "../src/gameplay/combat/WeaponTypes";
const parse = (b: Buffer) =>
  JSON.parse(b.toString("utf8", 20, 20 + b.readUInt32LE(12)));
const bytes = () => readFileSync("public/assets/models/dark-night-samurai.glb");
afterEach(() => vi.unstubAllGlobals());
function mockImages() {
  vi.stubGlobal("self", globalThis);
  vi.stubGlobal(
    "createImageBitmap",
    vi.fn(async () => ({ width: 512, height: 512, close() {} })),
  );
}
describe("Textured sword and scenery rendering budgets", () => {
  it("ships embedded sword maps, a normalized grip, and unchanged combat archetype/save identity", () => {
    const b = bytes(),
      j = parse(b),
      p = JSON.parse(
        readFileSync(
          "public/assets/models/dark-night-samurai.source.json",
          "utf8",
        ),
      );
    expect(createHash("sha256").update(b).digest("hex")).toBe(p.runtimeSha256);
    expect(
      createHash("sha256").update(readFileSync(p.sourceFile)).digest("hex"),
    ).toBe(p.sourceSha256);
    expect(j.meshes).toHaveLength(5);
    expect(j.images).toHaveLength(5);
    expect(j.textures).toHaveLength(5);
    expect(
      j.images.every(
        (i: { bufferView?: number; uri?: string }) =>
          i.bufferView !== undefined && !i.uri,
      ),
    ).toBe(true);
    for (const material of j.materials)
      expect(material.pbrMetallicRoughness.baseColorTexture).toBeDefined();
    expect(DARK_NIGHT_SAMURAI_WEAPON.lightCombo).toBe(
      AETHER_ASTRAL_BLADE_WEAPON.lightCombo,
    );
    expect(DARK_NIGHT_SAMURAI_WEAPON.heavyAttack).toBe(
      AETHER_ASTRAL_BLADE_WEAPON.heavyAttack,
    );
    expect(DARK_NIGHT_SAMURAI_WEAPON.baseAttackPower).toBe(
      AETHER_ASTRAL_BLADE_WEAPON.baseAttackPower,
    );
    for (const s of p.conversion.surfaces)
      expect(Math.max(...s.map)).toBeLessThanOrEqual(512);
  });
  it("equips only the new textured model, maps the grip origin/+Y blade to the socket +Z and across palm +X with the anatomical grip fit, and disposes on re-equip", async () => {
    mockImages();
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
      attachment = new WeaponVisualAttachment(assets, pipeline),
      hand = new T.Bone(),
      fallback = new T.MeshBasicMaterial();
    hand.name = "HandR";
    await attachment.equipToSocket(DARK_NIGHT_SAMURAI_WEAPON, hand, fallback);
    expect(hand.children).toHaveLength(1);
    const model = attachment.socketGroup.children[0]!;
    expect(model.name).toBe("EquippedWeapon_wpn:dark-night-samurai");
    model.updateMatrix();
    expect(new T.Vector3().applyMatrix4(model.matrix).length()).toBe(0);
    expect(
      new T.Vector3(0, 1, 0).transformDirection(model.matrix).z,
    ).toBeCloseTo(1);
    // Legacy normalized HandR socket fixture, not an identity bone: model-only axis
    // checks previously missed a blade passing through the palm normal.
    hand.position.set(0, 0.105, -0.03);
    hand.rotation.set(-0.18, 0, 0);
    hand.updateMatrixWorld(true);
    const axis = new T.Vector3(0, 1, 0).transformDirection(model.matrixWorld);
    expect(axis.x).toBeCloseTo(1);
    expect(Math.abs(axis.z)).toBeLessThan(1e-6);
    const center = new T.Vector3().applyMatrix4(model.matrixWorld);
    expect(center.x).toBeCloseTo(0.008, 4);
    expect(center.y).toBeCloseTo(0.092, 4);
    expect(center.z).toBeCloseTo(-0.025, 4);
    let meshes = 0;
    model.traverse((n) => {
      if (n instanceof T.Mesh) {
        meshes++;
        expect((n.material as T.MeshStandardMaterial).map).toBeTruthy();
        expect(n.material).not.toBe(fallback);
      }
    });
    expect(meshes).toBe(5);
    let disposed = 0;
    model.traverse((n) => n.addEventListener("dispose", () => disposed++));
    await attachment.equipToSocket(DARK_NIGHT_SAMURAI_WEAPON, hand, fallback);
    expect(disposed).toBeGreaterThanOrEqual(5);
    expect(attachment.socketGroup.children).toHaveLength(1);
    attachment.dispose();
    pipeline.dispose();
    fallback.dispose();
    expect(assets.getDiagnostics().residentCount).toBe(0);
  });
  it("caps expensive source foliage and embeds one texture atlas without a white emissive wash", () => {
    const j = parse(readFileSync("public/assets/models/scenery-kit.glb")),
      p = JSON.parse(
        readFileSync("public/assets/models/scenery-kit.source.json", "utf8"),
      );
    expect(j.images).toHaveLength(1);
    expect(j.materials[0].pbrMetallicRoughness.baseColorTexture).toBeDefined();
    expect(j.materials[0].emissiveFactor ?? [0, 0, 0]).toEqual([0, 0, 0]);
    const flower = p.models.find(
      (m: { id: string }) => m.id === "meadowFlower",
    );
    expect(flower.sourceTriangles).toBe(12285);
    expect(flower.triangles).toBeLessThanOrEqual(180);
    for (const m of p.models) {
      expect(m.triangles).toBeLessThanOrEqual(
        m.id.endsWith("_LOD") ? 320 : 1500,
      );
      expect(m.triangles).toBeLessThanOrEqual(m.sourceTriangles);
    }
  });
  it("compacts nearby instances into exclusive LODs, skips stationary uploads and unregisters streamed buffers", async () => {
    mockImages();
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
      kit = new ImportedSceneryKit(),
      parent = new T.Group();
    await kit.init(pipeline);
    const root = kit.mount(
      parent,
      new TerrainHeightfield(),
      [-288, -288, 288, 288],
      null,
      [],
      "low",
    );
    kit.updateFocus(-24, 52);
    let submitted = 0,
      all = 0,
      triangles = 0;
    const treePositions = new Set<string>(),
      versions: number[] = [];
    root.traverse((n) => {
      if (
        !(n instanceof T.InstancedMesh) ||
        !n.name.startsWith("ImportedScenery_")
      )
        return;
      submitted += n.count;
      if (!n.userData.farLod) all += n.userData.fullCount;
      triangles += (n.geometry.index!.count / 3) * n.count;
      versions.push(n.instanceMatrix.version);
      if (n.userData.kind === "tree")
        for (let i = 0; i < n.count; i++) {
          const m = new T.Matrix4();
          n.getMatrixAt(i, m);
          const p = new T.Vector3().setFromMatrixPosition(m),
            key = `${p.x}:${p.z}`;
          expect(treePositions.has(key)).toBe(false);
          treePositions.add(key);
        }
    });
    expect(submitted).toBeLessThan(all * 0.3);
    expect(triangles).toBeLessThan(100000);
    kit.updateFocus(-23, 52);
    const stationary: number[] = [];
    root.traverse((n) => {
      if (n instanceof T.InstancedMesh && n.name.startsWith("ImportedScenery_"))
        stationary.push(n.instanceMatrix.version);
    });
    expect(stationary).toEqual(versions);
    kit.updateFocus(10000, 10000);
    root.traverse((n) => {
      if (n instanceof T.InstancedMesh && n.name.startsWith("ImportedScenery_"))
        expect(n.count).toBe(0);
    });
    kit.updateFocus(-24, 52);
    kit.releaseMount(parent);
    const counts = root.children.map((n) => (n as T.InstancedMesh).count);
    kit.updateFocus(10000, 10000);
    expect(root.children.map((n) => (n as T.InstancedMesh).count)).toEqual(
      counts,
    );
    root.traverse((n) => {
      if (n instanceof T.InstancedMesh) n.dispose();
    });
    root.removeFromParent();
    kit.dispose();
    pipeline.dispose();
    expect(assets.getDiagnostics().residentCount).toBe(0);
  });
});
