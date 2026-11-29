import {
  IndexedWorldSave,
  unpackSave,
  packSave,
} from "../../persistence/WorldSaveStore";
import { validateRpgState } from "../../gameplay/rpg/RpgPersistence";
import {
  validateLivingSnapshot,
  type LivingSnapshot,
} from "../../world/living/LivingPersistence";
import type { RpgState } from "../../gameplay/rpg/RpgTypes";
import { regionAt } from "../../world/WorldRegions";
import { QUEST_BY_ID } from "../../gameplay/rpg/RpgContent";
import { LEVEL_CURVE } from "../../gameplay/rpg/ProgressionService";
export type SaveSlot = "current" | "backup";
export interface MenuCheckpoint {
  version: 1;
  rpg: RpgState;
  living: LivingSnapshot | null;
  thumbnail: Blob | null;
  playSeconds: number;
  savedAt: number;
}
export function formatSaveCard(
  rpg: RpgState,
  living: LivingSnapshot | null,
  seconds: number | null,
): string {
  const pos = rpg.position ?? { x: 20, z: 12 },
    region = regionAt(pos.x, pos.z)?.name ?? "Aurelia Resonance Basin";
  let level = 1;
  for (let i = 1; i < LEVEL_CURVE.length; i++)
    if (rpg.xp >= (LEVEL_CURVE[i] ?? Infinity)) level = i + 1;
  const time = living
    ? `${String(Math.floor((living.elapsedDays % 1) * 24)).padStart(2, "0")}:${String(Math.floor((living.elapsedDays * 1440) % 60)).padStart(2, "0")} · ${living.weather.target}`
    : "Clock not recorded";
  const questId = rpg.pinned ?? Object.keys(rpg.quests).at(-1);
  return `${region} · Wayfarer Lv. ${level}\n${seconds === null ? "Playtime not recorded" : `${Math.floor(seconds / 3600)}h ${Math.floor(seconds / 60) % 60}m played`} · ${time}\n${questId ? (QUEST_BY_ID[questId]?.title ?? "Unpinned journey") : "The Unsent Season"}`;
}
function checkpoint(raw: unknown): MenuCheckpoint | null {
  if (!raw || typeof raw !== "object") return null;
  const v = raw as Partial<MenuCheckpoint>,
    rpg = validateRpgState(v.rpg);
  if (
    v.version !== 1 ||
    !rpg ||
    (v.living !== null && !validateLivingSnapshot(v.living))
  )
    return null;
  return {
    version: 1,
    rpg,
    living: v.living ?? null,
    thumbnail:
      v.thumbnail instanceof Blob && v.thumbnail.size < 1_000_000
        ? v.thumbnail
        : null,
    playSeconds:
      typeof v.playSeconds === "number" && Number.isFinite(v.playSeconds)
        ? Math.max(0, v.playSeconds)
        : 0,
    savedAt: typeof v.savedAt === "number" ? v.savedAt : 0,
  };
}
/** Sidecar pairs explicit checkpoints with optional thumbnails; historical databases stay readable. */
export class SaveRepository {
  private meta = new IndexedWorldSave("ar0xia-menu-checkpoints");
  public async list(): Promise<Record<SaveSlot, MenuCheckpoint | null>> {
    const [meta, rpg, living] = await Promise.all([
      this.meta.read(),
      this.readLegacy("ar0xia-rpg"),
      this.readLegacy("ar0xia-world"),
    ]);
    const m = meta as Record<string, unknown>,
      out: Record<SaveSlot, MenuCheckpoint | null> = {
        current: null,
        backup: null,
      };
    for (const slot of ["current", "backup"] as const) {
      const state = validateRpgState(unpackSave(rpg[slot]));
      if (!state) continue;
      const side = checkpoint(m?.[slot]),
        l = unpackSave(living[slot]);
      out[slot] =
        side && JSON.stringify(side.rpg) === JSON.stringify(state)
          ? side
          : {
              version: 1,
              rpg: state,
              living: validateLivingSnapshot(l) ? l : null,
              thumbnail: null,
              playSeconds: side?.playSeconds ?? 0,
              savedAt: 0,
            };
    }
    return out;
  }
  private async readLegacy(name: string): Promise<Record<string, unknown>> {
    const db = new IndexedWorldSave(name);
    try {
      return (await db.read()) as Record<string, unknown>;
    } finally {
      db.close();
    }
  }
  public async capture(value: MenuCheckpoint): Promise<void> {
    await this.meta.write(value);
  }
  public async load(slot: SaveSlot): Promise<MenuCheckpoint> {
    const value = (await this.list())[slot];
    if (!value) throw new Error("Checkpoint is missing or invalid");
    return value;
  }
  public async remove(slot: SaveSlot): Promise<void> {
    for (const name of [
      "ar0xia-rpg",
      "ar0xia-world",
      "ar0xia-menu-checkpoints",
    ])
      await this.mutate(name, slot, undefined);
  }
  private async mutate(
    name: string,
    slot: SaveSlot,
    value: unknown,
  ): Promise<void> {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open(name, 1);
      r.onupgradeneeded = () => r.result.createObjectStore("checkpoints");
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction("checkpoints", "readwrite");
        const s = tx.objectStore("checkpoints");
        if (value === undefined) s.delete(slot);
        else s.put(value, slot);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  }
  public validateImport(text: string): void {
    if (text.length > 4_000_000) throw new Error("Save exceeds 4 MB limit");
    const raw: unknown = JSON.parse(text),
      v =
        raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
    if (!validateRpgState(v.rpg ?? unpackSave(raw) ?? raw))
      throw new Error("Invalid or unsupported RPG save");
    if (
      v.living !== undefined &&
      v.living !== null &&
      !validateLivingSnapshot(v.living)
    )
      throw new Error("Invalid world snapshot");
  }
  public async seed(
    rpg: RpgState,
    living: LivingSnapshot | null,
  ): Promise<void> {
    await this.mutate("ar0xia-rpg", "current", packSave(rpg));
    if (living) await this.mutate("ar0xia-world", "current", packSave(living));
    await this.mutate("ar0xia-menu-checkpoints", "current", {
      version: 1,
      rpg,
      living,
      thumbnail: null,
      playSeconds: 0,
      savedAt: Date.now(),
    });
  }
  public async importJSON(text: string): Promise<void> {
    this.validateImport(text);
    if (text.length > 4_000_000) throw new Error("Save exceeds 4 MB limit");
    const v: unknown = JSON.parse(text),
      wrapped =
        v && typeof v === "object" ? (v as Record<string, unknown>) : {};
    const raw = wrapped.rpg ?? unpackSave(v) ?? v,
      rpg = validateRpgState(raw);
    if (!rpg) throw new Error("Invalid or unsupported RPG save");
    const living = wrapped.living;
    if (
      living !== undefined &&
      living !== null &&
      !validateLivingSnapshot(living)
    )
      throw new Error("Invalid world snapshot");
    const db = new IndexedWorldSave("ar0xia-rpg");
    try {
      await db.write(packSave(rpg));
    } finally {
      db.close();
    }
    if (validateLivingSnapshot(living)) {
      const world = new IndexedWorldSave("ar0xia-world");
      try {
        await world.write(packSave(living));
      } finally {
        world.close();
      }
    }
    await this.capture({
      version: 1,
      rpg,
      living: validateLivingSnapshot(living) ? living : null,
      playSeconds: 0,
      savedAt: Date.now(),
      thumbnail: null,
    });
  }
  public async exportJSON(slot: SaveSlot): Promise<string> {
    const v = await this.load(slot);
    return JSON.stringify({ ...v, thumbnail: null }, null, 2);
  }
  public async wipe(keepBackup = false): Promise<void> {
    if (keepBackup) {
      const current = (await this.list()).current;
      if (current) {
        await this.mutate("ar0xia-rpg", "backup", packSave(current.rpg));
        if (current.living)
          await this.mutate("ar0xia-world", "backup", packSave(current.living));
        await this.mutate("ar0xia-menu-checkpoints", "backup", current);
      }
    } else await this.remove("backup");
    await this.remove("current");
  }
  public dispose(): void {
    this.meta.close();
  }
}
