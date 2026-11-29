import { QUESTS, QUEST_BY_ID } from "./RpgContent";
import type { ObjectiveKind, QuestRecord, RpgState } from "./RpgTypes";
/** Pure event-fed quest journal. No DOM or engine access. */
export class QuestService {
  public constructor(
    private state: RpgState,
    private changed: () => void,
    private ready: (id: string) => void,
  ) {}
  public get(id: string): QuestRecord | undefined {
    return this.state.quests[id];
  }
  public available(id: string): boolean {
    const q = QUEST_BY_ID[id];
    return (
      !!q && q.prerequisites.every((p) => this.get(p)?.status === "completed")
    );
  }
  public activate(id: string): boolean {
    if (
      !this.available(id) ||
      (this.get(id) && this.get(id)?.status !== "failed")
    )
      return false;
    this.state.quests[id] = {
      status: "active",
      progress: {},
      history: ["Survey accepted"],
    };
    this.state.pinned = id;
    this.changed();
    return true;
  }
  public signal(kind: ObjectiveKind, target: string, amount = 1): void {
    if (!Number.isInteger(amount) || amount < 1) return;
    for (const q of QUESTS) {
      const record = this.get(q.id);
      if (record?.status !== "active") continue;
      let dirty = false;
      for (const o of q.objectives) {
        if (o.kind !== kind || (o.target !== "*" && o.target !== target))
          continue;
        if (o.after) {
          const prior = q.objectives.find((p) => p.id === o.after)!;
          if ((record.progress[prior.id] ?? 0) < prior.count) continue;
        }
        const previous = record.progress[o.id] ?? 0;
        record.progress[o.id] = Math.min(o.count, previous + amount);
        if (record.progress[o.id] !== previous) {
          dirty = true;
          record.history.push(
            `${o.label}: ${record.progress[o.id]}/${o.count}`,
          );
        }
      }
      if (dirty) {
        if (
          q.objectives.every((o) => (record.progress[o.id] ?? 0) >= o.count)
        ) {
          record.status = "ready";
          record.history.push("All objectives fulfilled");
        }
        this.changed();
        if (record.status === "ready") this.ready(q.id);
      }
    }
  }
  public complete(id: string): boolean {
    const r = this.get(id);
    if (r?.status !== "ready") return false;
    r.status = "completed";
    r.history.push("Survey concluded • reward received");
    this.changed();
    return true;
  }
  public fail(id: string, reason: string): boolean {
    const r = this.get(id);
    if (r?.status !== "active" || QUEST_BY_ID[id]?.category !== "side")
      return false;
    r.status = "failed";
    r.history.push(reason.slice(0, 160));
    this.changed();
    return true;
  }
  public pin(id: string | null): void {
    if (id !== null && !this.get(id)) return;
    this.state.pinned = id;
    this.changed();
  }
  public next(id = this.state.pinned) {
    const q = id ? QUEST_BY_ID[id] : undefined;
    const r = id ? this.get(id) : undefined;
    return q?.objectives.find((o) => (r?.progress[o.id] ?? 0) < o.count);
  }
}
