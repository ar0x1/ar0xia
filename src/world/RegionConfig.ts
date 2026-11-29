import {
  EXPANSION_LANDMARKS,
  EXPANSION_PATHS,
  EXPANSION_ZONES,
} from "./ExpansionContent";
/**
 * AR0XIA Milestone M4 — First Playable Open-World Region Configuration
 *
 * Region 01: Aurelia Resonance Basin ("The Windchime Vale")
 * Playable Core: 576m × 576m (9 × 9 grid of M0-standard 64m × 64m spatial chunks),
 * surrounded by natural alpine mountain perimeter cliffs and a 2,200m distant horizon skirt.
 */

export type BiomeZoneId =
  | "nacre-highlands"
  | "tidemark-coast"
  | "sunbreeze-grasslands"
  | "whisperwood-forest"
  | "crownpeak-highlands"
  | "silverveil-waterways"
  | "astral-ruins"
  | "helios-relay-mesa"
  | "windchime-hamlet";

export type EnvironmentAudioCategoryId =
  | "wind"
  | "forest-ambience"
  | "waterfall-river"
  | "settlement-ambience"
  | "ruins-ambience";

export interface WorldChunkCoord {
  readonly chunkX: number;
  readonly chunkZ: number;
  readonly key: string;
}

export interface BiomeZoneDefinition {
  readonly id: BiomeZoneId;
  readonly title: string;
  readonly subtitle: string;
  readonly centerX: number;
  readonly centerZ: number;
  readonly radiusM: number;
  readonly primaryAudioCategory: EnvironmentAudioCategoryId;
}

export interface ExplorationLandmarkDefinition {
  readonly id: string;
  readonly title: string;
  readonly zoneId: BiomeZoneId;
  readonly x: number;
  readonly z: number;
  readonly promptVerb: string;
  readonly loreText: string;
}

export interface PathPolyline {
  readonly id: string;
  readonly style: "flagstone" | "dirt-trail" | "tech-alloy";
  readonly halfWidthM: number;
  readonly points: readonly (readonly [number, number])[];
}

export const REGION_01_CONFIG = {
  id: "region-01-aurelia-basin",
  name: "Aurelia Resonance Basin",
  epithet: "The Windchime Vale",
  playableSizeM: 576,
  playableHalfExtentM: 288,
  chunkSizeM: 64,
  chunksPerAxis: 9,
  distantVistaOuterRadiusM: 1750,
} as const;

/**
 * Converts world-space (x, z) into M0/M6-compatible 64m × 64m spatial chunk coordinates.
 */
export function worldToChunkCoord(x: number, z: number): WorldChunkCoord {
  const chunkX = Math.floor(
    (x + REGION_01_CONFIG.chunkSizeM * 0.5) / REGION_01_CONFIG.chunkSizeM,
  );
  const chunkZ = Math.floor(
    (z + REGION_01_CONFIG.chunkSizeM * 0.5) / REGION_01_CONFIG.chunkSizeM,
  );
  return {
    chunkX,
    chunkZ,
    key: `${chunkX}:${chunkZ}`,
  };
}

export const BIOME_ZONES: readonly BiomeZoneDefinition[] = [
  ...EXPANSION_ZONES,
  {
    id: "astral-ruins",
    title: "Astral Waystone Citadel",
    subtitle: "Weathered Sanctuaries of the Star-Singers",
    centerX: -48.0,
    centerZ: -32.0,
    radiusM: 44.0,
    primaryAudioCategory: "ruins-ambience",
  },
  {
    id: "crownpeak-highlands",
    title: "Crownpeak Highlands",
    subtitle: "Sunlit Crags & Windswept Switchbacks",
    centerX: -94.0,
    centerZ: -136.0,
    radiusM: 68.0,
    primaryAudioCategory: "wind",
  },
  {
    id: "silverveil-waterways",
    title: "Silverveil Falls & Plunge",
    subtitle: "Headwaters of the Resonance Stream",
    centerX: 12.0,
    centerZ: -138.0,
    radiusM: 56.0,
    primaryAudioCategory: "waterfall-river",
  },
  {
    id: "helios-relay-mesa",
    title: "Helios Aether Relay Spire",
    subtitle: "Pre-Fracture Harmonic Stabilizer Array",
    centerX: 114.0,
    centerZ: -44.0,
    radiusM: 52.0,
    primaryAudioCategory: "ruins-ambience",
  },
  {
    id: "whisperwood-forest",
    title: "Whisperwood Forest",
    subtitle: "Ancient Canopy & Spirit-Blossom Glades",
    centerX: -116.0,
    centerZ: 84.0,
    radiusM: 76.0,
    primaryAudioCategory: "forest-ambience",
  },
  {
    id: "windchime-hamlet",
    title: "Windchime Hamlet",
    subtitle: "Quiet Timber Cottages by Mirrorpool Ford",
    centerX: 76.0,
    centerZ: 104.0,
    radiusM: 52.0,
    primaryAudioCategory: "settlement-ambience",
  },
  {
    id: "sunbreeze-grasslands",
    title: "Sunbreeze Grasslands",
    subtitle: "Central Clover Meadows & River Crossroads",
    centerX: 8.0,
    centerZ: 16.0,
    radiusM: 95.0,
    primaryAudioCategory: "wind",
  },
] as const;

export const EXPLORATION_LANDMARKS: readonly ExplorationLandmarkDefinition[] = [
  ...EXPANSION_LANDMARKS,
  {
    id: "landmark-sunbreeze-stele",
    title: "Wayfarer Crossroads Stele",
    zoneId: "sunbreeze-grasslands",
    x: 13.5,
    z: 4.2,
    promptVerb: "Attune Resonance Stele",
    loreText:
      'Wayfarer Stele: "Seven currents converge in Aurelia Vale — follow stone, stream, or windchime to awaken the basin."',
  },
  {
    id: "landmark-astral-altar",
    title: "Astral Sanctuary Resonance Altar",
    zoneId: "astral-ruins",
    x: -54.0,
    z: -36.0,
    promptVerb: "Read Star-Carved Tablet",
    loreText:
      'Ancient Inscription: "Before metal towers pierced the clouds, the Star-Singers tuned these limestone arches to the river\'s song."',
  },
  {
    id: "landmark-whisperwood-shrine",
    title: "Heartwood Spirit-Blossom Shrine",
    zoneId: "whisperwood-forest",
    x: -132.0,
    z: 92.0,
    promptVerb: "Touch Spirit-Blossom Lantern",
    loreText:
      "Forest Echo: Golden petals drift across the silent glade, clustering wherever underground Aether roots surface.",
  },
  {
    id: "landmark-crownpeak-cairn",
    title: "Crownpeak Sky-Cairn Overlook",
    zoneId: "crownpeak-highlands",
    x: -95.0,
    z: -146.0,
    promptVerb: "Survey Aurelia Basin",
    loreText:
      "Summit Vista: From Crownpeak (+24m), the entire basin unfolds — Silverveil Falls to the east, Helios Spire across the vale, and Windchime Hamlet far south.",
  },
  {
    id: "landmark-silverveil-crest",
    title: "Silverveil Plunge Overlook Stone",
    zoneId: "silverveil-waterways",
    x: 24.5,
    z: -132.0,
    promptVerb: "Listen to Waterfall Resonance",
    loreText:
      "River Marker: Glacial meltwater tumbles fifteen meters from the northern shelf, carrying luminous Aether silt into Mirrorpool.",
  },
  {
    id: "landmark-helios-terminal",
    title: "Helios Harmonic Relay Console",
    zoneId: "helios-relay-mesa",
    x: 109.0,
    z: -42.0,
    promptVerb: "Inspect Holographic Log",
    loreText:
      'Relay Telemetry [CYCLE 4,812]: "Basin frequency nominal. Gyro-rings locked at 0.42 Hz. Awaiting Wayfarer authorization."',
  },
  {
    id: "landmark-windchime-well",
    title: "Windchime Hamlet Plaza Belfry",
    zoneId: "windchime-hamlet",
    x: 76.0,
    z: 104.0,
    promptVerb: "Ring Brass Windchime",
    loreText:
      "Village Notice: Windchime keeps the old channels clear. Cartographer Mira is gathering readings from the Helios relay; find her near the square.",
  },
] as const;

export const EXPLORATION_PATHS: readonly PathPolyline[] = [
  ...EXPANSION_PATHS,
  // 1. Central Valley Flagstone Causeway (Wayfarer Courtyard -> River Bridge -> Astral Sanctuary -> Upper Citadel)
  {
    id: "path-central-causeway",
    style: "flagstone",
    halfWidthM: 2.6,
    points: [
      [18.5, 4.0],
      [7.0, 4.0],
      [-7.5, 4.0],
      [-20.0, -7.0],
      [-34.0, -20.0],
      [-54.0, -36.0],
    ],
  },
  // 2. Crownpeak Mountain Switchback Trail (walkable grade from Ruins +8.4m up to Summit +24.5m)
  {
    id: "path-crownpeak-switchback",
    style: "dirt-trail",
    halfWidthM: 2.8,
    points: [
      [-54.0, -36.0],
      [-82.0, -64.0],
      [-64.0, -98.0],
      [-104.0, -122.0],
      [-95.0, -146.0],
    ],
  },
  // 3. Northern Waterfall Riverbank Trail
  {
    id: "path-silverveil-north",
    style: "dirt-trail",
    halfWidthM: 2.3,
    points: [
      [14.0, 4.0],
      [16.0, -36.0],
      [20.0, -86.0],
      [25.0, -132.0],
    ],
  },
  // 4. Whisperwood Forest Loop (West Crossroads -> Forest Glade -> Southern Mirrorpool Ford)
  {
    id: "path-whisperwood-loop",
    style: "dirt-trail",
    halfWidthM: 2.4,
    points: [
      [-12.0, 6.0],
      [-48.0, 32.0],
      [-92.0, 62.0],
      [-132.0, 92.0],
      [-86.0, 98.0],
      [-32.0, 90.0],
      [-8.0, 88.0],
    ],
  },
  // 5. Windchime Hamlet Southern Road (Overlook -> Meadow -> Hamlet Plaza -> Southern Ford)
  {
    id: "path-windchime-road",
    style: "flagstone",
    halfWidthM: 2.6,
    points: [
      [22.0, 14.0],
      [44.0, 52.0],
      [64.0, 84.0],
      [76.0, 104.0],
      [42.0, 94.0],
      [14.0, 88.0],
    ],
  },
  // 6. Helios Relay Mesa Ascent (Eastern Meadow -> Gently Graded Tech Ramp -> Spire Deck)
  {
    id: "path-helios-ascent",
    style: "tech-alloy",
    halfWidthM: 2.7,
    points: [
      [36.0, 8.0],
      [64.0, -8.0],
      [92.0, -28.0],
      [114.0, -44.0],
    ],
  },
] as const;
