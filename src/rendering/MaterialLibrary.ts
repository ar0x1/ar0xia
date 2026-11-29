import {
  cameraPosition,
  clamp,
  color,
  cos,
  dot,
  float,
  max,
  mix,
  normalWorld,
  normalize,
  positionWorld,
  pow,
  sin,
  smoothstep,
  texture,
  time,
  uniform,
  uv,
  vec2,
  vertexColor,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { AssetHandle, AssetManager } from '../assets/AssetManager';
import type { EnvironmentAssetPipeline } from '../assets/EnvironmentAssetPipeline';
import { TerrainHeightfield } from './environment/TerrainHeightfield';

export interface StandardPbrPresetOptions {
  readonly id: string;
  readonly baseColorHex: number;
  readonly roughness?: number;
  readonly metalness?: number;
  readonly map?: THREE.Texture | null;
  readonly emissiveHex?: number;
  readonly emissiveIntensity?: number;
}

/**
 * M2–M4 Reusable Material & TSL Shader Library.
 *
 * Provides clean, parameterized Stylized Anime and Stylized-PBR presets compiled
 * through TSL so WebGPU (WGSL) and WebGL2 (GLSL ES 3.00) share one shader codebase.
 */
export class MaterialLibrary {
  private readonly handles: AssetHandle<unknown>[] = [];
  private readonly worldWetness = uniform(0);
  private readonly settlementGlow = uniform(1);
  public setWorldConditions(wetness: number, daylight: number): void { this.worldWetness.value = wetness; this.settlementGlow.value = 0.15 + (1 - daylight) * 1.85; }
  private stoneGrainTex: THREE.DataTexture | null = null;
  private biomeSplatTex: THREE.DataTexture | null = null;

  public constructor(
    private readonly assetManager: AssetManager,
    private readonly assetPipeline: EnvironmentAssetPipeline,
  ) {}

  public initSharedTextures(anisotropy: number): void {
    if (this.stoneGrainTex) return;

    const size = 128;
    const pixels = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const hashA = fractDeterministic(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453);
        const strata = Math.sin((y / size) * Math.PI * 8 + hashA * 0.65) * 0.5 + 0.5;
        const blockSeam =
          y % 32 === 0 || (x + Math.floor(y / 32) * 48) % 64 === 0 ? 0.78 : 1.0;
        const shade = Math.round((206 + strata * 28 + hashA * 18) * blockSeam);
        const idx = (y * size + x) * 4;
        pixels[idx] = Math.min(255, shade);
        pixels[idx + 1] = Math.min(255, Math.round(shade * 1.01));
        pixels[idx + 2] = Math.min(255, Math.round(shade * 0.99));
        pixels[idx + 3] = 255;
      }
    }

    const handle = this.assetPipeline.registerProceduralTexture(
      'm2:tex:carved-stone-grain',
      size,
      size,
      pixels,
      {
        colorSpace: THREE.SRGBColorSpace,
        anisotropy,
        repeatX: 2,
        repeatY: 2,
      },
    );
    this.handles.push(handle);
    this.stoneGrainTex = handle.data;
  }

  /**
   * Bakes a 256×256 RGBA Region Biome & Pathway Splat texture over the 576m × 576m basin:
   * - R: Exploration Pathway mask (dirt trails & flagstone roads)
   * - G: Whisperwood Forest loam & mossy floor weight
   * - B: Paved Courtyard / Village Cobblestone / Helios Alloy Plaza mask
   * - A: Crownpeak Highland alpine lichen / waterfall mist zone mask
   */
  public initRegionBiomeSplat(heightfield: TerrainHeightfield): void {
    if (this.biomeSplatTex) return;

    const size = 256;
    const halfExt = TerrainHeightfield.HALF_EXTENT_M;
    const span = TerrainHeightfield.PLAYABLE_SIZE_M;
    const pixels = new Uint8Array(size * size * 4);

    for (let iy = 0; iy < size; iy += 1) {
      const z = -halfExt + ((iy + 0.5) / size) * span;
      for (let ix = 0; ix < size; ix += 1) {
        const x = -halfExt + ((ix + 0.5) / size) * span;

        const pathInfo = heightfield.samplePathInfo(x, z);
        const forestW = heightfield.sampleForestWeight(x, z);

        // Plaza / Village / Ruin / Tech Mesa stone & alloy paving weight
        const dHamlet = Math.hypot(
          x - TerrainHeightfield.HAMLET_PLAZA_POS.x,
          z - TerrainHeightfield.HAMLET_PLAZA_POS.z,
        );
        const hamletPave = 1.0 - smoothstepCpu(10.0, 22.0, dHamlet);

        const dHelios = Math.hypot(
          x - (TerrainHeightfield.HELIOS_SPIRE_POS.x - 3.0),
          z - (TerrainHeightfield.HELIOS_SPIRE_POS.z + 2.0),
        );
        const heliosPave = 1.0 - smoothstepCpu(13.0, 21.0, dHelios);

        const dUpperRuin = Math.hypot(
          x - TerrainHeightfield.UPPER_RUINS_POS.x,
          z - TerrainHeightfield.UPPER_RUINS_POS.z,
        );
        const ruinPave =
          (1.0 - smoothstepCpu(8.0, 15.0, dUpperRuin)) * 0.85 +
          (1.0 -
            smoothstepCpu(
              4.5,
              9.5,
              Math.hypot(
                x - TerrainHeightfield.SANCTUARY_POS.x,
                z - TerrainHeightfield.SANCTUARY_POS.z,
              ),
            )) *
            0.85;

        const plazaWeight = Math.min(1.0, Math.max(hamletPave, heliosPave, ruinPave));
        const flagstoneBoost = pathInfo.style !== 'dirt-trail' ? pathInfo.blend * 0.55 : 0;

        const dPeak = Math.hypot(
          x - TerrainHeightfield.CROWNPEAK_SUMMIT_POS.x,
          z - TerrainHeightfield.CROWNPEAK_SUMMIT_POS.z,
        );
        const alpineWeight = 1.0 - smoothstepCpu(24.0, 68.0, dPeak);

        const idx = (iy * size + ix) * 4;
        pixels[idx] = Math.round(Math.min(1, pathInfo.blend) * 255);
        pixels[idx + 1] = Math.round(Math.min(1, forestW) * 255);
        pixels[idx + 2] = Math.round(Math.min(1, Math.max(plazaWeight, flagstoneBoost)) * 255);
        pixels[idx + 3] = Math.round(Math.min(1, alpineWeight) * 255);
      }
    }

    const tex = new THREE.DataTexture(pixels, size, size, THREE.RGBAFormat);
    tex.colorSpace = THREE.NoColorSpace;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.needsUpdate = true;

    this.handles.push(
      this.assetManager.registerImmediate('m4:tex:region-biome-splat', 'texture', tex, {
        bytes: pixels.byteLength,
        dispose: (t) => t.dispose(),
      }),
    );
    this.biomeSplatTex = tex;
  }

  /**
   * Multi-biome painterly anime terrain shader (M2–M4):
   * Blends emerald meadow, sunlit clover patches, Whisperwood forest moss/loam,
   * handcrafted dirt & flagstone pathways, village/ruin stone plazas, wet riverbed sand,
   * Crownpeak alpine highland grass, stratified slate cliffs, and drifting cloud shadows.
   */
  public createStylizedTerrainMaterial(
    id: string = 'm2:mat:anime-terrain',
  ): THREE.MeshStandardNodeMaterial {
    const wx = positionWorld.x;
    const wy = positionWorld.y;
    const wz = positionWorld.z;

    const patchNoise = sin(wx.mul(0.085).add(cos(wz.mul(0.075))))
      .mul(cos(wz.mul(0.095).sub(wx.mul(0.05))))
      .mul(0.5)
      .add(0.5);

    const fineGrain = sin(wx.mul(0.75).add(wz.mul(0.62))).mul(0.5).add(0.5);

    const cloudDriftX = wx.mul(0.022).add(time.mul(0.042));
    const cloudDriftZ = wz.mul(0.019).sub(time.mul(0.03));
    const cloudShadowMask = smoothstep(
      float(0.34),
      float(0.78),
      sin(cloudDriftX.add(sin(cloudDriftZ))).mul(0.5).add(0.5),
    );

    const lushEmerald = color(0x49a653);
    const sunlitClover = color(0x7ec954);
    const forestMossFloor = color(0x2e6e44);
    const forestLoam = color(0x4c5d3f);
    const highlandSage = color(0x6cae5c);
    const alpineGoldGrass = color(0x8fa85a);
    const warmDirtTrail = color(0xb39774);
    const wornFlagstone = color(0xc6c8bf);
    const riverSand = color(0xb7b197);
    const wetRiverbed = color(0x526b73);
    const cliffStone = color(0x5b697d);
    const cliffDeep = color(0x414d61);

    let grassBiome = mix(
      lushEmerald,
      sunlitClover,
      smoothstep(float(0.32), float(0.76), patchNoise),
    );
    grassBiome = mix(grassBiome, highlandSage, smoothstep(float(5.5), float(15.5), wy));
    grassBiome = mix(grassBiome, alpineGoldGrass, smoothstep(float(16.0), float(25.0), wy));

    // Apply 576m × 576m Region Biome & Pathway Splat when initialized
    let pathRoughnessMod = float(0.0).mul(1.0);
    if (this.biomeSplatTex) {
      const splatUv = vec2(
        wx.add(TerrainHeightfield.HALF_EXTENT_M).div(TerrainHeightfield.PLAYABLE_SIZE_M),
        wz.add(TerrainHeightfield.HALF_EXTENT_M).div(TerrainHeightfield.PLAYABLE_SIZE_M),
      );
      const splat = texture(this.biomeSplatTex, clamp(splatUv, 0.002, 0.998));

      // Whisperwood Forest moss & dappled leaf-loam floor (G channel)
      const forestTone = mix(forestMossFloor, forestLoam, smoothstep(float(0.45), float(0.85), patchNoise));
      grassBiome = mix(grassBiome, forestTone, splat.g.mul(0.82));

      // Paved village/ruin/mesa cobblestone & carved stone (B channel)
      const cobbleTone = wornFlagstone.mul(fineGrain.mul(0.12).add(0.92));
      grassBiome = mix(grassBiome, cobbleTone, splat.b.mul(0.78));

      // Handcrafted dirt trails & flagstone pathways (R channel)
      const pathSurface = mix(
        warmDirtTrail.mul(fineGrain.mul(0.1).add(0.94)),
        cobbleTone,
        splat.b,
      );
      grassBiome = mix(grassBiome, pathSurface, splat.r.mul(0.88));
      pathRoughnessMod = max(splat.r, splat.b).mul(0.14);
    }

    // Riverbank & underwater bed transition around lower valley water level (y = -0.18m)
    const lowerRiverZone = smoothstep(float(-150.0), float(-144.0), wz);
    const shoreBlend = smoothstep(float(0.72), float(-0.05), wy).mul(lowerRiverZone);
    const deepBedBlend = smoothstep(float(-0.2), float(-1.25), wy);
    const bankColor = mix(riverSand, wetRiverbed, deepBedBlend);
    const groundWithShore = mix(grassBiome, bankColor, shoreBlend);

    // Slope-based cliff rock transition (1 - normalWorld.y)
    const slopeSteepness = clamp(float(1.0).sub(normalWorld.y), 0.0, 1.0);
    const rockStrata = sin(wy.mul(2.4).add(wx.mul(0.18))).mul(0.5).add(0.5);
    const rockColor = mix(cliffDeep, cliffStone, rockStrata);
    const cliffBlend = smoothstep(float(0.24), float(0.52), slopeSteepness);

    const terrainAlbedo = mix(groundWithShore, rockColor, cliffBlend);
    const dappledAlbedo = mix(terrainAlbedo.mul(0.84), terrainAlbedo, cloudShadowMask);

    const mat = new THREE.MeshStandardNodeMaterial({
      roughness: 0.88,
      metalness: 0.03,
    });
    mat.colorNode = dappledAlbedo.mul(this.worldWetness.mul(-0.22).add(1));
    mat.roughnessNode = mix(
      mix(float(0.88).sub(pathRoughnessMod), float(0.45), deepBedBlend.mul(shoreBlend)),
      float(0.78),
      cliffBlend,
    ).mul(this.worldWetness.mul(-0.55).add(1));

    return this.registerMat(id, mat);
  }

  /**
   * Stylized Anime Ancient Architecture / Ruin Stonework preset:
   * Warm ivory-limestone top, mossy weathered base, carved grain texture, and subtle Fresnel sky rim.
   */
  public createStylizedAnimeStoneMaterial(
    id: string = 'm2:mat:ancient-anime-stone',
  ): THREE.MeshStandardNodeMaterial {
    const stoneBase = color(0xd8ddd6);
    const warmCrown = color(0xebe8dc);
    const mossTint = color(0x558b52);
    const rimTint = color(0x9bd4ff);

    const heightMoss = smoothstep(float(1.65), float(0.05), positionWorld.y.mod(8.0));
    const upwardMoss = smoothstep(float(0.68), float(0.95), normalWorld.y).mul(0.42);
    const mossFactor = clamp(heightMoss.mul(0.35).add(upwardMoss), 0.0, 0.65);

    let baseTone = mix(stoneBase, warmCrown, smoothstep(float(0.5), float(5.5), positionWorld.y));
    if (this.stoneGrainTex) {
      const grainSample = texture(this.stoneGrainTex, uv().mul(2.0));
      baseTone = baseTone.mul(grainSample.rgb.mul(0.32).add(0.74));
    }

    const weatheredStone = mix(baseTone, mossTint, mossFactor);

    const viewDir = normalize(cameraPosition.sub(positionWorld));
    const fresnel = pow(
      clamp(float(1.0).sub(max(dot(normalWorld, viewDir), float(0.0))), 0.0, 1.0),
      float(3.5),
    );

    const mat = new THREE.MeshStandardNodeMaterial({
      roughness: 0.76,
      metalness: 0.05,
    });
    mat.colorNode = weatheredStone.add(rimTint.mul(fresnel.mul(0.14)));

    return this.registerMat(id, mat);
  }

  /**
   * Luminous pulsing Aether/Resonance Crystal shader for ancient sanctuary cores & futuristic conduits.
   */
  public createResonanceCrystalMaterial(
    id: string = 'm2:mat:resonance-crystal',
  ): THREE.MeshStandardNodeMaterial {
    const coreColor = color(0x56d8ff);
    const edgeColor = color(0xd4f7ff);
    const viewDir = normalize(cameraPosition.sub(positionWorld));
    const fresnel = pow(
      clamp(float(1.0).sub(max(dot(normalWorld, viewDir), float(0.0))), 0.0, 1.0),
      float(2.4),
    );
    const pulse = sin(time.mul(2.3).add(positionWorld.y.mul(0.8))).mul(0.22).add(0.92);

    const mat = new THREE.MeshStandardNodeMaterial({
      roughness: 0.16,
      metalness: 0.24,
    });
    mat.colorNode = mix(coreColor, edgeColor, fresnel);
    mat.emissiveNode = color(0x22b8f0).mul(pulse).add(edgeColor.mul(fresnel.mul(0.65)));

    return this.registerMat(id, mat);
  }

  /**
   * Sleek Hard-Surface Futuristic Alloy material for the Helios Aether Relay Spire & Mesa (M4).
   * Supports vertex-colored titanium/obsidian/gold accents + crisp sky-rim highlights.
   */
  public createFuturisticAlloyMaterial(
    id: string = 'm4:mat:futuristic-alloy',
  ): THREE.MeshStandardNodeMaterial {
    const viewDir = normalize(cameraPosition.sub(positionWorld));
    const fresnel = pow(
      clamp(float(1.0).sub(max(dot(normalWorld, viewDir), float(0.0))), 0.0, 1.0),
      float(3.2),
    );

    const mat = new THREE.MeshStandardNodeMaterial({
      vertexColors: true,
      roughness: 0.28,
      metalness: 0.56,
    });
    mat.colorNode = vertexColor().rgb.add(color(0x8ce9ff).mul(fresnel.mul(0.18)));
    mat.emissiveNode = color(0x164e63).mul(fresnel.mul(0.22));

    return this.registerMat(id, mat);
  }

  /**
   * Painterly Anime Settlement Architecture & Prop material (M4).
   * Preserves rich baked vertex colors (plaster, cedar timber, slate roofs, barrels, fences)
   * with subtle sky-rim readability.
   */
  public createSettlementArchitectureMaterial(
    id: string = 'm4:mat:settlement-arch',
    roughness: number = 0.78,
  ): THREE.MeshStandardNodeMaterial {
    const viewDir = normalize(cameraPosition.sub(positionWorld));
    const fresnel = pow(
      clamp(float(1.0).sub(max(dot(normalWorld, viewDir), float(0.0))), 0.0, 1.0),
      float(3.8),
    );

    const mat = new THREE.MeshStandardNodeMaterial({
      vertexColors: true,
      roughness,
      metalness: 0.05,
    });
    mat.colorNode = vertexColor().rgb.add(color(0xcbe8ff).mul(fresnel.mul(0.1)));

    return this.registerMat(id, mat);
  }

  /**
   * Warm Golden-Amber Glowing Lantern & Cottage Window shader for Windchime Hamlet (M4).
   */
  public createWarmLanternMaterial(
    id: string = 'm4:mat:warm-lantern',
  ): THREE.MeshStandardNodeMaterial {
    const flicker = sin(time.mul(3.1).add(positionWorld.x.mul(0.7))).mul(0.1).add(0.95);
    const mat = new THREE.MeshStandardNodeMaterial({
      color: 0xffdf9a,
      roughness: 0.22,
      metalness: 0.08,
    });
    mat.emissiveNode = color(0xffa938).mul(flicker.mul(this.settlementGlow));
    return this.registerMat(id, mat);
  }

  /**
   * Stylized Rock Formation preset with automatic top-surface moss cap & strata shading.
   */
  public createStylizedRockMaterial(
    id: string = 'm2:mat:stylized-rock',
  ): THREE.MeshStandardNodeMaterial {
    const rockDark = color(0x546173);
    const rockLight = color(0x7c8999);
    const mossCap = color(0x529c53);

    const strata = sin(positionWorld.y.mul(3.1).add(positionWorld.x.mul(0.45))).mul(0.5).add(0.5);
    const rockTone = mix(rockDark, rockLight, strata);
    const mossMask = smoothstep(float(0.66), float(0.88), normalWorld.y)
      .mul(smoothstep(float(-0.05), float(0.6), positionWorld.y));

    const mat = new THREE.MeshStandardNodeMaterial({
      roughness: 0.84,
      metalness: 0.06,
      flatShading: true,
    });
    mat.colorNode = mix(rockTone, mossCap, mossMask.mul(0.78));

    return this.registerMat(id, mat);
  }

  /**
   * Distant Mountain Vista preset with painterly elevation snow/mist ridges.
   */
  public createDistantMountainMaterial(
    id: string = 'm2:mat:distant-mountains',
  ): THREE.MeshStandardNodeMaterial {
    const basePeak = color(0x3f5573);
    const midRidge = color(0x5d7696);
    const snowMistCrest = color(0xdcebf7);

    const ridgeFactor = smoothstep(float(8.0), float(52.0), positionWorld.y);
    const snowFactor = smoothstep(float(54.0), float(96.0), positionWorld.y)
      .mul(smoothstep(float(0.22), float(0.65), normalWorld.y));

    const mat = new THREE.MeshStandardNodeMaterial({
      roughness: 0.92,
      metalness: 0.02,
      flatShading: true,
    });
    mat.colorNode = mix(mix(basePeak, midRidge, ridgeFactor), snowMistCrest, snowFactor);

    return this.registerMat(id, mat);
  }

  /**
   * Reusable general-purpose PBR preset.
   */
  public createStandardPbrMaterial(
    options: StandardPbrPresetOptions,
  ): THREE.MeshStandardNodeMaterial {
    const mat = new THREE.MeshStandardNodeMaterial({
      color: options.baseColorHex,
      roughness: options.roughness ?? 0.65,
      metalness: options.metalness ?? 0.1,
      map: options.map ?? null,
      emissive: options.emissiveHex ?? 0x000000,
      emissiveIntensity: options.emissiveIntensity ?? 0.0,
    });
    return this.registerMat(options.id, mat);
  }

  /**
   * Stylized Anime Character material preset (M3–M5: supports custom rim tint & TSL hit-flash uniform).
   */
  public createAnimeCharacterMaterial(
    id: string = 'm3:mat:anime-character',
    options?: {
      readonly vertexColors?: boolean;
      readonly map?: THREE.Texture | null;
      readonly rimColorHex?: number;
      readonly flashColor?: THREE.Color;
    },
  ): THREE.MeshStandardNodeMaterial {
    const viewDir = normalize(cameraPosition.sub(positionWorld));
    const ndotv = clamp(dot(normalWorld, viewDir), 0.0, 1.0);
    const fresnelRim = pow(float(1.0).sub(ndotv), float(3.4)).mul(0.26);
    const rimHex = options?.rimColorHex ?? 0x7dd3fc;

    const mat = new THREE.MeshStandardNodeMaterial({
      vertexColors: options?.vertexColors ?? true,
      map: options?.map ?? null,
      roughness: 0.58,
      metalness: 0.05,
    });

    const baseRimNode = color(rimHex).mul(fresnelRim);
    mat.emissiveNode = options?.flashColor
      ? baseRimNode.add(uniform(options.flashColor))
      : baseRimNode;

    return this.registerMat(id, mat);
  }

  public dispose(): void {
    for (let i = this.handles.length - 1; i >= 0; i -= 1) {
      this.handles[i]!.release();
    }
    this.handles.length = 0;
    this.stoneGrainTex = null;
    this.biomeSplatTex = null;
  }

  private registerMat<T extends THREE.Material>(id: string, mat: T): T {
    this.handles.push(
      this.assetManager.registerImmediate(id, 'material', mat, {
        bytes: 2048,
        dispose: (m) => m.dispose(),
      }),
    );
    return mat;
  }
}

function fractDeterministic(v: number): number {
  return v - Math.floor(v);
}

function smoothstepCpu(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}
