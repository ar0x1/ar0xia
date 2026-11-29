import type { EngineEventMap } from "../../core/EngineEvents";
import type { EventBus } from "../../core/EventBus";
import { ITEMS, QUESTS, QUEST_BY_ID } from "./RpgContent";
import { DIALOGUES } from "./DialogueContent";
import { DialogueService } from "./DialogueService";
import { InventoryService } from "./InventoryService";
import { ProgressionService } from "./ProgressionService";
import { QuestService } from "./QuestService";
import { RewardService } from "./RewardService";
import type { FeedbackKind, RpgState } from "./RpgTypes";
/** UI-independent RPG aggregate. The engine adapter is the only consumer of world events. */
export class RpgService {
  public readonly inventory: InventoryService;
  public readonly progression: ProgressionService;
  public readonly quests: QuestService;
  public readonly rewards: RewardService;
  public readonly dialogue: DialogueService;
  public constructor(
    public readonly state: RpgState,
    private bus: EventBus<EngineEventMap>,
  ) {
    this.inventory = new InventoryService(state, () => this.changed());
    this.progression = new ProgressionService(
      state,
      () => this.changed(),
      (level) => {
        this.bus.emit("rpg:level-up", { level });
        this.feedback("level", `Level ${level} • your journey takes root`);
      },
    );
    this.rewards = new RewardService(
      state,
      this.inventory,
      this.progression,
      () => this.changed(),
    );
    this.quests = new QuestService(
      state,
      () => this.changed(),
      (id) => {
        this.feedback(
          "quest",
          `${QUEST_BY_ID[id]!.title} • ${QUEST_BY_ID[id]!.turnIn ? "Return to " + QUEST_BY_ID[id]!.turnIn : "Survey complete"}`,
        );
        if (!QUEST_BY_ID[id]!.turnIn) this.turnIn(id);
      },
    );
    this.dialogue = new DialogueService(
      DIALOGUES,
      (key) => this.condition(key),
      (key) => this.action(key),
      () => this.bus.emit("rpg:dialogue-changed", {}),
    );
  }
  public changed(): void {
    this.bus.emit("rpg:changed", {});
  }
  public feedback(kind: FeedbackKind, text: string): void {
    this.bus.emit("rpg:feedback", { kind, text });
  }
  public get stats() {
    return this.progression.stats(this.inventory.bonuses());
  }
  private condition(key: string): boolean {
    const [id, status] = key.split(":");
    return this.quests.get(id!)?.status === status;
  }
  public talk(id: string): void {
    this.quests.signal("talk", id);
    if (id === "mira") {
      const status = this.quests.get("unsent")?.status;
      this.dialogue.open(
        status === "completed"
          ? this.state.choices.message === "archive"
            ? "mira_archived"
            : "mira_shared"
          : status === "ready"
            ? "mira_return"
            : status === "active"
              ? "mira_active"
              : "mira_intro",
      );
    } else if (id === "oren") {
      const s = this.quests.get("well")?.status;
      this.dialogue.open(
        s === "completed"
          ? "oren_done"
          : s === "ready"
            ? "oren_return"
            : s === "active"
              ? "oren_active"
              : "oren_intro",
      );
    } else this.dialogue.open(id);
    this.feedback("dialogue", "");
  }
  public accept(id: string): boolean {
    if (!this.quests.activate(id)) return false;
    const giver = QUEST_BY_ID[id]?.turnIn;
    if (giver) this.quests.signal("talk", giver);
    // Atlas counts only unique, already-attuned places; never loses pre-accept exploration.
    if (id === "atlas" && this.state.discoveries.length)
      this.quests.signal("discover", "*", this.state.discoveries.length);
    // Previously completed discoveries remain valid when a regional survey is accepted later.
    const regional = [
      "rain-names",
      "quiet-shore",
      "dry-pages",
      "grounded",
      "bell-warden",
    ].includes(id);
    if (regional) {
      for (const objective of QUEST_BY_ID[id]!.objectives) {
        if (
          objective.kind === "interact" &&
          this.state.discoveries.includes(objective.target)
        )
          this.quests.signal("interact", objective.target);
        if (
          objective.kind === "defeat" &&
          this.state.claimed.includes(`enemy:${objective.target}`)
        )
          this.quests.signal("defeat", objective.target);
      }
    }
    this.feedback("quest", `New survey • ${QUEST_BY_ID[id]!.title}`);
    return true;
  }
  public turnIn(id: string): boolean {
    if (this.quests.get(id)?.status !== "ready") return false;
    if (!this.rewards.grant(`quest:${id}`, QUEST_BY_ID[id]!.reward)) {
      this.feedback("item", "Make room in your satchel, then speak again.");
      return false;
    }
    this.quests.complete(id);
    this.feedback("quest", `Survey concluded • ${QUEST_BY_ID[id]!.title}`);
    if (id === "unsent")
      for (const q of QUESTS.filter(
        (q) => q.category === "exploration" || q.id === "circle",
      ))
        if (
          ![
            "rain-names",
            "quiet-shore",
            "dry-pages",
            "grounded",
            "bell-warden",
          ].includes(q.id)
        )
          this.accept(q.id);
    return true;
  }
  private action(key: string): boolean {
    const [action, id] = key.split(":");
    if (action === "accept") return this.accept(id!);
    if (action === "turnin") return this.turnIn(id!);
    if (action === "finish") {
      if (!this.turnIn("unsent")) return false;
      this.state.choices.message = id!;
      this.changed();
      return true;
    }
    return false;
  }
  public defeated(spawnId: string): void {
    this.quests.signal("defeat", spawnId);
    // Preserve original basin objectives without regional enemies counterfeiting them.
    if (!spawnId.startsWith("nacre-") && !spawnId.startsWith("tide-"))
      this.quests.signal("defeat", "construct");
    if (spawnId === "nacre-warden")
      this.rewards.grant("boss:nacre-warden", { xp: 180 });
    if (
      this.rewards.grant(`enemy:${spawnId}`, {
        xp: 40,
        items: [{ id: "alloy", quantity: 2 }],
      })
    )
      this.feedback("item", "Quiet alloy ×2 • +40 XP");
  }
  public landmark(id: string): void {
    if (id === "nacre-cave" || id === "tide-cache")
      this.rewards.grant(`cache:${id}`, {
        xp: 20,
        items: [
          {
            id: id === "nacre-cave" ? "nacre-case" : "tide-record",
            quantity: 1,
          },
        ],
      });
    this.quests.signal("interact", id);
    if (!this.state.discoveries.includes(id)) {
      this.state.discoveries.push(id);
      this.quests.signal("discover", id);
      this.changed();
    }
    if (
      this.rewards.grant(`discovery:${id}`, {
        xp: 15,
        items: [{ id: "chime", quantity: 1 }],
      })
    )
      this.feedback("item", "A place recorded • Glasswing chime +1");
    if (
      id === "landmark-helios-terminal" &&
      this.quests.get("unsent")?.progress.terminal === 1 &&
      !this.inventory.quantity("seed")
    ) {
      if (
        this.rewards.grant("artifact:seed", {
          xp: 25,
          items: [{ id: "seed", quantity: 1 }],
        })
      ) {
        this.quests.signal("collect", "seed");
        this.feedback("quest", "The Unsent Seed recovered • return to Mira");
      }
    }
  }
  public equip(id: string): boolean {
    if (!this.inventory.equip(id)) return false;
    this.feedback("equip", `Equipped • ${ITEMS[id]!.name}`);
    return true;
  }
}
