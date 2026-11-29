import { EXPANSION_REGIONS } from "../WorldRegions";
import type { SimulationTier } from "./LivingTypes";
export interface ChunkActivation {
  key: string;
  regionId: string;
  visual: "resident-base" | "prepared" | "streamed" | "unloaded";
  physics: boolean;
  livingVisual: "unloaded" | "loading" | "loaded";
  livingPhysics: boolean;
  npc: SimulationTier;
  wildlife: SimulationTier;
}
/** Resident M4 shell is explicit; living visual/physics assets stream independently. */
export class WorldStreaming {
  private readonly centers: { chunk: ChunkActivation; x: number; z: number }[] =
    [];
  public readonly chunks = new Map<string, ChunkActivation>();
  public fullDistance = 65;
  public simplifiedDistance = 135;
  public visualDistance = 155;
  public unloadDistance = 185;
  public graceSec = 12;
  public memoryBudgetBytes = 48 * 1024 * 1024;
  public memoryPressure = false;
  public constructor() {
    for (let z = -4; z <= 4; z++)
      for (let x = -4; x <= 4; x++) {
        const key = `${x}:${z}`;
        const chunk: ChunkActivation = {
          key,
          regionId: "aurelia-basin",
          visual: "resident-base",
          physics: true,
          livingVisual: "unloaded",
          livingPhysics: false,
          npc: "inactive",
          wildlife: "inactive",
        };
        this.chunks.set(key, chunk);
        this.centers.push({ chunk, x: x * 64, z: z * 64 });
      }
  }
  /** Same spatial registry for new authored regions; no fake resident terrain flag. */
  public registerExpansion(): void {
    for (const r of EXPANSION_REGIONS)
      for (let z = r.bounds[1] + 32; z < r.bounds[3]; z += 64)
        for (let x = r.bounds[0] + 32; x < r.bounds[2]; x += 64) {
          const key = this.chunkKey(x, z);
          const chunk: ChunkActivation = {
            key,
            regionId: r.id,
            visual: "unloaded",
            physics: false,
            livingVisual: "unloaded",
            livingPhysics: false,
            npc: "inactive",
            wildlife: "inactive",
          };
          this.chunks.set(key, chunk);
          this.centers.push({ chunk, x, z });
        }
  }
  public tier(
    distance: number,
    previous: SimulationTier = "inactive",
  ): SimulationTier {
    if (previous === "full" && distance < this.fullDistance + 10) return "full";
    if (
      previous === "simplified" &&
      distance > this.fullDistance &&
      distance < this.simplifiedDistance + 10
    )
      return "simplified";
    return distance <= this.fullDistance
      ? "full"
      : distance <= this.simplifiedDistance
        ? "simplified"
        : "inactive";
  }
  public step(x: number, z: number, bytes: number): void {
    this.memoryPressure = bytes > this.memoryBudgetBytes;
    for (const center of this.centers) {
      const c = center.chunk;
      const distance = Math.hypot(center.x - x, center.z - z);
      c.npc = c.wildlife = this.tier(distance, c.npc);
      c.livingVisual = "unloaded";
      c.livingPhysics = false;
    }
  }
  public observeActor(
    x: number,
    z: number,
    loaded: boolean,
    pending: boolean,
    physics: boolean,
  ): void {
    const chunk = this.chunks.get(this.chunkKey(x, z));
    if (!chunk) return;
    if (loaded) chunk.livingVisual = "loaded";
    else if (pending && chunk.livingVisual !== "loaded")
      chunk.livingVisual = "loading";
    chunk.livingPhysics ||= physics;
  }
  public chunkKey(x: number, z: number): string {
    return `${Math.floor((x + 32) / 64)}:${Math.floor((z + 32) / 64)}`;
  }
  public snapshot(): string[] {
    return [...this.chunks.values()]
      .filter((c) => c.npc !== "inactive")
      .map((c) => c.key);
  }
}
