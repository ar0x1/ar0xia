import { SETTLEMENTS } from "./ExpansionContent";
import { TerrainHeightfield } from "../rendering/environment/TerrainHeightfield";
import type { EnvironmentAudioCategoryId } from "./RegionConfig";

export interface AudioStemDescriptor {
  readonly category: EnvironmentAudioCategoryId;
  readonly label: string;
  readonly plannedAssetUrl: string;
  readonly assetStatus: "procedural-ready-awaiting-licensed-stem";
  readonly spatialMode: "2d-bed" | "3d-zone-weighted";
  readonly baseGain: number;
}

export type AudioCategoryWeights = Readonly<
  Record<EnvironmentAudioCategoryId, number>
>;

export const ENVIRONMENT_AUDIO_MANIFEST: readonly AudioStemDescriptor[] = [
  {
    category: "wind",
    label: "Grassland & Highland Breeze",
    plannedAssetUrl: "./assets/audio/ambience/aurelia-meadow-wind.ogg",
    assetStatus: "procedural-ready-awaiting-licensed-stem",
    spatialMode: "2d-bed",
    baseGain: 0.35,
  },
  {
    category: "forest-ambience",
    label: "Whisperwood Canopy & Rustling Leaves",
    plannedAssetUrl: "./assets/audio/ambience/whisperwood-canopy.ogg",
    assetStatus: "procedural-ready-awaiting-licensed-stem",
    spatialMode: "3d-zone-weighted",
    baseGain: 0.42,
  },
  {
    category: "waterfall-river",
    label: "Silverveil Waterfall & Mirrorpool Stream",
    plannedAssetUrl: "./assets/audio/ambience/silverveil-water-loop.ogg",
    assetStatus: "procedural-ready-awaiting-licensed-stem",
    spatialMode: "3d-zone-weighted",
    baseGain: 0.52,
  },
  {
    category: "settlement-ambience",
    label: "Windchime Hamlet Brass Chimes & Timber Creak",
    plannedAssetUrl: "./assets/audio/ambience/windchime-hamlet.ogg",
    assetStatus: "procedural-ready-awaiting-licensed-stem",
    spatialMode: "3d-zone-weighted",
    baseGain: 0.38,
  },
  {
    category: "ruins-ambience",
    label: "Astral Ruins & Helios Aether Resonance Hum",
    plannedAssetUrl: "./assets/audio/ambience/aether-ruins-resonance.ogg",
    assetStatus: "procedural-ready-awaiting-licensed-stem",
    spatialMode: "3d-zone-weighted",
    baseGain: 0.32,
  },
] as const;

/**
 * M4 Environmental Audio Preparation Layer (§10).
 *
 * Computes zero-allocation spatial ambience mix weights across all 5 environmental
 * audio categories from player coordinates & terrain proximity, ready for M7/M8
 * streaming WebAudio stem playback without architectural refactoring.
 */
export class EnvironmentAudioPrep {
  private readonly weightsMutable: Record<EnvironmentAudioCategoryId, number> =
    {
      wind: 0.35,
      "forest-ambience": 0.0,
      "waterfall-river": 0.0,
      "settlement-ambience": 0.0,
      "ruins-ambience": 0.0,
    };

  public constructor(private readonly heightfield: TerrainHeightfield) {}

  public updateListenerPosition(
    x: number,
    y: number,
    z: number,
  ): AudioCategoryWeights {
    // 1. Wind scales upward smoothly with elevation (strongest on Crownpeak Highlands)
    const altitudeBoost = clamp01((y - 2.0) / 22.0) * 0.65;
    this.weightsMutable.wind = clamp01(0.28 + altitudeBoost);

    // 2. Forest ambience follows Whisperwood canopy weight
    this.weightsMutable["forest-ambience"] = clamp01(
      this.heightfield.sampleForestWeight(x, z),
    );

    // 3. Waterfall & River blends strong waterfall proximity + riverbank proximity
    const wfCenterX = this.heightfield.RiverCenterX(
      TerrainHeightfield.WATERFALL_Z,
    );
    const distWaterfall = Math.hypot(
      x - wfCenterX,
      z - TerrainHeightfield.WATERFALL_Z,
    );
    const waterfallGain = 1.0 - smoothstep01(12.0, 68.0, distWaterfall);

    const riverEdgeDist = Math.max(
      0,
      this.heightfield.distanceToRiverEdge(x, z),
    );
    const riverGain = (1.0 - smoothstep01(1.5, 26.0, riverEdgeDist)) * 0.65;
    this.weightsMutable["waterfall-river"] = clamp01(
      Math.max(waterfallGain, riverGain),
    );

    // 4. Settlement ambience around Windchime Hamlet (+76, +104)
    const distHamlet = Math.hypot(
      x - TerrainHeightfield.HAMLET_PLAZA_POS.x,
      z - TerrainHeightfield.HAMLET_PLAZA_POS.z,
    );
    this.weightsMutable["settlement-ambience"] =
      1.0 - smoothstep01(16.0, 54.0, distHamlet);

    // 5. Ruins & Aether Spire harmonic resonance
    const distSanc = Math.hypot(
      x - TerrainHeightfield.SANCTUARY_POS.x,
      z - TerrainHeightfield.SANCTUARY_POS.z,
    );
    const distUpper = Math.hypot(
      x - TerrainHeightfield.UPPER_RUINS_POS.x,
      z - TerrainHeightfield.UPPER_RUINS_POS.z,
    );
    const distHelios = Math.hypot(
      x - TerrainHeightfield.HELIOS_SPIRE_POS.x,
      z - TerrainHeightfield.HELIOS_SPIRE_POS.z,
    );
    const minRelicDist = Math.min(distSanc, distUpper, distHelios);
    this.weightsMutable["ruins-ambience"] =
      1.0 - smoothstep01(12.0, 48.0, minRelicDist);

    if (z < -288) {
      this.weightsMutable["forest-ambience"] = 0.65;
      this.weightsMutable["waterfall-river"] =
        1 - smoothstep01(10, 65, Math.hypot(x - 70, z + 600));
      this.weightsMutable["ruins-ambience"] =
        1 - smoothstep01(15, 75, Math.hypot(x + 48, z + 650));
    }
    if (x > 288) {
      this.weightsMutable.wind = Math.max(this.weightsMutable.wind, 0.6);
      this.weightsMutable["waterfall-river"] =
        0.7 * (1 - smoothstep01(30, 200, Math.abs(x - 790)));
      this.weightsMutable["forest-ambience"] = 0.12;
      this.weightsMutable["ruins-ambience"] =
        1 - smoothstep01(20, 110, Math.hypot(x - 650, z + 44));
    }
    for (const settlement of SETTLEMENTS)
      this.weightsMutable["settlement-ambience"] = Math.max(
        this.weightsMutable["settlement-ambience"],
        1 -
          smoothstep01(16, 54, Math.hypot(x - settlement.x, z - settlement.z)),
      );
    return this.weightsMutable;
  }

  public getDominantCategory(): EnvironmentAudioCategoryId {
    let bestKey: EnvironmentAudioCategoryId = "wind";
    let bestVal = -1;
    for (const key of [
      "forest-ambience",
      "waterfall-river",
      "settlement-ambience",
      "ruins-ambience",
      "wind",
    ] as const) {
      if (this.weightsMutable[key] > bestVal) {
        bestVal = this.weightsMutable[key];
        bestKey = key;
      }
    }
    return bestKey;
  }

  public getWeightsSnapshot(): AudioCategoryWeights {
    return this.weightsMutable;
  }
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}
