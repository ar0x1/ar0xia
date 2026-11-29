import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { AssetManager } from '../../src/assets/AssetManager';
import { GRAPHICS_PRESETS } from '../../src/config/EngineConfig';
import type { EngineEventMap } from '../../src/core/EngineEvents';
import { EventBus } from '../../src/core/EventBus';
import { TerrainHeightfield } from '../../src/rendering/environment/TerrainHeightfield';
import { VegetationSystem } from '../../src/rendering/VegetationSystem';

describe('TerrainHeightfield & VegetationSystem (M2)', () => {
  it('carves river channel below water level and flattens hilltop sanctuary terrace', () => {
    const hf = new TerrainHeightfield();

    // River center across multiple Z coordinates must sit below WATER_LEVEL_Y
    for (const z of [-60, -15, 0, 20, 75]) {
      const riverX = hf.RiverCenterX(z);
      const bedY = hf.sampleHeight(riverX, z);
      expect(bedY).toBeLessThan(TerrainHeightfield.WATER_LEVEL_Y - 0.5);
      expect(hf.isExcludedFromGrass(riverX, z, bedY)).toBe(true);
      expect(hf.isExcludedFromTrees(riverX, z, bedY)).toBe(true);
    }

    // Sanctuary hilltop terrace at (-24, -18) must be flat and excluded from foliage
    const sanc = TerrainHeightfield.SANCTUARY_POS;
    const centerH = hf.sampleHeight(sanc.x, sanc.z);
    expect(centerH).toBeCloseTo(sanc.y, 1);
    expect(hf.sampleSlope(sanc.x, sanc.z)).toBeLessThan(0.02);
    expect(hf.isExcludedFromGrass(sanc.x, sanc.z, centerH)).toBe(true);
    expect(hf.isExcludedFromTrees(sanc.x, sanc.z, centerH)).toBe(true);
  });

  it('scales InstancedMesh grass and tree counts across quality presets and disposes cleanly', () => {
    const bus = new EventBus<EngineEventMap>();
    const assets = new AssetManager(bus);
    const parent = new THREE.Group();
    const hf = new TerrainHeightfield();
    const veg = new VegetationSystem(assets);

    veg.init(parent, hf, GRAPHICS_PRESETS.high, 2000, 60);
    const highStats = veg.getStats();
    expect(highStats.activeGrassInstances).toBeGreaterThan(1500);
    expect(highStats.activeTreeInstances).toBeGreaterThan(30);

    // Scale down to Low preset in O(1)
    veg.applyGraphicsPreset(GRAPHICS_PRESETS.low);
    const lowStats = veg.getStats();
    expect(lowStats.activeGrassInstances).toBeLessThanOrEqual(
      GRAPHICS_PRESETS.low.grassInstanceCount,
    );
    expect(lowStats.activeTreeInstances).toBeLessThanOrEqual(
      GRAPHICS_PRESETS.low.treeInstanceCount,
    );

    // Scale up to Ultra preset
    veg.applyGraphicsPreset(GRAPHICS_PRESETS.ultra);
    expect(veg.getStats().activeGrassInstances).toBeGreaterThanOrEqual(
      highStats.activeGrassInstances,
    );

    expect(assets.getDiagnostics().residentCount).toBe(6);
    veg.dispose();
    expect(assets.getDiagnostics().residentCount).toBe(0);
    expect(assets.getDiagnostics().accountedBytes).toBe(0);
  });
});
