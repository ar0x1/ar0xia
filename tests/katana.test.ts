import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as THREE from 'three/webgpu';
import { AssetManager } from '../src/assets/AssetManager';
import {
  EnvironmentAssetPipeline,
  ENVIRONMENT_ASSET_MANIFEST,
} from '../src/assets/EnvironmentAssetPipeline';
import {
  AETHER_ASTRAL_BLADE_WEAPON,
  AZURE_DRAGON_KATANA_WEAPON,
  WeaponVisualAttachment,
} from '../src/gameplay/combat/WeaponTypes';

const bytes = () =>
  readFileSync('public/assets/models/azure-dragon-katana.glb');
const response = () =>
  new Response(new Uint8Array(bytes()), {
    headers: { 'Content-Type': 'model/gltf-binary' },
  });
describe('Azure Dragon Katana visual replacement', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('ships the exact user-supplied self-contained GLB and preserves combat data', () => {
    const b = bytes();
    expect(b.length).toBe(536460);
    expect(createHash('sha256').update(b).digest('hex')).toBe(
      '1c814a6581c1ccc8b9506a5bdb94bf172959b66afbf115a564483ca26513879c',
    );
    expect(b.toString('utf8', 0, 4)).toBe('glTF');
    const json = JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12)));
    expect(json.buffers.every((v: { uri?: string }) => !v.uri)).toBe(true);
    expect(json.images).toBeUndefined();
    const weapon = AZURE_DRAGON_KATANA_WEAPON;
    expect(weapon.modelUrl).toBe(
      ENVIRONMENT_ASSET_MANIFEST.models.azureDragonKatana.url,
    );
    expect(weapon.lightCombo).toBe(AETHER_ASTRAL_BLADE_WEAPON.lightCombo);
    expect(weapon.heavyAttack).toBe(AETHER_ASTRAL_BLADE_WEAPON.heavyAttack);
    expect(weapon.baseAttackPower).toBe(
      AETHER_ASTRAL_BLADE_WEAPON.baseAttackPower,
    );
    expect(weapon.postComboCooldownSec).toBe(
      AETHER_ASTRAL_BLADE_WEAPON.postComboCooldownSec,
    );
  });
  it('parses the real GLB, retains PBR materials, fits the upper grip and releases shared resources', async () => {
    const fetch = vi.fn(async () => response());
    vi.stubGlobal('fetch', fetch);
    const assets = new AssetManager(),
      pipeline = new EnvironmentAssetPipeline(assets);
    const attachment = new WeaponVisualAttachment(assets, pipeline),
      hand = new THREE.Bone();
    hand.name = 'HandR';
    const fallback = new THREE.MeshBasicMaterial();
    await attachment.equipToSocket(AZURE_DRAGON_KATANA_WEAPON, hand, fallback);
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('azure-dragon-katana.glb'),
      expect.anything(),
    );
    expect(hand.children).toContain(attachment.socketGroup);
    expect(
      attachment.socketGroup.getObjectByName('ProceduralFallbackWeaponBlade'),
    ).toBeUndefined();
    const model = attachment.socketGroup.children[0]!;
    const names = new Set<string>();
    let meshes = 0;
    model.traverse((n) => {
      if (n instanceof THREE.Mesh) {
        meshes++;
        expect(n.material).not.toBe(fallback);
        names.add((n.material as THREE.Material).name);
      }
    });
    expect(meshes).toBe(147);
    expect(names.has('01_Moonsteel_Blue_Titanium')).toBe(true);
    expect(names.has('03_Deep_Ocean_Enamel')).toBe(true);
    model.updateMatrix();
    const grip = new THREE.Vector3(0, -0.11, 0).applyMatrix4(model.matrix);
    expect(grip.length()).toBeLessThan(1e-8);
    const forward = new THREE.Vector3(0, 1, 0).transformDirection(model.matrix);
    expect(forward.z).toBeCloseTo(1);
    expect(model.scale.x).toBe(0.85);
    attachment.dispose();
    expect(hand.children).toHaveLength(0);
    expect(assets.getDiagnostics().residentCount).toBe(0);
    pipeline.dispose();
    fallback.dispose();
  });
  it('retains the existing procedural fallback when the model cannot be loaded', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('missing', { status: 404 })),
    );
    const assets = new AssetManager(),
      pipeline = new EnvironmentAssetPipeline(assets);
    const attachment = new WeaponVisualAttachment(assets, pipeline),
      hand = new THREE.Bone(),
      material = new THREE.MeshBasicMaterial();
    await attachment.equipToSocket(AZURE_DRAGON_KATANA_WEAPON, hand, material);
    expect(
      attachment.socketGroup.getObjectByName('ProceduralFallbackWeaponBlade'),
    ).toBeDefined();
    attachment.dispose();
    expect(assets.getDiagnostics().residentCount).toBe(0);
    pipeline.dispose();
    material.dispose();
  });
  it('does not attach or leak an imported GLB if disposed while loading', async () => {
    let resolve!: (r: Response) => void;
    vi.stubGlobal(
      'fetch',
      vi.fn(
        () =>
          new Promise<Response>((r) => {
            resolve = r;
          }),
      ),
    );
    const assets = new AssetManager(),
      pipeline = new EnvironmentAssetPipeline(assets);
    const attachment = new WeaponVisualAttachment(assets, pipeline),
      hand = new THREE.Bone(),
      material = new THREE.MeshBasicMaterial();
    const loading = attachment.equipToSocket(
      AZURE_DRAGON_KATANA_WEAPON,
      hand,
      material,
    );
    await vi.waitFor(() => expect(resolve).toBeTypeOf('function'));
    attachment.dispose();
    resolve(response());
    await loading;
    expect(hand.children).toHaveLength(0);
    expect(attachment.socketGroup.children).toHaveLength(0);
    expect(assets.getDiagnostics().residentCount).toBe(0);
    pipeline.dispose();
    material.dispose();
  });
});
