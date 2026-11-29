import { describe, expect, it } from "vitest";
import { EventBus } from "../src/core/EventBus";
import type { EngineEventMap } from "../src/core/EngineEvents";
import { RpgService } from "../src/gameplay/rpg/RpgService";
import {
  freshRpgState,
  RpgPersistence,
  validateRpgState,
} from "../src/gameplay/rpg/RpgPersistence";
import { MemoryWorldSave, packSave } from "../src/persistence/WorldSaveStore";
import { DialogueService } from "../src/gameplay/rpg/DialogueService";
import { levelForXp } from "../src/gameplay/rpg/ProgressionService";
const create = () =>
  new RpgService(freshRpgState(), new EventBus<EngineEventMap>());
function expedition(s: RpgService) {
  s.talk("mira");
  s.dialogue.choose(1);
  s.dialogue.choose(0);
  s.quests.signal("reach", "proving-ring");
  s.defeated("proving-ring-duelist");
  s.landmark("landmark-helios-terminal");
}
describe("M7 RPG domains", () => {
  it("starts with owned starter gear and no counterfeit objectives", () => {
    const s = create();
    expect(s.inventory.quantity("blade")).toBe(1);
    expect(s.state.equipment.weapon).toBe("blade");
    expect(s.quests.get("unsent")).toBeUndefined();
    expect(s.stats).toEqual({ maxHealth: 240, attack: 28, defense: 0 });
  });
  it("requires acceptance, sequential objectives, and a real return conversation", () => {
    const s = create();
    s.landmark("landmark-helios-terminal");
    expect(s.inventory.quantity("seed")).toBe(0);
    s.accept("unsent");
    s.defeated("early");
    s.landmark("landmark-helios-terminal");
    expect(s.quests.get("unsent")?.progress.sentinel).toBeUndefined();
    expect(s.quests.get("unsent")?.status).toBe("active");
    s.quests.signal("reach", "proving-ring");
    s.defeated("next");
    s.landmark("landmark-helios-terminal");
    expect(s.quests.get("unsent")?.status).toBe("ready");
    expect(s.inventory.quantity("seed")).toBe(1);
    expect(s.state.claimed).not.toContain("quest:unsent");
    s.talk("mira");
    s.dialogue.choose(0);
    expect(s.quests.get("unsent")?.status).toBe("completed");
    expect(s.state.choices.message).toBe("share");
  });
  it("completes opening story, persists choices, and grants each reward exactly once", () => {
    const s = create();
    expedition(s);
    s.talk("mira");
    s.dialogue.choose(1);
    const xp = s.state.xp;
    expect(s.state.choices.message).toBe("archive");
    expect(s.inventory.quantity("needle")).toBe(1);
    expect(s.turnIn("unsent")).toBe(false);
    const restored = validateRpgState(JSON.parse(JSON.stringify(s.state)))!;
    expect(restored).not.toBeNull();
    const next = new RpgService(restored, new EventBus<EngineEventMap>());
    next.defeated("proving-ring-duelist");
    next.landmark("landmark-helios-terminal");
    next.talk("mira");
    expect(next.dialogue.current?.id).toBe("mira_archived");
    expect(next.state.xp).toBe(xp);
    expect(next.inventory.quantity("seed")).toBe(1);
  });
  it("registers main, side and prerequisite-gated exploration surveys", () => {
    const s = create();
    expect(s.accept("atlas")).toBe(false);
    expect(s.accept("well")).toBe(true);
    s.landmark("landmark-windchime-well");
    expect(s.quests.get("well")?.status).toBe("ready");
    s.talk("oren");
    s.dialogue.choose(0);
    expect(s.quests.get("well")?.status).toBe("completed");
    expect(s.inventory.quantity("coat")).toBe(1);
  });
  it("counts unique landmark discoveries, including those before atlas acceptance", () => {
    const s = create();
    s.landmark("a");
    s.landmark("a");
    expedition(s);
    s.talk("mira");
    s.dialogue.choose(0);
    expect(s.quests.get("atlas")?.progress.places).toBe(2);
    s.landmark("b");
    expect(s.quests.get("atlas")?.status).toBe("completed");
    const xp = s.state.xp;
    s.landmark("b");
    expect(s.state.xp).toBe(xp);
  });
  it("supports history, pinning, failure and retry only for optional side quests", () => {
    const s = create();
    s.accept("well");
    expect(s.quests.fail("well", "Survey postponed")).toBe(true);
    expect(s.quests.get("well")?.history.at(-1)).toBe("Survey postponed");
    expect(s.accept("well")).toBe(true);
    s.quests.pin(null);
    expect(s.state.pinned).toBeNull();
    s.accept("unsent");
    expect(s.quests.fail("unsent", "No")).toBe(false);
  });
  it("advances world-event objectives and grants a single event conclusion reward", () => {
    const s = create();
    expedition(s);
    s.talk("mira");
    s.dialogue.choose(0);
    s.quests.signal("event", "windchime-evening-circle");
    expect(s.quests.get("circle")?.status).toBe("completed");
    const xp = s.state.xp;
    s.quests.signal("event", "windchime-evening-circle");
    expect(s.state.xp).toBe(xp);
  });
  it("validates quantities, stack caps, capacity, sorting and filtering", () => {
    const s = create();
    expect(s.inventory.add([{ id: "dew", quantity: 17 }])).toBe(true);
    expect(s.inventory.add([{ id: "dew", quantity: 1 }])).toBe(false);
    expect(s.inventory.add([{ id: "missing", quantity: 1 }])).toBe(false);
    expect(s.inventory.remove("dew", -1)).toBe(false);
    expect(s.inventory.remove("dew", 20)).toBe(true);
    expect(s.inventory.quantity("dew")).toBe(0);
    expect(s.inventory.list("equipment").map((i) => i.id)).toEqual(["blade"]);
    expect(s.inventory.remove("blade", 1)).toBe(false);
  });
  it("atomically refuses reward bundles if an item cannot fit, without claiming XP", () => {
    const s = create();
    s.inventory.add([{ id: "dew", quantity: 17 }]);
    expect(
      s.rewards.grant("full", {
        xp: 100,
        items: [
          { id: "dew", quantity: 1 },
          { id: "alloy", quantity: 1 },
        ],
      }),
    ).toBe(false);
    expect(s.state.xp).toBe(0);
    expect(s.state.claimed).not.toContain("full");
    expect(s.inventory.quantity("alloy")).toBe(0);
    s.inventory.remove("dew", 1);
    expect(
      s.rewards.grant("full", { xp: 100, items: [{ id: "dew", quantity: 1 }] }),
    ).toBe(true);
  });
  it("equips only owned compatible pieces, replaces and unequips without duplication", () => {
    const s = create();
    expect(s.inventory.equip("dew")).toBe(false);
    expect(s.inventory.equip("needle")).toBe(false);
    s.inventory.add([
      { id: "needle", quantity: 1 },
      { id: "coat", quantity: 1 },
    ]);
    s.equip("needle");
    s.equip("coat");
    expect(s.stats).toEqual({ maxHealth: 275, attack: 38, defense: 6 });
    expect(s.inventory.quantity("blade")).toBe(1);
    expect(s.inventory.quantity("needle")).toBe(1);
    expect(s.inventory.unequip("weapon")).toBe(true);
    expect(s.stats.attack).toBe(22);
  });
  it("derives levels from configurable XP thresholds and emits each gained level", () => {
    const bus = new EventBus<EngineEventMap>(),
      levels: number[] = [];
    bus.on("rpg:level-up", (e) => levels.push(e.level));
    const s = new RpgService(freshRpgState(), bus);
    s.progression.addXp(620);
    expect(levels).toEqual([2, 3, 4]);
    expect(s.stats.maxHealth).toBe(312);
    expect(s.stats.attack).toBe(40);
    expect(levelForXp(119)).toBe(1);
    expect(levelForXp(120)).toBe(2);
  });
  it("supports conditional dialogue choices, speakers, sequences and blocked actions", () => {
    let permitted = false,
      actions = 0;
    const d = new DialogueService(
      {
        start: {
          speaker: "One",
          text: "Question",
          choices: [
            { label: "Yes", condition: "ready", action: "go", next: "end" },
            { label: "Wait" },
          ],
        },
        end: { speaker: "Two", text: "Answer", choices: [{ label: "Done" }] },
      },
      () => permitted,
      () => {
        actions++;
        return true;
      },
      () => {},
    );
    d.open("start");
    expect(d.current?.choices.length).toBe(1);
    permitted = true;
    d.open("start");
    d.choose(0);
    expect(d.current?.speaker).toBe("Two");
    expect(actions).toBe(1);
    d.choose(0);
    expect(d.current).toBeNull();
  });
  it("validates version, bounded state, ownership, quest progress, and completed reward ledger", () => {
    const s = freshRpgState();
    expect(validateRpgState(s)).not.toBeNull();
    for (const patch of [
      { schemaVersion: 99 },
      { xp: NaN },
      { inventory: [{ id: "dew", quantity: -1 }] },
      { equipment: { head: "blade" } },
      { position: { x: Infinity, z: 0 } },
      { pinned: "unknown" },
      { claimed: ["a", "a"] },
    ])
      expect(validateRpgState({ ...s, ...patch })).toBeNull();
    expect(
      validateRpgState({
        ...s,
        quests: { unsent: { status: "completed", progress: {}, history: [] } },
      }),
    ).toBeNull();
  });
  it("roundtrips IndexedDB-shaped save envelopes and restores valid backup on corruption", async () => {
    const backend = new MemoryWorldSave(),
      s = create();
    expedition(s);
    const writer = new RpgPersistence(
      backend,
      () => s.state,
      () => {},
    );
    await writer.flush();
    const reader = new RpgPersistence(backend, freshRpgState, () => {});
    expect(
      (await reader.load()).inventory.find((i) => i.id === "seed")?.quantity,
    ).toBe(1);
    const broken = new MemoryWorldSave();
    broken.read = async () => ({
      current: { json: "corrupt", checksum: "bad" },
      backup: packSave(s.state),
    });
    const recovery = new RpgPersistence(broken, freshRpgState, () => {});
    expect((await recovery.load()).quests.unsent?.status).toBe("ready");
    expect(recovery.status).toBe("Backup restored");
  });
  it("fails gracefully when storage is denied without losing in-memory progress", async () => {
    const backend = new MemoryWorldSave();
    backend.read = async () => {
      throw Error("denied");
    };
    backend.write = async () => {
      throw Error("full");
    };
    const p = new RpgPersistence(backend, freshRpgState, () => {});
    expect(await p.load()).toEqual(freshRpgState());
    expect(p.status).toContain("unavailable");
    await p.flush();
    expect(p.status).toContain("Save failed");
  });
});
