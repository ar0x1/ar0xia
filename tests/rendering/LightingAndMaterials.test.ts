import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { AssetManager } from '../../src/assets/AssetManager';
import { EnvironmentAssetPipeline } from '../../src/assets/EnvironmentAssetPipeline';
import { GRAPHICS_PRESETS, LIGHTING_MOODS } from '../../src/config/EngineConfig';
import type { EngineEventMap } from '../../src/core/EngineEvents';
import { EventBus } from '../../src/core/EventBus';
import { RuntimeErrorReporter } from '../../src/core/RuntimeErrorReporter';
import { LightingAndAtmosphereSystem } from '../../src/rendering/LightingAndAtmosphereSystem';
import { MaterialLibrary } from '../../src/rendering/MaterialLibrary';
import { createStylizedWaterMaterial } from '../../src/rendering/WaterMaterial';

describe('LightingAndAtmosphereSystem, MaterialLibrary & WaterMaterial (M2)', () => {
  it('configures lights, shadow camera, environment probe, TSL fogNode, and mood transitions', () => {
    const bus = new EventBus<EngineEventMap>();
    const assets = new AssetManager(bus);
    const scene = new THREE.Scene();

    const lighting = new LightingAndAtmosphereSystem(
      scene,
      assets,
      GRAPHICS_PRESETS.high,
      LIGHTING_MOODS.morning,
    );
    lighting.init();

    expect(scene.environment).not.toBeNull();
    expect(scene.fogNode).not.toBeNull();
    expect(lighting.directionalSunLight.castShadow).toBe(true);
    expect(lighting.directionalSunLight.shadow.mapSize.x).toBe(2048);

    const morningSunPos = lighting.directionalSunLight.position.clone();
    lighting.applyLightingMood(LIGHTING_MOODS['golden-hour']);
    expect(lighting.directionalSunLight.position.equals(morningSunPos)).toBe(false);

    lighting.applyGraphicsPreset(GRAPHICS_PRESETS.low);
    expect(lighting.directionalSunLight.castShadow).toBe(false);

    lighting.dispose();
    expect(scene.environment).toBeNull();
    expect(scene.fogNode).toBeNull();
    expect(assets.getDiagnostics().residentCount).toBe(0);
  });

  it('creates reusable TSL anime materials, procedural stone texture, and water shader with clean disposal', () => {
    const bus = new EventBus<EngineEventMap>();
    const errors = new RuntimeErrorReporter(bus);
    const assets = new AssetManager(bus);
    const pipeline = new EnvironmentAssetPipeline(assets, bus, errors);
    const library = new MaterialLibrary(assets, pipeline);

    library.initSharedTextures(8);
    const terrainMat = library.createStylizedTerrainMaterial();
    const stoneMat = library.createStylizedAnimeStoneMaterial();
    const crystalMat = library.createResonanceCrystalMaterial();
    const rockMat = library.createStylizedRockMaterial();
    const mountainMat = library.createDistantMountainMaterial();
    const pbrMat = library.createStandardPbrMaterial({
      id: 'm2:test-pbr',
      baseColorHex: 0xcbd5e1,
      roughness: 0.4,
      metalness: 0.2,
    });

    expect(terrainMat.colorNode).toBeDefined();
    expect(stoneMat.colorNode).toBeDefined();
    expect(crystalMat.emissiveNode).toBeDefined();
    expect(rockMat.colorNode).toBeDefined();
    expect(mountainMat.colorNode).toBeDefined();
    expect(pbrMat.roughness).toBe(0.4);

    const water = createStylizedWaterMaterial(assets, {
      id: 'm2:test-water',
      waveDetail: 'high',
    });
    expect(water.material.positionNode).toBeDefined();
    expect(water.material.normalNode).toBeDefined();
    water.setWaveDetail('low');
    water.setColors(0x2ca9c9, 0x0a2f5c);

    expect(assets.getDiagnostics().residentCount).toBe(8);

    water.handle.release();
    library.dispose();
    pipeline.dispose();

    expect(assets.getDiagnostics().residentCount).toBe(0);
    expect(assets.getDiagnostics().accountedBytes).toBe(0);
  });
});
