import { expansionHeight, corridorHeight } from "../../world/ExpansionTerrain";
import {
  BIOME_ZONES,
  type BiomeZoneDefinition,
  EXPLORATION_PATHS,
  type PathPolyline,
  REGION_01_CONFIG,
} from "../../world/RegionConfig";

export interface PathSampleResult {
  readonly distanceM: number;
  readonly blend: number;
  readonly style: PathPolyline["style"];
}

/**
 * Handcrafted + Deterministic Procedural Terrain Heightfield for AR0XIA Region 01:
 * **Aurelia Resonance Basin** (576m × 576m playable core, 9×9 64m chunks).
 *
 * Preserves all M2/M3 landmark coordinates (`SANCTUARY_POS`, `RIVERSIDE_RUIN_POS`,
 * `WATER_LEVEL_Y`, and the Wayfarer Ruin Courtyard) while sculpting all 7 interconnected
 * open-world areas:
 *  A. Sunbreeze Grasslands (central rolling hills & crossroads)
 *  B. Whisperwood Forest (southwest woodland & Heartwood Glade)
 *  C. Crownpeak Highlands (northwest mountain massif + walkable switchback trail to +24.4m)
 *  D. Silverveil Falls & Mirrorpool (northern +15.2m waterfall cliff, plunge pool, river & lake)
 *  E. Astral Waystone Citadel (western terraced limestone acropolis & sanctuary bluff)
 *  F. Helios Aether Relay Mesa (eastern +13.5m tech plateau + walkable ramp)
 *  G. Windchime Hamlet (southeast +3.2m village terrace overlooking Mirrorpool Ford)
 */
export class TerrainHeightfield {
  public static readonly PLAYABLE_SIZE_M = REGION_01_CONFIG.playableSizeM;
  public static readonly HALF_EXTENT_M = REGION_01_CONFIG.playableHalfExtentM;

  public static readonly WATER_LEVEL_Y = -0.18;
  public static readonly UPPER_WATER_LEVEL_Y = 14.85;
  public static readonly WATERFALL_Z = -152.0;

  // Preserved M2/M3 anchor landmarks + new M4 major landmarks
  public static readonly SANCTUARY_POS = {
    x: -34.0,
    y: 6.4,
    z: -20.0,
  } as const;
  public static readonly UPPER_RUINS_POS = {
    x: -54.0,
    y: 8.6,
    z: -36.0,
  } as const;
  public static readonly RIVERSIDE_RUIN_POS = {
    x: 24.5,
    y: 1.45,
    z: 12.0,
  } as const;
  public static readonly FOREST_GLADE_POS = {
    x: -132.0,
    y: 4.8,
    z: 92.0,
  } as const;
  public static readonly CROWNPEAK_SUMMIT_POS = {
    x: -95.0,
    y: 24.4,
    z: -146.0,
  } as const;
  public static readonly HELIOS_SPIRE_POS = {
    x: 118.0,
    y: 13.5,
    z: -48.0,
  } as const;
  public static readonly HAMLET_PLAZA_POS = {
    x: 76.0,
    y: 3.2,
    z: 104.0,
  } as const;
  public static readonly PROVING_RING_POS = {
    x: 44.0,
    y: 2.35,
    z: -16.5,
  } as const;

  public RiverCenterX(z: number): number {
    return Math.sin(z * 0.024) * 14.0 - Math.cos(z * 0.013) * 4.5;
  }

  public riverHalfWidth(z: number): number {
    // 1. Upper waterfall plunge pool near z = -142m
    const plungePool = Math.exp(-((z + 142.0) * (z + 142.0)) / 150.0) * 8.2;
    // 2. Central sanctuary reflective pool near z = -1m
    const centralPool = Math.exp(-((z + 1.0) * (z + 1.0)) / 240.0) * 4.6;
    // 3. Southern Mirrorpool Lake near z = +68m
    const mirrorLake = Math.exp(-((z - 66.0) * (z - 66.0)) / 420.0) * 10.5;
    return 5.4 + plungePool + centralPool + mirrorLake;
  }

  public distanceToRiverEdge(x: number, z: number): number {
    const cx = this.RiverCenterX(z);
    const hw = this.riverHalfWidth(z);
    return Math.abs(x - cx) - hw;
  }

  public sampleHeight(x: number, z: number): number {
    if (z < -288 || x > 288)
      return expansionHeight(x, z, (ex, ez) => this.sampleHeight(ex, ez));
    // 1. Base non-repeating multi-frequency rolling valley topography
    const radialDist = Math.hypot(x, z);
    const gentleBasinRise = smoothstepScalar(36.0, 215.0, radialDist) * 9.5;
    // Natural geographic alpine mountain rim cradling the outer boundary (r > 228m)
    const outerMountainRim =
      smoothstepScalar(228.0, 288.0, radialDist) *
      (24.0 + Math.sin(Math.atan2(z, x) * 5.0 + 0.7) * 6.5);

    const wave1 = Math.sin(x * 0.029 + 0.6) * Math.cos(z * 0.026 - 0.4) * 3.1;
    const wave2 = Math.sin(x * 0.068 - z * 0.054 + 1.1) * 1.15;
    const wave3 = Math.cos(x * 0.014 + z * 0.019) * 2.2;
    const micro = Math.cos(x * 0.17 + z * 0.15) * 0.18;

    let h =
      1.05 + gentleBasinRise + outerMountainRim + wave1 + wave2 + wave3 + micro;

    // 2. Northwest Crownpeak Highlands Mountain Massif (Area C: x < -25, z < -35)
    const nwDist = Math.hypot((x + 108.0) * 0.78, (z + 148.0) * 0.78);
    const nwMountainMask = 1.0 - smoothstepScalar(28.0, 108.0, nwDist);
    const ridgeDetail =
      Math.abs(Math.sin(x * 0.052 - z * 0.044)) * 4.2 +
      Math.cos(x * 0.09 + z * 0.08) * 1.1;
    h += nwMountainMask * (15.5 + ridgeDetail);

    // Flatten Crownpeak Summit Overlook at (-95, -146) -> y = 24.4m
    const dSummit = Math.hypot(
      x - TerrainHeightfield.CROWNPEAK_SUMMIT_POS.x,
      z - TerrainHeightfield.CROWNPEAK_SUMMIT_POS.z,
    );
    const summitBlend = 1.0 - smoothstepScalar(7.5, 18.0, dSummit);
    h = lerpScalar(h, TerrainHeightfield.CROWNPEAK_SUMMIT_POS.y, summitBlend);

    // Carve walkable Switchback Trail from Upper Ruins (-54,-36 @ 8.6m) to Summit (-95,-146 @ 24.4m)
    h = this.sculptGradedRamp(
      h,
      x,
      z,
      -54.0,
      -36.0,
      8.6,
      -82.0,
      -64.0,
      12.6,
      3.6,
      9.5,
    );
    h = this.sculptGradedRamp(
      h,
      x,
      z,
      -82.0,
      -64.0,
      12.6,
      -64.0,
      -98.0,
      16.8,
      3.6,
      9.5,
    );
    h = this.sculptGradedRamp(
      h,
      x,
      z,
      -64.0,
      -98.0,
      16.8,
      -104.0,
      -122.0,
      21.2,
      3.6,
      9.5,
    );
    h = this.sculptGradedRamp(
      h,
      x,
      z,
      -104.0,
      -122.0,
      21.2,
      -95.0,
      -146.0,
      24.4,
      3.8,
      9.5,
    );

    // 3. Northern Waterfall Cliff Escarpment (Area D: z < -152m rises sharply to +16.2m shelf!)
    const cliffEscarpmentMask =
      (1.0 - smoothstepScalar(-162.0, -146.0, z)) *
      (1.0 - smoothstepScalar(42.0, 92.0, Math.abs(x - 12.0)));
    h = lerpScalar(
      h,
      Math.max(h, 16.4 + Math.sin(x * 0.08) * 0.9),
      cliffEscarpmentMask,
    );

    // 4. Astral Waystone Citadel Terraces (Area E: Lower Gate (-34,-20 @ 6.4m) & Upper Plaza (-54,-36 @ 8.6m))
    const dUpperRuin = Math.hypot(
      x - TerrainHeightfield.UPPER_RUINS_POS.x,
      z - TerrainHeightfield.UPPER_RUINS_POS.z,
    );
    h = lerpScalar(
      h,
      TerrainHeightfield.UPPER_RUINS_POS.y,
      1.0 - smoothstepScalar(11.0, 22.0, dUpperRuin),
    );

    const dSanc = Math.hypot(
      x - TerrainHeightfield.SANCTUARY_POS.x,
      z - TerrainHeightfield.SANCTUARY_POS.z,
    );
    h = lerpScalar(
      h,
      TerrainHeightfield.SANCTUARY_POS.y,
      1.0 - smoothstepScalar(8.0, 17.5, dSanc),
    );
    // Smooth connecting causeway between Lower Sanctuary & Upper Citadel + down to bridge
    h = this.sculptGradedRamp(
      h,
      x,
      z,
      -34.0,
      -20.0,
      6.4,
      -54.0,
      -36.0,
      8.6,
      3.4,
      7.5,
    );
    h = this.sculptGradedRamp(
      h,
      x,
      z,
      -8.5,
      4.0,
      1.35,
      -34.0,
      -20.0,
      6.4,
      3.2,
      7.5,
    );

    // 5. Whisperwood Forest Heartwood Glade (Area B: (-132, +92 @ 4.8m))
    const dGlade = Math.hypot(
      x - TerrainHeightfield.FOREST_GLADE_POS.x,
      z - TerrainHeightfield.FOREST_GLADE_POS.z,
    );
    h = lerpScalar(
      h,
      TerrainHeightfield.FOREST_GLADE_POS.y,
      1.0 - smoothstepScalar(11.0, 24.0, dGlade),
    );

    // 6. Eastern Helios Aether Relay Mesa (Area F: (+118, -48 @ 13.5m) + walkable access ramp)
    const dHelios = Math.hypot((x - 114.0) * 0.85, (z + 45.0) * 0.85);
    h = lerpScalar(
      h,
      TerrainHeightfield.HELIOS_SPIRE_POS.y,
      1.0 - smoothstepScalar(18.0, 34.0, dHelios),
    );
    h = this.sculptGradedRamp(
      h,
      x,
      z,
      36.0,
      8.0,
      1.55,
      108.0,
      -42.0,
      13.5,
      4.0,
      10.5,
    );

    // 7. Southeastern Windchime Hamlet Terrace (Area G: (+76, +104 @ 3.2m))
    const dHamlet = Math.hypot(
      (x - TerrainHeightfield.HAMLET_PLAZA_POS.x) * 0.82,
      (z - TerrainHeightfield.HAMLET_PLAZA_POS.z) * 0.82,
    );
    h = lerpScalar(
      h,
      TerrainHeightfield.HAMLET_PLAZA_POS.y,
      1.0 - smoothstepScalar(22.0, 42.0, dHamlet),
    );

    // 8. Preserved M2/M3 Eastern Riverside Shrine & Wayfarer Ruin Courtyard (+25, +6 @ 1.45m)
    const dxRuin = (x - 25.0) * 0.72;
    const dzRuin = (z - 6.0) * 0.58;
    const distRuin = Math.hypot(dxRuin, dzRuin);
    h = lerpScalar(
      h,
      TerrainHeightfield.RIVERSIDE_RUIN_POS.y,
      1.0 - smoothstepScalar(8.5, 16.5, distRuin),
    );

    // 8b. Sunbreeze Proving Ring (M5 Designated Combat Testing Clearing: broad flat meadow terrace)
    const distProvingRing = Math.hypot(
      x - TerrainHeightfield.PROVING_RING_POS.x,
      z - TerrainHeightfield.PROVING_RING_POS.z,
    );
    h = lerpScalar(
      h,
      TerrainHeightfield.PROVING_RING_POS.y,
      1.0 - smoothstepScalar(13.0, 21.0, distProvingRing),
    );

    // 9. Carve Silverveil River, Upper Headwater Gorge & Mirrorpool Lake last (unobstructed water flow!)
    const riverEdgeDist = this.distanceToRiverEdge(x, z);
    if (z < TerrainHeightfield.WATERFALL_Z) {
      // Upper headwater river gorge above the 15m waterfall cliff
      const upperCarve = 1.0 - smoothstepScalar(-2.4, 5.2, riverEdgeDist);
      const upperBed = TerrainHeightfield.UPPER_WATER_LEVEL_Y - 0.65;
      h = lerpScalar(h, upperBed, upperCarve);
    } else {
      const bankCarve = 1.0 - smoothstepScalar(-3.2, 7.2, riverEdgeDist);
      // Shallow walkable ford shelves at z = +4.5m and z = +88.0m; deep reflective pools elsewhere
      const fordCentral = Math.exp(-((z - 4.5) * (z - 4.5)) / 14.0);
      const fordSouth = Math.exp(-((z - 88.0) * (z - 88.0)) / 16.0);
      const fordShallowMask = Math.max(fordCentral, fordSouth);
      const deepBed = -1.48 + Math.sin(z * 0.14) * 0.12;
      const shallowFordBed = -0.48; // 0.30m ankle-deep walkable stream crossing!
      const targetBed = lerpScalar(deepBed, shallowFordBed, fordShallowMask);
      h = lerpScalar(h, targetBed, bankCarve);
    }

    return corridorHeight(h, x, z);
  }

  public sampleSlope(x: number, z: number): number {
    const eps = 0.65;
    const hL = this.sampleHeight(x - eps, z);
    const hR = this.sampleHeight(x + eps, z);
    const hD = this.sampleHeight(x, z - eps);
    const hU = this.sampleHeight(x, z + eps);
    const dhdx = (hR - hL) / (2 * eps);
    const dhdz = (hU - hD) / (2 * eps);
    const ny = 1 / Math.sqrt(dhdx * dhdx + 1 + dhdz * dhdz);
    return 1 - ny;
  }

  /**
   * Computes minimum distance & smooth [0..1] blend weight to the nearest handcrafted exploration path.
   */
  public samplePathInfo(x: number, z: number): PathSampleResult {
    let bestDist = Infinity;
    let bestHalfW = 2.5;
    let bestStyle: PathPolyline["style"] = "dirt-trail";

    for (let p = 0; p < EXPLORATION_PATHS.length; p += 1) {
      const path = EXPLORATION_PATHS[p]!;
      const pts = path.points;
      for (let i = 0; i < pts.length - 1; i += 1) {
        const [ax, az] = pts[i]!;
        const [bx, bz] = pts[i + 1]!;
        const d = distPointToSegment2D(x, z, ax, az, bx, bz);
        if (d < bestDist) {
          bestDist = d;
          bestHalfW = path.halfWidthM;
          bestStyle = path.style;
        }
      }
    }

    const blend =
      1.0 - smoothstepScalar(bestHalfW * 0.65, bestHalfW * 1.45, bestDist);
    return {
      distanceM: bestDist,
      blend,
      style: bestStyle,
    };
  }

  /**
   * Returns Whisperwood Forest biome weight in [0..1] for art-directed tree/moss placement.
   */
  public sampleForestWeight(x: number, z: number): number {
    // Primary Southwest Whisperwood Forest + smaller Northeast Waterfall Grove
    const dWhisper = Math.hypot((x + 116.0) * 0.78, (z - 84.0) * 0.85);
    const primary = 1.0 - smoothstepScalar(44.0, 92.0, dWhisper);

    const dNorthGrove = Math.hypot((x - 56.0) * 0.9, (z + 108.0) * 0.9);
    const secondary = (1.0 - smoothstepScalar(18.0, 44.0, dNorthGrove)) * 0.75;

    return Math.max(primary, secondary);
  }

  /**
   * Resolves the active named geographic sub-region for UI banners & audio ambience.
   */
  public resolveBiomeZone(x: number, z: number): BiomeZoneDefinition {
    if (z < -288) return BIOME_ZONES[0]!;
    if (x > 288) return BIOME_ZONES[1]!;
    for (let i = 2; i < BIOME_ZONES.length - 1; i += 1) {
      const zone = BIOME_ZONES[i]!;
      const d = Math.hypot(x - zone.centerX, z - zone.centerZ);
      if (d <= zone.radiusM) {
        return zone;
      }
    }
    return BIOME_ZONES[BIOME_ZONES.length - 1]!;
  }

  public isExcludedFromGrass(x: number, z: number, height: number): boolean {
    // Exclude underwater riverbeds (both lower valley river and upper waterfall gorge)
    if (
      z >= TerrainHeightfield.WATERFALL_Z &&
      height < TerrainHeightfield.WATER_LEVEL_Y + 0.34
    ) {
      return true;
    }
    if (
      z < TerrainHeightfield.WATERFALL_Z &&
      this.distanceToRiverEdge(x, z) < 1.2
    ) {
      return true;
    }

    // Clear handcrafted pathways
    if (this.samplePathInfo(x, z).distanceM < 2.2) return true;

    // Clear Astral Sanctuary & Upper Citadel stone courtyards
    if (
      Math.hypot(
        x - TerrainHeightfield.SANCTUARY_POS.x,
        z - TerrainHeightfield.SANCTUARY_POS.z,
      ) < 5.5
    ) {
      return true;
    }
    if (
      Math.hypot(
        x - TerrainHeightfield.UPPER_RUINS_POS.x,
        z - TerrainHeightfield.UPPER_RUINS_POS.z,
      ) < 8.5
    ) {
      return true;
    }
    if (
      Math.hypot(
        x - TerrainHeightfield.RIVERSIDE_RUIN_POS.x,
        z - TerrainHeightfield.RIVERSIDE_RUIN_POS.z,
      ) < 3.8
    ) {
      return true;
    }

    // Clear Helios Aether Relay hexagonal alloy deck
    if (
      Math.hypot(
        x - TerrainHeightfield.HELIOS_SPIRE_POS.x + 3.0,
        z - TerrainHeightfield.HELIOS_SPIRE_POS.z + 2.0,
      ) < 15.5
    ) {
      return true;
    }

    // Clear Windchime Hamlet central plaza & cottage footprints
    if (
      Math.hypot(
        x - TerrainHeightfield.HAMLET_PLAZA_POS.x,
        z - TerrainHeightfield.HAMLET_PLAZA_POS.z,
      ) < 10.5
    ) {
      return true;
    }

    // Clear M3 Wayfarer Ruin Training Courtyard
    if (x >= 14.5 && x <= 36.5 && z >= -9.5 && z <= 21.5) return true;

    // Clear M5 Sunbreeze Proving Ring stone combat circle
    if (
      Math.hypot(
        x - TerrainHeightfield.PROVING_RING_POS.x,
        z - TerrainHeightfield.PROVING_RING_POS.z,
      ) < 11.2
    ) {
      return true;
    }

    return false;
  }

  public isExcludedFromTrees(x: number, z: number, height: number): boolean {
    if (
      z >= TerrainHeightfield.WATERFALL_Z &&
      height < TerrainHeightfield.WATER_LEVEL_Y + 0.95
    ) {
      return true;
    }
    if (this.distanceToRiverEdge(x, z) < 4.2) return true;

    // Keep all exploration trails, bridges, and switchbacks wide open
    if (this.samplePathInfo(x, z).distanceM < 4.6) return true;

    // Keep sanctuary, upper citadel, waterfall overlook, summit vista, Helios spire, and Hamlet plaza clear
    if (
      Math.hypot(
        x - TerrainHeightfield.SANCTUARY_POS.x,
        z - TerrainHeightfield.SANCTUARY_POS.z,
      ) < 12.0
    ) {
      return true;
    }
    if (
      Math.hypot(
        x - TerrainHeightfield.UPPER_RUINS_POS.x,
        z - TerrainHeightfield.UPPER_RUINS_POS.z,
      ) < 14.0
    ) {
      return true;
    }
    if (
      Math.hypot(
        x - TerrainHeightfield.RIVERSIDE_RUIN_POS.x,
        z - TerrainHeightfield.RIVERSIDE_RUIN_POS.z,
      ) < 7.5
    ) {
      return true;
    }
    if (
      Math.hypot(
        x - TerrainHeightfield.PROVING_RING_POS.x,
        z - TerrainHeightfield.PROVING_RING_POS.z,
      ) < 18.5
    ) {
      return true;
    }
    if (
      Math.hypot(
        x - TerrainHeightfield.CROWNPEAK_SUMMIT_POS.x,
        z - TerrainHeightfield.CROWNPEAK_SUMMIT_POS.z,
      ) < 13.0
    ) {
      return true;
    }
    if (
      Math.hypot(
        x - TerrainHeightfield.HELIOS_SPIRE_POS.x + 2.0,
        z - TerrainHeightfield.HELIOS_SPIRE_POS.z + 2.0,
      ) < 22.0
    ) {
      return true;
    }
    if (
      Math.hypot(
        x - TerrainHeightfield.HAMLET_PLAZA_POS.x,
        z - TerrainHeightfield.HAMLET_PLAZA_POS.z,
      ) < 25.0
    ) {
      return true;
    }
    // Keep sunlit Heartwood Forest Clearing open in the very center (ringed by blossom trees!)
    if (
      Math.hypot(
        x - TerrainHeightfield.FOREST_GLADE_POS.x,
        z - TerrainHeightfield.FOREST_GLADE_POS.z,
      ) < 9.2
    ) {
      return true;
    }

    // Keep M3 Wayfarer Movement Testing Grounds clear of tree trunks
    if (x >= 13.0 && x <= 38.5 && z >= -11.5 && z <= 23.5) return true;

    return false;
  }

  private sculptGradedRamp(
    currentH: number,
    x: number,
    z: number,
    ax: number,
    az: number,
    ay: number,
    bx: number,
    bz: number,
    by: number,
    innerRadius: number,
    outerRadius: number,
  ): number {
    const abx = bx - ax;
    const abz = bz - az;
    const lenSq = abx * abx + abz * abz;
    if (lenSq < 1e-5) return currentH;
    const t = Math.max(
      0,
      Math.min(1, ((x - ax) * abx + (z - az) * abz) / lenSq),
    );
    const px = ax + abx * t;
    const pz = az + abz * t;
    const dist = Math.hypot(x - px, z - pz);
    if (dist >= outerRadius) return currentH;
    const targetY = lerpScalar(ay, by, smoothstepScalar(0, 1, t));
    const blend = 1.0 - smoothstepScalar(innerRadius, outerRadius, dist);
    return lerpScalar(currentH, targetY, blend);
  }
}

function distPointToSegment2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  if (lenSq < 1e-6) return Math.hypot(px - ax, pz - az);
  const t = Math.max(
    0,
    Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq),
  );
  return Math.hypot(px - (ax + abx * t), pz - (az + abz * t));
}

function lerpScalar(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstepScalar(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}
