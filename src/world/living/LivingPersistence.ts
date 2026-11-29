import type { SaveBackend } from "../../persistence/WorldSaveStore";
import { packSave, unpackSave } from "../../persistence/WorldSaveStore";
import type { ActorRecord, ActorState } from "./LivingTypes";
import { WEATHER_IDS, type Atmosphere, type WeatherId } from "./WorldState";
import type { WorldEventRecord } from "./WorldEvents";
export interface LivingSnapshot {
  schemaVersion: 1 | 2;
  regionId: "aurelia-basin" | "ar0xia-world";
  elapsedDays: number;
  dayDurationSec: number;
  weather: {
    target: WeatherId;
    current: Atmosphere;
    remainingSec: number;
    seed: number;
  };
  actors: ActorRecord[];
  events: WorldEventRecord[];
  activeChunks: string[];
}
const STATES: readonly ActorState[] = [
  "idle",
  "walking",
  "running",
  "talking",
  "working",
  "sitting",
  "looking",
  "investigating",
  "reacting",
  "returning",
  "grazing",
  "drinking",
  "resting",
  "fleeing",
];
const finite = (n: unknown, lo: number, hi: number): n is number =>
  typeof n === "number" && Number.isFinite(n) && n >= lo && n <= hi;
export function validateLivingSnapshot(raw: unknown): raw is LivingSnapshot {
  if (!raw || typeof raw !== "object") return false;
  const v = raw as LivingSnapshot;
  if (
    (v.schemaVersion !== 1 && v.schemaVersion !== 2) ||
    !["aurelia-basin", "ar0xia-world"].includes(v.regionId) ||
    !finite(v.elapsedDays, 0, 1e7) ||
    !finite(v.dayDurationSec, 60, 86400)
  )
    return false;
  const w = v.weather;
  if (
    !w ||
    !WEATHER_IDS.includes(w.target) ||
    !finite(w.remainingSec, -10000, 10000) ||
    !finite(w.seed, 0, 4294967295) ||
    !w.current
  )
    return false;
  if (
    !["rain", "cloud", "fog", "wind", "wetness"].every((k) =>
      finite(w.current[k as keyof Atmosphere], 0, 1),
    )
  )
    return false;
  if (
    !Array.isArray(v.actors) ||
    v.actors.length > 512 ||
    !Array.isArray(v.events) ||
    v.events.length > 128 ||
    !Array.isArray(v.activeChunks) ||
    v.activeChunks.length > 243
  )
    return false;
  const ids = new Set<string>();
  for (const a of v.actors) {
    if (
      !a ||
      typeof a.id !== "string" ||
      a.id.length > 80 ||
      ids.has(a.id) ||
      !STATES.includes(a.state)
    )
      return false;
    ids.add(a.id);
    for (const k of ["x", "z", "targetX", "targetZ"] as const)
      if (!finite(a[k], -900, 900)) return false;
    if (
      !finite(a.y, -20, 100) ||
      !finite(a.yaw, -100, 100) ||
      !finite(a.timer, -1e6, 1e6) ||
      !finite(a.routineHour, -1, 24) ||
      !finite(a.seed, 0, 4294967295)
    )
      return false;
  }
  return (
    v.events.every(
      (e) =>
        e &&
        [
          "windchime-evening-circle",
          "mirrorpool-drinking-herd",
          "storm-shelter",
        ].includes(e.id) &&
        finite(e.day, 0, 1e7) &&
        ["active", "completed"].includes(e.status) &&
        finite(e.remainingSec, -10000, 10000),
    ) &&
    v.activeChunks.every(
      (c) =>
        typeof c === "string" &&
        /^-?(?:[0-9]|1[0-3]):-?(?:[0-9]|1[0-3])$/.test(c),
    )
  );
}
export class LivingPersistence {
  public status = "not-loaded";
  private writing: Promise<void> | null = null;
  private queued: LivingSnapshot | null = null;
  public constructor(private readonly backend: SaveBackend) {}
  public async load(): Promise<LivingSnapshot | null> {
    try {
      const slots = (await this.backend.read()) as
        | { current?: unknown; backup?: unknown }
        | undefined;
      for (const slot of [slots?.current, slots?.backup]) {
        const value = unpackSave(slot);
        if (validateLivingSnapshot(value)) {
          this.status = "restored";
          return value;
        }
      }
      this.status = "new-world";
      return null;
    } catch {
      this.status = "storage-unavailable";
      return null;
    }
  }
  public save(snapshot: LivingSnapshot): Promise<void> {
    // Serialize writes; newest checkpoint wins if another save arrives during an IDB transaction.
    this.queued = structuredClone(snapshot);
    if (this.writing) return this.writing;
    this.writing = (async () => {
      while (this.queued) {
        const value = this.queued;
        this.queued = null;
        try {
          await this.backend.write(packSave(value));
          this.status = "saved";
        } catch {
          this.status = "save-error";
        }
      }
    })().finally(() => {
      this.writing = null;
    });
    return this.writing;
  }
  public async close(): Promise<void> {
    await this.writing;
    this.backend.close();
  }
}
