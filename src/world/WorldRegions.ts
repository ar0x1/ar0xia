/** Finite authored regions in one world coordinate frame. No map-local teleports. */
export type RegionId =
  | "region-01-aurelia-basin"
  | "region-02-nacre-highlands"
  | "region-03-tidemark-frontier";
export interface RegionDefinition {
  readonly id: RegionId;
  readonly name: string;
  readonly epithet: string;
  readonly bounds: readonly [number, number, number, number]; // minX,minZ,maxX,maxZ
  readonly entry: readonly [number, number];
  readonly connections: readonly RegionId[];
  readonly palette: readonly [number, number, number];
  readonly fog: number;
  readonly wind: number;
  readonly assets: readonly string[];
}
export const WORLD_REGIONS: readonly RegionDefinition[] = [
  {
    id: "region-01-aurelia-basin",
    name: "Aurelia Resonance Basin",
    epithet: "The Windchime Vale",
    bounds: [-288, -288, 288, 288],
    entry: [20, 12],
    connections: ["region-02-nacre-highlands", "region-03-tidemark-frontier"],
    palette: [0x77a466, 0x91b47b, 0x758270],
    fog: 0,
    wind: 0,
    assets: ["aurelia-base"],
  },
  {
    id: "region-02-nacre-highlands",
    name: "Nacreveil Highlands",
    epithet: "Where the river learned its name",
    bounds: [-288, -864, 288, -288],
    entry: [24, -304],
    connections: ["region-01-aurelia-basin"],
    palette: [0x628d83, 0x9cb995, 0x798b97],
    fog: 0.1,
    wind: 0.08,
    assets: [
      "original:cedar-kit",
      "original:bell-stone-kit",
      "hollow-aether-construct",
    ],
  },
  {
    id: "region-03-tidemark-frontier",
    name: "Tidemark Frontier",
    epithet: "The shore beyond tomorrow",
    bounds: [288, -288, 864, 288],
    entry: [304, -44],
    connections: ["region-01-aurelia-basin"],
    palette: [0x90a890, 0xd6c6a0, 0x768b9a],
    fog: 0.02,
    wind: 0.3,
    assets: [
      "original:pylon-kit",
      "original:fan-palm-kit",
      "hollow-aether-construct",
    ],
  },
];
export const EXPANSION_REGIONS = WORLD_REGIONS.slice(1);
export function regionAt(x: number, z: number): RegionDefinition | undefined {
  return WORLD_REGIONS.find(
    (r) =>
      x >= r.bounds[0] &&
      x <= r.bounds[2] &&
      z >= r.bounds[1] &&
      z <= r.bounds[3],
  );
}
export function inPlayableWorld(x: number, z: number): boolean {
  return Number.isFinite(x) && Number.isFinite(z) && !!regionAt(x, z);
}
export function distanceToRegion(
  r: RegionDefinition,
  x: number,
  z: number,
): number {
  return Math.hypot(
    Math.max(r.bounds[0] - x, 0, x - r.bounds[2]),
    Math.max(r.bounds[1] - z, 0, z - r.bounds[3]),
  );
}
/** Provenance/pipeline catalogue for manifest entries; no unverified remote URLs. */
export const REGIONAL_ASSET_CATALOGUE = {
  "original:cedar-kit": {
    source: "src/world/RegionalWorldSystem.ts",
    format: "runtime shared instanced geometry",
    status: "original prototype",
    license: "project-authored; no third-party art",
  },
  "original:bell-stone-kit": {
    source: "src/world/RegionalWorldSystem.ts",
    format: "runtime modular stone meshes",
    status: "original prototype",
    license: "project-authored; no third-party art",
  },
  "original:pylon-kit": {
    source: "src/world/RegionalWorldSystem.ts",
    format: "runtime alloy modules and torus rings",
    status: "original prototype",
    license: "project-authored; no third-party art",
  },
  "original:fan-palm-kit": {
    source: "src/world/RegionalWorldSystem.ts",
    format: "runtime instanced coastal canopy",
    status: "original prototype",
    license: "project-authored; no third-party art",
  },
  "hollow-aether-construct": {
    source: "public/assets/models/hollow-aether-construct.glb",
    format: "existing M5 skinned GLB and clips plus silhouette attachments",
    status: "original replaceable prototype",
    license: "existing project-authored generator",
  },
} as const;
