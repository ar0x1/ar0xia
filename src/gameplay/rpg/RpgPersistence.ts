import { inPlayableWorld } from "../../world/WorldRegions";
import {
  packSave,
  unpackSave,
  type SaveBackend,
} from "../../persistence/WorldSaveStore";
import { ITEMS, QUEST_BY_ID } from "./RpgContent";
import type { RpgState } from "./RpgTypes";
export function freshRpgState(): RpgState {
  return {
    schemaVersion: 2,
    inventory: [
      { id: "blade", quantity: 1 },
      { id: "dew", quantity: 3 },
    ],
    equipment: { weapon: "blade" },
    xp: 0,
    quests: {},
    pinned: null,
    claimed: [],
    discoveries: [],
    choices: {},
    position: null,
  };
}
const record = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const strings = (v: unknown, max: number): v is string[] =>
  Array.isArray(v) &&
  v.length <= max &&
  v.every((s) => typeof s === "string" && s.length <= 160) &&
  new Set(v).size === v.length;
/** Strict schema validation; derived stats/levels are never trusted from disk. M6 stays in its own unchanged database. */
export function validateRpgState(v: unknown): RpgState | null {
  if (
    !record(v) ||
    (v.schemaVersion !== 1 && v.schemaVersion !== 2) ||
    !Number.isInteger(v.xp) ||
    (v.xp as number) < 0 ||
    (v.xp as number) > 100000
  )
    return null;
  if (
    !Array.isArray(v.inventory) ||
    v.inventory.length > 24 ||
    !record(v.equipment) ||
    !record(v.quests) ||
    !record(v.choices)
  )
    return null;
  const seen = new Set<string>();
  for (const i of v.inventory) {
    if (
      !record(i) ||
      typeof i.id !== "string" ||
      !ITEMS[i.id] ||
      seen.has(i.id) ||
      !Number.isInteger(i.quantity) ||
      (i.quantity as number) < 1 ||
      (i.quantity as number) > ITEMS[i.id]!.stack
    )
      return null;
    seen.add(i.id);
  }
  for (const [slot, id] of Object.entries(v.equipment))
    if (typeof id !== "string" || !seen.has(id) || ITEMS[id]?.slot !== slot)
      return null;
  if (!strings(v.claimed, 4096) || !strings(v.discoveries, 100)) return null;
  if (Object.keys(v.quests).length > 32) return null;
  for (const [id, q] of Object.entries(v.quests)) {
    const def = QUEST_BY_ID[id];
    if (
      !def ||
      !record(q) ||
      !["active", "ready", "completed", "failed"].includes(String(q.status)) ||
      !record(q.progress) ||
      !Array.isArray(q.history) ||
      q.history.length > 80 ||
      !q.history.every((h) => typeof h === "string" && h.length <= 180)
    )
      return null;
    for (const [key, n] of Object.entries(q.progress)) {
      const o = def.objectives.find((o) => o.id === key);
      if (
        !o ||
        !Number.isInteger(n) ||
        (n as number) < 0 ||
        (n as number) > o.count
      )
        return null;
    }
    if (
      (q.status === "ready" || q.status === "completed") &&
      !def.objectives.every(
        (o) => (q.progress as Record<string, number>)[o.id] === o.count,
      )
    )
      return null;
    if (
      q.status === "completed" &&
      !(v.claimed as string[]).includes(`quest:${id}`)
    )
      return null;
  }
  if (
    v.pinned !== null &&
    (typeof v.pinned !== "string" || !v.quests[v.pinned])
  )
    return null;
  if (
    Object.keys(v.choices).length > 32 ||
    Object.entries(v.choices).some(
      ([k, x]) => k.length > 80 || typeof x !== "string" || x.length > 160,
    )
  )
    return null;
  if (
    v.position !== null &&
    (!record(v.position) ||
      typeof v.position.x !== "number" ||
      typeof v.position.z !== "number" ||
      !inPlayableWorld(v.position.x, v.position.z))
  )
    return null;
  return { ...structuredClone(v), schemaVersion: 2 } as unknown as RpgState;
}
export class RpgPersistence {
  public status = "New journey";
  private enabled = true;
  /** Title must not create/overwrite a journey before the player enters it. */
  public setSavingEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled && this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
  private timer: ReturnType<typeof setTimeout> | null = null;
  private writing: Promise<void> = Promise.resolve();
  private disposed = false;
  public constructor(
    private backend: SaveBackend,
    private state: () => RpgState,
    private changed: () => void,
  ) {}
  public async load(): Promise<RpgState> {
    try {
      const data = await this.backend.read();
      if (record(data))
        for (const key of ["current", "backup"]) {
          const valid = validateRpgState(unpackSave(data[key]));
          if (valid) {
            this.status =
              key === "current" ? "Journey restored" : "Backup restored";
            return valid;
          }
        }
      this.status = "New journey";
    } catch {
      this.status = "Storage unavailable • session only";
    }
    return freshRpgState();
  }
  public schedule(): void {
    if (this.disposed || !this.enabled) return;
    if (this.timer) clearTimeout(this.timer);
    this.status = "Unsaved changes";
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, 700);
  }
  public async flush(): Promise<void> {
    if (!this.enabled) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const snapshot = packSave(this.state());
    this.writing = this.writing.then(async () => {
      try {
        await this.backend.write(snapshot);
        this.status = "Journey saved";
      } catch {
        this.status = "Save failed • progress is in memory";
      }
      this.changed();
    });
    await this.writing;
  }
  public async dispose(): Promise<void> {
    this.disposed = true;
    await this.flush();
    this.backend.close();
  }
}
