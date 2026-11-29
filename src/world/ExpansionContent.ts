import type {
  ExplorationLandmarkDefinition,
  PathPolyline,
  BiomeZoneDefinition,
} from "./RegionConfig";
import type { ActorDefinition } from "./living/LivingTypes";
import type { QuestDefinition } from "../gameplay/rpg/RpgTypes";
export const EXPANSION_ZONES: readonly BiomeZoneDefinition[] = [
  {
    id: "nacre-highlands",
    title: "Nacreveil Highlands",
    subtitle: "Mist, cedars and the drowned bells",
    centerX: 0,
    centerZ: -576,
    radiusM: 410,
    primaryAudioCategory: "forest-ambience",
  },
  {
    id: "tidemark-coast",
    title: "Tidemark Frontier",
    subtitle: "A broken tomorrow along the tide",
    centerX: 576,
    centerZ: 0,
    radiusM: 410,
    primaryAudioCategory: "waterfall-river",
  },
];
export type RegionalVisualKind =
  | "bell"
  | "array"
  | "shelter"
  | "sluice"
  | "grounding-key"
  | "record";
export interface RegionalLandmarkDefinition
  extends ExplorationLandmarkDefinition {
  readonly visual: RegionalVisualKind;
}
const lm = (
  id: string,
  title: string,
  zoneId: ExplorationLandmarkDefinition["zoneId"],
  x: number,
  z: number,
  promptVerb: string,
  loreText: string,
  visual: RegionalVisualKind = "record",
): RegionalLandmarkDefinition => ({
  id,
  title,
  zoneId,
  x,
  z,
  promptVerb,
  loreText,
  visual,
});
export const EXPANSION_LANDMARKS = [
  lm(
    "nacre-bell",
    "The Inverted Bell",
    "nacre-highlands",
    -48,
    -650,
    "Sound the silent bell",
    "The bell hangs mouth-up. Its grooves lead rain into the river: this was a flood gauge, not a shrine to war.",
    "bell",
  ),
  lm(
    "nacre-sluice",
    "Three-Channel Sluice",
    "nacre-highlands",
    48,
    -542,
    "Open the stone sluice",
    "The lock turns. Clear water follows the oldest channel. The cistern at Loomrest answers with a single note.",
    "sluice",
  ),
  lm(
    "nacre-cave",
    "Hushroot Shelter",
    "nacre-highlands",
    -118,
    -586,
    "Recover the survey cache",
    "Under the cedar-root overhang: a dry survey case. The abandoned houses were evacuated before the flood; there are no graves here.",
    "shelter",
  ),
  lm(
    "nacre-ledger",
    "Loomrest Record Bench",
    "nacre-highlands",
    -46,
    -435,
    "Read the stone ledger",
    "Names are carved in two columns: those who left and those waiting downstream. No king is named.",
  ),
  lm(
    "tide-array",
    "The Broken Meridian",
    "tidemark-coast",
    650,
    -44,
    "Align the meridian vane",
    "Three open rings point toward the highland bell. Advanced instruments were built around an older water warning network.",
    "array",
  ),
  lm(
    "tide-cache",
    "Lowtide Archive",
    "tidemark-coast",
    566,
    112,
    "Recover the sealed record",
    "A waxed case in a sunken maintenance alcove. The last operator asked for fishermen, not soldiers, to inherit the station.",
    "shelter",
  ),
  lm(
    "tide-switch",
    "Breakwater Grounding Key",
    "tidemark-coast",
    510,
    -80,
    "Ground the relay",
    "The flickering conduit steadies. Driftglass lamps stop pulsing; the stranded station can now safely listen.",
    "grounding-key",
  ),
  lm(
    "tide-plaza",
    "Driftglass Listening Court",
    "tidemark-coast",
    440,
    28,
    "Listen to the shell register",
    "The settlers hang salvaged insulators like shells. Each household keeps a different tide mark on its door.",
  ),
] as const;
export const EXPANSION_PATHS: readonly PathPolyline[] = [
  {
    id: "nacre-road",
    style: "flagstone",
    halfWidthM: 3,
    points: [
      [24, -195],
      [24, -288],
      [10, -352],
      [-40, -435],
      [32, -508],
      [48, -542],
      [-48, -650],
      [-24, -744],
    ],
  },
  {
    id: "nacre-root-trail",
    style: "dirt-trail",
    halfWidthM: 2,
    points: [
      [-40, -435],
      [-100, -490],
      [-118, -586],
      [-48, -650],
    ],
  },
  {
    id: "tidemark-road",
    style: "tech-alloy",
    halfWidthM: 3,
    points: [
      [194, -44],
      [288, -44],
      [352, -20],
      [440, 28],
      [510, -80],
      [586, -94],
      [650, -44],
      [706, 44],
    ],
  },
  {
    id: "tidemark-low-road",
    style: "dirt-trail",
    halfWidthM: 2.5,
    points: [
      [440, 28],
      [500, 74],
      [566, 112],
      [660, 150],
    ],
  },
];
export const SETTLEMENTS = [
  {
    id: "loomrest",
    name: "Loomrest",
    regionId: "region-02-nacre-highlands",
    x: -40,
    z: -435,
    architecture:
      "Rain-catching slate roofs, stone arcades, communal loom court",
  },
  {
    id: "driftglass",
    name: "Driftglass Anchorage",
    regionId: "region-03-tidemark-frontier",
    x: 440,
    z: 28,
    architecture:
      "Raised alloy cabins, salvaged pylons, shell register and tide court",
  },
] as const;
const villager = (
  id: string,
  name: string,
  x: number,
  z: number,
  group: string,
): ActorDefinition => ({
  id,
  name,
  kind: "npc",
  homeX: x,
  homeZ: z,
  group,
  schedule: [
    { hour: 0, x, z, activity: "sitting" },
    { hour: 7, x: x + 3, z: z - 3, activity: "working" },
    { hour: 16, x: x - 3, z: z + 2, activity: "talking" },
    { hour: 21, x, z, activity: "sitting" },
  ],
});
export const REGIONAL_ACTORS: readonly ActorDefinition[] = [
  villager("vesna", "Vesna · Keeper of Rain Names", -42, -428, "loomrest"),
  villager("ruel", "Ruel · Stone Mender", -29, -438, "loomrest"),
  villager("cassi", "Cassi · Thread Courier", -54, -444, "loomrest"),
  villager("ilyan", "Ilyan · Salvage Listener", 438, 34, "driftglass"),
  villager("nen", "Nen · Tide Gardener", 452, 21, "driftglass"),
  villager("pella", "Pella · Lamplighter", 428, 17, "driftglass"),
  {
    id: "nacre-deer",
    name: "Mistback Moonhart",
    kind: "deer",
    homeX: 80,
    homeZ: -480,
    group: "nacre-herd",
    schedule: [],
  },
  {
    id: "tide-finch",
    name: "Saltwing Skyfinch",
    kind: "bird",
    homeX: 466,
    homeZ: 82,
    group: "tide-flock",
    schedule: [],
  },
];
const objective = (
  id: string,
  kind: "interact" | "defeat",
  target: string,
  label: string,
  x: number,
  z: number,
) => ({ id, kind, target, label, count: 1, marker: [x, z] as const });
export const REGIONAL_QUESTS: readonly QuestDefinition[] = [
  {
    id: "rain-names",
    title: "The Names Below the Rain",
    category: "main",
    description:
      "Vesna believes the great bell was a warning, not a weapon. Trace its water channels and return with an honest account.",
    prerequisites: [],
    turnIn: "vesna",
    objectives: [
      objective(
        "ledger",
        "interact",
        "nacre-ledger",
        "Read Loomrest’s evacuation ledger",
        -46,
        -435,
      ),
      objective(
        "sluice",
        "interact",
        "nacre-sluice",
        "Open the three-channel sluice",
        48,
        -542,
      ),
      objective(
        "bell",
        "interact",
        "nacre-bell",
        "Sound the Inverted Bell",
        -48,
        -650,
      ),
    ],
    reward: { xp: 160, items: [{ id: "dew", quantity: 3 }] },
  },
  {
    id: "quiet-shore",
    title: "A Shore That Listens",
    category: "main",
    description:
      "Help Ilyan ground the abandoned array and recover its final civilian record.",
    prerequisites: [],
    turnIn: "ilyan",
    objectives: [
      objective(
        "key",
        "interact",
        "tide-switch",
        "Ground the breakwater relay",
        510,
        -80,
      ),
      objective(
        "record",
        "interact",
        "tide-cache",
        "Retrieve the lowtide archive",
        566,
        112,
      ),
      objective(
        "array",
        "interact",
        "tide-array",
        "Align the Broken Meridian",
        650,
        -44,
      ),
    ],
    reward: { xp: 180, items: [{ id: "tidecoat", quantity: 1 }] },
  },
  {
    id: "dry-pages",
    title: "Pages Above the Flood",
    category: "side",
    description:
      "Find the dry case beneath Hushroot and bring its route back to Vesna.",
    prerequisites: [],
    turnIn: "vesna",
    objectives: [
      objective(
        "cache",
        "interact",
        "nacre-cave",
        "Recover the Hushroot survey case",
        -118,
        -586,
      ),
    ],
    reward: { xp: 70, items: [{ id: "dew", quantity: 2 }] },
  },
  {
    id: "grounded",
    title: "Lights Without Lightning",
    category: "side",
    description:
      "Ilyan needs the old grounding key reset before the next rain.",
    prerequisites: [],
    turnIn: "ilyan",
    objectives: [
      objective(
        "ground",
        "interact",
        "tide-switch",
        "Reset the grounding key",
        510,
        -80,
      ),
    ],
    reward: { xp: 65, items: [{ id: "alloy", quantity: 3 }] },
  },
  {
    id: "bell-warden",
    title: "Let the Bell Be Silent",
    category: "side",
    description:
      "The Flood Warden still guards an evacuation that ended centuries ago. End its watch at the bell court.",
    prerequisites: [],
    objectives: [
      objective(
        "warden",
        "defeat",
        "nacre-warden",
        "Defeat the Flood Warden",
        -20,
        -710,
      ),
    ],
    reward: { xp: 240, items: [{ id: "floodedge", quantity: 1 }] },
  },
];
