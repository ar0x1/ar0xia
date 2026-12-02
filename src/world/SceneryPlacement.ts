import { TerrainHeightfield } from "../rendering/environment/TerrainHeightfield";
import { EXPLORATION_LANDMARKS, type BiomeZoneId } from "./RegionConfig";
import { SETTLEMENTS } from "./ExpansionContent";

export type SceneryKind = "tree" | "bush" | "rock" | "flower" | "detail";
export interface SceneryPlacement {
  variant: string;
  kind: SceneryKind;
  biome: BiomeZoneId;
  x: number;
  y: number;
  z: number;
  scale: number;
  yaw: number;
  rank: number;
}
export function sceneryHash(x: number, z: number, salt: number): number {
  let h =
    Math.imul(x | 0, 374761393) ^
    Math.imul(z | 0, 668265263) ^
    Math.imul(salt, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const profiles: Record<string, readonly string[]> = {
  "whisperwood-forest": ["broadleafA", "broadleafB", "coniferB"],
  "crownpeak-highlands": ["coniferA", "coniferB", "deadwood"],
  "nacre-highlands": ["coniferA", "coniferB", "autumn"],
  "tidemark-coast": ["coastal", "coastal", "broadleafA"],
  "silverveil-waterways": ["broadleafB", "broadleafA"],
  "windchime-hamlet": ["blossom", "broadleafA"],
  "sunbreeze-grasslands": ["broadleafA", "autumn", "blossom"],
  "astral-ruins": ["deadwood", "broadleafB"],
  "helios-relay-mesa": ["deadwood", "coniferB"],
};
/** Stable jittered global lattices + broad density patches: no tile seams or regular rows.
 * All decorations use existing terrain/path/biome samplers; story routes stay clear.
 */
export function planScenery(
  terrain: TerrainHeightfield,
  bounds: readonly [number, number, number, number],
): SceneryPlacement[] {
  const result: SceneryPlacement[] = [];
  for (const kind of ["tree", "bush", "rock", "flower", "detail"] as const) {
    const step =
      kind === "tree"
        ? 15
        : kind === "bush"
          ? 11
          : kind === "rock"
            ? 19
            : kind === "flower"
              ? 9
              : 13;
    const salt = ["tree", "bush", "rock", "flower", "detail"].indexOf(kind) + 1;
    for (
      let ix = Math.floor(bounds[0] / step) - 1;
      ix <= Math.ceil(bounds[2] / step);
      ix++
    )
      for (
        let iz = Math.floor(bounds[1] / step) - 1;
        iz <= Math.ceil(bounds[3] / step);
        iz++
      ) {
        const rnd = (s: number) => sceneryHash(ix, iz, salt * 31 + s);
        const x = (ix + 0.15 + rnd(1) * 0.7) * step,
          z = (iz + 0.15 + rnd(2) * 0.7) * step;
        if (x < bounds[0] || x >= bounds[2] || z < bounds[1] || z >= bounds[3])
          continue;
        const y = terrain.sampleHeight(x, z),
          biome = terrain.resolveBiomeZone(x, z).id;
        const forest = biome === "whisperwood-forest",
          highland =
            biome === "nacre-highlands" || biome === "crownpeak-highlands",
          coast = biome === "tidemark-coast";
        const patch =
          (Math.sin(x * 0.037 + Math.sin(z * 0.019) * 2) +
            Math.cos(z * 0.029 - x * 0.012) +
            2) /
          4;
        const density =
          kind === "tree"
            ? forest
              ? 0.92
              : highland
                ? 0.53
                : coast
                  ? 0.26
                  : 0.3
            : kind === "flower"
              ? highland
                ? 0.18
                : forest
                  ? 0.3
                  : 0.65
              : kind === "bush"
                ? 0.57
                : kind === "rock"
                  ? highland
                    ? 0.8
                    : 0.4
                  : 0.5;
        if (rnd(3) > density * (0.28 + patch * 0.9)) continue;
        const slope = terrain.sampleSlope(x, z);
        if (slope > (kind === "rock" ? 0.8 : kind === "tree" ? 0.53 : 0.35))
          continue;
        // Existing paths, water, courtyard/ruins, settlements and important story nodes.
        if (
          terrain.samplePathInfo(x, z).distanceM <
          (kind === "tree" ? 6 : kind === "rock" ? 4.5 : 2.8)
        )
          continue;
        if (
          terrain.isExcludedFromGrass(x, z, y) ||
          (kind === "tree" && terrain.isExcludedFromTrees(x, z, y))
        )
          continue;
        if (
          SETTLEMENTS.some(
            (s) => Math.hypot(x - s.x, z - s.z) < (kind === "tree" ? 35 : 29),
          )
        )
          continue;
        if (
          EXPLORATION_LANDMARKS.some(
            (l) => Math.hypot(x - l.x, z - l.z) < (kind === "tree" ? 13 : 6),
          )
        )
          continue;
        if (Math.hypot(x + 20, z + 710) < 40) continue; // Flood Warden arena
        // Imported galleries are rooted locally. Reject wide-footprint steps/cliffs,
        // then bury roots slightly; never independently lift a stem above its root.
        const radius = kind === "tree" ? 0.4 : kind === "rock" ? 0.65 : 0.22;
        const heights = [
          y,
          terrain.sampleHeight(x - radius, z),
          terrain.sampleHeight(x + radius, z),
          terrain.sampleHeight(x, z - radius),
          terrain.sampleHeight(x, z + radius),
        ];
        if (
          Math.max(...heights) - Math.min(...heights) >
          (kind === "rock" ? 0.7 : 0.32)
        )
          continue;
        let variants: readonly string[];
        if (kind === "tree")
          variants = profiles[biome] ?? profiles["sunbreeze-grasslands"]!;
        else if (kind === "bush") variants = ["bushA", "bushB"];
        else if (kind === "rock") variants = ["rockA", "rockB", "rockC"];
        else if (kind === "flower")
          variants = forest
            ? ["whiteFlower", "purpleFlower", "mushroom"]
            : coast
              ? ["yellowFlower", "whiteFlower"]
              : highland
                ? ["whiteFlower", "purpleFlower"]
                : [
                    "purpleFlower",
                    "whiteFlower",
                    "yellowFlower",
                    "redFlower",
                    "meadowFlower",
                  ];
        else
          variants =
            biome === "helios-relay-mesa"
              ? ["cactus", "grassClump"]
              : biome === "silverveil-waterways"
                ? ["reeds", "grassClump"]
                : forest
                  ? ["mushroom", "grassClump", "log"]
                  : coast
                    ? ["grassClump", "bushB"]
                    : ["grassClump"];
        const variant = variants[Math.floor(rnd(4) * variants.length)]!;
        result.push({
          variant,
          kind,
          biome,
          x,
          y:
            Math.min(...heights) -
            (kind === "tree" ? 0.07 : kind === "rock" ? 0.1 : 0.018),
          z,
          scale: kind === "tree" ? 0.78 + rnd(5) * 0.5 : 0.65 + rnd(5) * 0.65,
          yaw: rnd(6) * Math.PI * 2,
          rank: rnd(7),
        });
      }
  }
  return result.sort((a, b) => a.rank - b.rank);
}
