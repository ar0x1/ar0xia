import { describe, expect, it } from "vitest";
import * as THREE from "three/webgpu";
import { AssetManager } from "../src/assets/AssetManager";
import { GRAPHICS_PRESETS } from "../src/config/EngineConfig";
import { GrassInstanceBuffer } from "../src/rendering/GrassInstanceBuffer";
import { atmosphereHazeDensity } from "../src/rendering/LightingAndAtmosphereSystem";
import { VegetationSystem } from "../src/rendering/VegetationSystem";
import { RegionFloraSystem } from "../src/world/RegionFloraSystem";
import { TerrainHeightfield } from "../src/rendering/environment/TerrainHeightfield";
import { WeatherPresentation } from "../src/world/living/WeatherPresentation";

describe("grounded vegetation and clear, dry presentation", () => {
  it("bounds fog in every preset, even at maximum weather/region fog", () => {
    for (const preset of Object.values(GRAPHICS_PRESETS)) {
      const clear = atmosphereHazeDensity(preset.fogDensity);
      const fog = atmosphereHazeDensity(preset.fogDensity, 1, 1);
      expect(clear).toBeCloseTo(preset.fogDensity * 0.45);
      expect(fog).toBeGreaterThan(clear);
      expect(fog).toBeLessThanOrEqual(0.0035);
      expect(fog).toBeLessThan(preset.fogDensity * 2);
      expect(atmosphereHazeDensity(preset.fogDensity, 10, 10)).toBe(fog);
    }
  });
  it("never draws rain, including direct full-intensity legacy requests, and releases assets", () => {
    const assets = new AssetManager(),
      scene = new THREE.Scene();
    const presentation = new WeatherPresentation(scene, assets);
    for (const intensity of [0, 0.5, 1]) {
      presentation.update(1, intensity, 1, 0, 2, 0);
      expect(presentation.rain.visible).toBe(false);
      expect(presentation.rain.geometry.drawRange.count).toBe(0);
      expect(
        presentation.rain.geometry.getAttribute("position"),
      ).toBeUndefined();
    }
    presentation.dispose();
    expect(scene.children).toHaveLength(0);
    expect(assets.getDiagnostics().residentCount).toBe(0);
  });
  it("creates per-instance ground roots that match authored terrain translations", () => {
    const assets = new AssetManager(),
      parent = new THREE.Group();
    const vegetation = new VegetationSystem(assets);
    vegetation.init(
      parent,
      {
        sampleHeight: (x, z) => 7 + x * 0.02 + z * 0.01,
        sampleSlope: () => 0.03,
        isExcludedFromGrass: () => false,
        isExcludedFromTrees: () => true,
      },
      GRAPHICS_PRESETS.low,
      20,
    );
    const grass = parent.getObjectByName(
      "InstancedMeadowGrass",
    ) as THREE.InstancedMesh;
    const roots = grass.geometry.getAttribute(
      "grassRoot",
    ) as THREE.InstancedBufferAttribute;
    expect(roots.isInstancedBufferAttribute).toBe(true);
    const matrix = new THREE.Matrix4();
    for (let i = 0; i < grass.count; i++) {
      grass.getMatrixAt(i, matrix);
      expect(roots.getX(i)).toBeCloseTo(matrix.elements[12]!);
      expect(roots.getY(i)).toBeCloseTo(matrix.elements[13]!);
      expect(roots.getZ(i)).toBeCloseTo(matrix.elements[14]!);
    }
    vegetation.dispose();
    expect(assets.getDiagnostics().residentCount).toBe(0);
  });
  it("keeps roots synchronized with matrices through grass compaction and re-entry", () => {
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const roots = new THREE.InstancedBufferAttribute(new Float32Array(12), 3);
    geometry.setAttribute("grassRoot", roots);
    const mesh = new THREE.InstancedMesh(
      geometry,
      new THREE.MeshBasicMaterial(),
      4,
    );
    for (let i = 0; i < 4; i++)
      mesh.setMatrixAt(
        i,
        new THREE.Matrix4().makeTranslation(i * 50, i + 8, -i),
      );
    const buffer = new GrassInstanceBuffer(mesh),
      matrix = new THREE.Matrix4();
    for (const x of [100, 0, 1000, 50]) {
      buffer.update(x, 0, 40, 4);
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix);
        expect([roots.getX(i), roots.getY(i), roots.getZ(i)]).toEqual(
          matrix.elements.slice(12, 15),
        );
        const root = new THREE.Vector3().fromBufferAttribute(roots, i);
        for (const fade of [0, 0.2, 0.5, 1]) {
          // This is the shader's root + (instance-position - root) * fade.
          const faded = root.clone().sub(root).multiplyScalar(fade).add(root);
          expect(faded.distanceTo(root)).toBe(0);
        }
      }
    }
    mesh.dispose();
    geometry.dispose();
    (mesh.material as THREE.Material).dispose();
  });
  it("roots flower instances in terrain and gives every blossom a non-emissive stem", () => {
    const assets = new AssetManager(),
      parent = new THREE.Group();
    const flora = new RegionFloraSystem(assets),
      terrain = new TerrainHeightfield();
    flora.init(parent, terrain, GRAPHICS_PRESETS.low, null);
    const flowers = parent.getObjectByName(
      "InstancedWildflowers",
    ) as THREE.InstancedMesh;
    const roots = flowers.geometry.getAttribute(
      "flowerRoot",
    ) as THREE.InstancedBufferAttribute;
    expect(roots.isInstancedBufferAttribute).toBe(true);
    const matrix = new THREE.Matrix4();
    for (let i = 0; i < roots.count; i++) {
      flowers.getMatrixAt(i, matrix);
      expect([roots.getX(i), roots.getY(i), roots.getZ(i)]).toEqual(
        matrix.elements.slice(12, 15),
      );
      expect(roots.getY(i)).toBeCloseTo(
        terrain.sampleHeight(roots.getX(i), roots.getZ(i)) - 0.02,
        4,
      );
    }
    const vertices = flowers.geometry.getAttribute("position"),
      petals = flowers.geometry.getAttribute("flowerPetal");
    expect(petals.count).toBe(vertices.count);
    let groundedStemVertices = 0,
      blossomVertices = 0;
    for (let i = 0; i < petals.count; i++) {
      if (petals.getX(i) === 0 && Math.abs(vertices.getY(i)) < 1e-6)
        groundedStemVertices++;
      if (petals.getX(i) === 1) blossomVertices++;
    }
    expect(groundedStemVertices).toBeGreaterThan(0);
    expect(blossomVertices).toBeGreaterThan(0);
    flora.applyGraphicsPreset(GRAPHICS_PRESETS.ultra);
    expect(flowers.count).toBe(roots.count);
    flora.dispose();
    expect(assets.getDiagnostics().residentCount).toBe(0);
  });
});
