import { WORLD_REGIONS, regionAt, type RegionId } from "../world/WorldRegions";
import { SETTLEMENTS } from "../world/ExpansionContent";
import type { EventBus } from "../core/EventBus";
import type { EngineEventMap } from "../core/EngineEvents";
import type { InputManager } from "../core/input/InputManager";
import type { RpgRuntime } from "../gameplay/rpg/RpgRuntime";
import { ITEMS, QUESTS, QUEST_BY_ID, STORY } from "../gameplay/rpg/RpgContent";
import { LEVEL_CURVE } from "../gameplay/rpg/ProgressionService";
import type { InterfacePage, ItemCategory } from "../gameplay/rpg/RpgTypes";
import {
  BIOME_ZONES,
  EXPLORATION_LANDMARKS,
  EXPLORATION_PATHS,
} from "../world/RegionConfig";
export interface RpgInterfacePorts {
  navigate?(
    page: InterfacePage | "title",
    source: "shortcut" | "panel",
  ): boolean;
  pause(): void;
  resume(): void;
  isRunning(): boolean;
  cycleQuality(): string;
  muted(): boolean;
  settingsStatus(): string;
  scale(): number | null;
  setScale(scale: number | null): void;
  quality(): string;
  mute(muted: boolean): void;
  previewCharacter(active: boolean): void;
  npcPosition(id: string): { x: number; z: number } | null;
}
const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls = "",
  text = "",
): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = text;
  return node;
};
/** Event-driven game overlay. Domain mutations are delegated to services, never encoded in HTML. */
export class RpgInterface {
  private root = el("div", "rpg-layer");
  private hud = el("div", "rpg-hud");
  private tracker = el("div", "rpg-tracker");
  private modal = el("section", "rpg-modal");
  private toast = el("div", "rpg-toast");
  private page: InterfacePage | "title" | "dialogue" | null = null;
  private off: (() => void)[] = [];
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private releaseFocus: HTMLElement | null = null;
  private resumeOnClose = false;
  private category: ItemCategory | undefined;
  private sort: "name" | "category" = "name";
  private mapRegion: RegionId | "world" = "world";
  private selectedItem = "dew";
  private selectedQuest = "unsent";
  private muted = false;
  private waypoint: { x: number; z: number; title: string } | null = null;
  private lastTracker = "";
  private keyTrap = (e: KeyboardEvent) => {
    if (!this.page || e.code !== "Tab") return;
    const nodes = [
      ...this.modal.querySelectorAll<HTMLElement>(
        'button:not(:disabled),select,[tabindex="0"]',
      ),
    ];
    if (!nodes.length) return;
    const first = nodes[0]!,
      last = nodes[nodes.length - 1]!;
    if (
      e.shiftKey &&
      (document.activeElement === first ||
        !this.modal.contains(document.activeElement))
    ) {
      e.preventDefault();
      last.focus();
    } else if (
      !e.shiftKey &&
      (document.activeElement === last ||
        !this.modal.contains(document.activeElement))
    ) {
      e.preventDefault();
      first.focus();
    }
  };
  public constructor(
    host: HTMLElement,
    private bus: EventBus<EngineEventMap>,
    private input: InputManager,
    public readonly runtime: RpgRuntime,
    private ports: RpgInterfacePorts,
  ) {
    this.muted = ports.muted();
    document.body.classList.add("ar0-rpg-active");
    this.modal.hidden = true;
    this.modal.setAttribute("role", "dialog");
    this.modal.setAttribute("aria-modal", "true");
    this.modal.setAttribute("aria-label", "Wayfarer journal");
    this.toast.hidden = true;
    this.toast.setAttribute("role", "status");
    this.tracker.setAttribute("aria-live", "polite");
    this.root.append(this.hud, this.tracker, this.modal, this.toast);
    host.append(this.root);
    this.off = [
      bus.on("rpg:interface-action", (e) => {
        if (
          this.page !== "dialogue" &&
          this.ports.navigate?.(e.page, "shortcut")
        )
          return;
        if (this.page === "dialogue") {
          if (e.page === "menu") this.runtime.service.dialogue.close();
          return;
        }
        if (e.page === "menu" && this.page) this.close();
        else this.open(e.page);
      }),
      bus.on("rpg:changed", () => {
        this.updateHud();
        if (this.page && this.page !== "dialogue") this.render();
      }),
      bus.on("rpg:dialogue-changed", () => {
        if (runtime.service.dialogue.current) this.open("dialogue");
        else if (this.page === "dialogue") this.close();
      }),
      bus.on("rpg:feedback", (e) => {
        if (e.text.trim()) this.notify(e.text);
        if (this.page === "settings" || this.page === "menu") this.render();
      }),
    ];
    window.addEventListener("keydown", this.keyTrap);
    this.updateHud();
  }
  private button(
    label: string,
    action: () => void,
    cls = "",
  ): HTMLButtonElement {
    const button = el("button", `rpg-button ${cls}`, label);
    button.type = "button";
    button.dataset.focusKey = label;
    button.onclick = action;
    return button;
  }
  private notify(text: string): void {
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toast.textContent = text;
    this.toast.hidden = false;
    this.toastTimer = setTimeout(() => {
      this.toast.hidden = true;
    }, 5500);
  }
  public open(page: InterfacePage | "dialogue" | "title"): void {
    if (page !== "dialogue" && this.ports.navigate?.(page, "panel")) return;
    const first = !this.page;
    if (first) {
      this.releaseFocus = document.activeElement as HTMLElement | null;
      this.resumeOnClose = this.ports.isRunning();
      this.input.pushContext("ui");
      this.input.resetAllStates();
      document.exitPointerLock?.();
      this.ports.pause();
    }
    this.page = page;
    this.modal.hidden = false;
    this.root.classList.add("is-open");
    this.root.classList.toggle("is-dialogue", page === "dialogue");
    this.root.classList.toggle("is-character", page === "character");
    this.root.classList.toggle("is-map", page === "map");
    this.render();
    this.ports.previewCharacter(page === "character");
    if (first) this.modal.querySelector<HTMLElement>("button")?.focus();
    if (page !== "dialogue")
      this.bus.emit("rpg:feedback", { kind: "menu", text: " " });
  }
  public get currentPage(): string | null {
    return this.page;
  }
  public close(): void {
    if (!this.page) return;
    this.ports.previewCharacter(false);
    this.page = null;
    this.modal.hidden = true;
    this.root.classList.remove(
      "is-open",
      "is-dialogue",
      "is-character",
      "is-map",
    );
    this.input.popContext();
    this.input.resetAllStates();
    if (this.resumeOnClose) this.ports.resume();
    if (this.releaseFocus?.isConnected) this.releaseFocus.focus();
    else this.hud.querySelector("button")?.focus();
    this.releaseFocus = null;
  }
  public updateHud(): void {
    const regionLabel = this.hud.querySelector(".rpg-region"),
      regionPosition = this.runtime.ports.position();
    if (regionLabel)
      regionLabel.textContent = (
        regionAt(regionPosition.x, regionPosition.z)?.name ?? "The Waterline"
      ).toUpperCase();
    const s = this.runtime.service,
      quest = s.state.pinned ? QUEST_BY_ID[s.state.pinned] : undefined;
    const record = quest ? s.quests.get(quest.id) : undefined,
      objective = s.quests.next();
    const p = this.runtime.ports.position();
    let target = objective?.marker
      ? {
          x: objective.marker[0],
          z: objective.marker[1],
          title: objective.label,
        }
      : null;
    if (quest && record?.status === "ready" && quest.turnIn) {
      const npc = this.ports.npcPosition(quest.turnIn);
      if (npc)
        target = {
          ...npc,
          title: `Return to ${quest.turnIn === "mira" ? "Mira" : "Oren"}`,
        };
    }
    if (!quest && !s.quests.get("unsent")) {
      const mira = this.ports.npcPosition("mira");
      if (mira) target = { ...mira, title: "Find Mira" };
    }
    target = this.waypoint ?? target;
    const distance = target
      ? Math.round(Math.hypot(p.x - target.x, p.z - target.z))
      : 0;
    const compass = target
      ? ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][
          Math.round(
            (Math.atan2(target.x - p.x, -(target.z - p.z)) + Math.PI * 2) /
              (Math.PI / 4),
          ) % 8
        ]
      : "";
    const title = quest ? quest.title : "The Unsent Season";
    const text =
      record?.status === "completed"
        ? "Survey concluded"
        : objective
          ? `${objective.label}  ${record?.progress[objective.id] ?? 0}/${objective.count}`
          : record?.status === "ready"
            ? `Return to ${quest?.turnIn ?? "your journal"}`
            : "Find Mira in Windchime Hamlet";
    const key = `${title}|${text}|${s.progression.level}|${s.state.xp}|${distance}|${compass}|${target?.title ?? ""}`;
    if (this.lastTracker === key) return;
    this.lastTracker = key;
    if (!this.hud.childElementCount)
      this.hud.append(
        el("div", "rpg-wordmark", "AR0XIA"),
        el("span", "rpg-region", "AURELIA BASIN"),
        this.button("Journal · Esc", () => this.open("menu")),
        el("span", "rpg-level"),
      );
    const level = this.hud.querySelector(".rpg-level")!;
    const levelText = `Wayfarer / Lv. ${s.progression.level}`;
    if (level.textContent !== levelText) level.textContent = levelText;
    if (!this.tracker.childElementCount) {
      const summary = this.button(
        "",
        () => {
          this.selectedQuest = this.runtime.service.state.pinned ?? "unsent";
          this.open("quests");
        },
        "rpg-tracker-summary",
      );
      summary.append(
        el("span", "rpg-tracker-title"),
        el("small", "rpg-bearing"),
        el("span", "rpg-tracker-objective"),
      );
      const clear = this.button(
        "×",
        () => {
          this.waypoint = null;
          this.updateHud();
        },
        "rpg-tracker-clear",
      );
      clear.setAttribute("aria-label", "Clear waypoint");
      clear.title = "Clear waypoint";
      this.tracker.append(summary, clear);
    }
    const setText = (selector: string, value: string) => {
      const node = this.tracker.querySelector(selector)!;
      if (node.textContent !== value) node.textContent = value;
    };
    setText(".rpg-tracker-title", title);
    setText(".rpg-tracker-objective", text);
    const bearing = this.tracker.querySelector<HTMLElement>(".rpg-bearing")!;
    bearing.hidden = !target;
    const bearingText = target ? `${compass} · ${distance}m` : "";
    setText(".rpg-bearing", bearingText);
    bearing.title = target?.title ?? "";
    const summary = this.tracker.querySelector<HTMLButtonElement>(
      ".rpg-tracker-summary",
    )!;
    summary.title = `${title} — ${text}${target ? ` · ${bearingText} · ${target.title}` : ""} · Open quest journal (L)`;
    summary.setAttribute("aria-label", summary.title);
    this.tracker.querySelector<HTMLButtonElement>(
      ".rpg-tracker-clear",
    )!.hidden = !this.waypoint;
  }

  private render(): void {
    if (!this.page) return;
    const oldFocus = this.modal.contains(document.activeElement)
      ? (document.activeElement as HTMLElement).dataset.focusKey
      : undefined;
    this.modal.replaceChildren();
    if (this.page === "dialogue") {
      this.renderDialogue();
      return;
    }
    const top = el("header", "rpg-modal-header");
    top.append(
      el("span", "rpg-eyebrow", "THE WAYFARER’S ATLAS"),
      this.button("Return · Esc", () => this.close()),
    );
    this.modal.append(top);
    if (this.page === "title") {
      const title = el("div", "rpg-title-screen");
      title.append(
        el("div", "rpg-title-mark", "AR0XIA"),
        el("p", "", "THE UNSENT SEASON"),
        el("p", "rpg-subtle", "Three territories. One honest record."),
        this.button("Continue journey", () => this.close(), "primary"),
        el("small", "rpg-subtle", this.runtime.persistence.status),
      );
      this.modal.append(title);
      return;
    }
    const nav = el("nav", "rpg-nav");
    nav.setAttribute("aria-label", "Journal sections");
    const pages: [InterfacePage, string][] = [
      ["character", "Character"],
      ["inventory", "Inventory"],
      ["equipment", "Equipment"],
      ["quests", "Quests"],
      ["map", "Map"],
      ["settings", "Settings"],
    ];
    for (const [id, label] of pages) {
      const b = this.button(
        label,
        () => this.open(id),
        this.page === id ? "selected" : "",
      );
      if (this.page === id) b.setAttribute("aria-current", "page");
      nav.append(b);
    }
    this.modal.append(nav);
    const content = el("div", "rpg-content");
    this.modal.append(content);
    if (this.page === "menu") {
      content.classList.add("rpg-menu-intro");
      content.append(
        el("small", "rpg-eyebrow", "JOURNEY PAUSED"),
        el("h1", "", STORY.title),
        el(
          "p",
          "",
          "The basin can wait. Keep your notes, prepare your kit, or chart the next road.",
        ),
        this.button("Resume journey", () => this.close(), "primary"),
        this.button("Save journey", () => {
          this.runtime.checkpoint();
          void this.runtime.persistence.flush().then(() => this.render());
        }),
        this.button("Return to main menu", () => {
          this.runtime.checkpoint();
          void this.runtime.persistence.flush();
          this.open("title");
        }),
        el("small", "rpg-subtle", this.runtime.persistence.status),
      );
    }
    if (this.page === "inventory") this.renderInventory(content);
    if (this.page === "equipment") this.renderEquipment(content);
    if (this.page === "character") this.renderCharacter(content);
    if (this.page === "quests") this.renderQuests(content);
    if (this.page === "map") this.renderMap(content);
    if (this.page === "settings") this.renderSettings(content);
    this.modal.append(
      el(
        "footer",
        "rpg-footer",
        "I Satchel   ·   L Quests   ·   B Character   ·   H Equipment   ·   Y Map   ·   Esc Return",
      ),
    );
    if (oldFocus)
      [...this.modal.querySelectorAll<HTMLElement>("[data-focus-key]")]
        .find((e) => e.dataset.focusKey === oldFocus)
        ?.focus();
  }
  private renderInventory(host: HTMLElement): void {
    const service = this.runtime.service;
    host.append(
      el("h1", "", "A traveler’s belongings"),
      el(
        "p",
        "rpg-subtle",
        `${service.state.inventory.length} / ${service.inventory.capacity} item stacks • equipped pieces remain owned, never duplicated`,
      ),
    );
    const tools = el("div", "rpg-tools");
    const filter = el("select");
    filter.setAttribute("aria-label", "Item category");
    for (const cat of [
      "all",
      "consumable",
      "material",
      "collectible",
      "quest",
      "equipment",
      "misc",
    ]) {
      const option = el("option", "", cat === "all" ? "All belongings" : cat);
      option.value = cat;
      filter.append(option);
    }
    filter.value = this.category ?? "all";
    filter.onchange = () => {
      this.category =
        filter.value === "all" ? undefined : (filter.value as ItemCategory);
      this.render();
    };
    tools.append(
      filter,
      this.button(`Sort: ${this.sort}`, () => {
        this.sort = this.sort === "name" ? "category" : "name";
        this.render();
      }),
    );
    host.append(tools);
    const layout = el("div", "rpg-two-column"),
      list = el("div", "rpg-item-grid");
    const stacks = service.inventory.list(this.category, this.sort);
    for (const stack of stacks) {
      const item = ITEMS[stack.id]!;
      list.append(
        this.button(
          `${item.icon}  ${item.name}  ×${stack.quantity}${Object.values(service.state.equipment).includes(item.id) ? " · worn" : ""}`,
          () => {
            this.selectedItem = item.id;
            this.render();
          },
          this.selectedItem === item.id ? "item selected" : "item",
        ),
      );
    }
    if (!stacks.length)
      list.append(
        el("p", "rpg-subtle", "Nothing in this part of your satchel."),
      );
    const detail = el("article", "rpg-detail"),
      item = ITEMS[this.selectedItem];
    if (item && service.inventory.quantity(item.id)) {
      detail.append(
        el("div", "rpg-item-emblem", item.icon),
        el("small", "rpg-eyebrow", item.category),
        el("h2", "", item.name),
        el("p", "", item.description),
        el(
          "small",
          "rpg-subtle",
          `Owned ${service.inventory.quantity(item.id)} • stack limit ${item.stack}`,
        ),
      );
      if (item.stats)
        detail.append(
          el(
            "p",
            "rpg-statline",
            Object.entries(item.stats)
              .map(([k, v]) => `+${v} ${k}`)
              .join(" · "),
          ),
        );
      if (item.heal)
        detail.append(
          this.button(
            "Use infusion",
            () => this.runtime.consume(item.id),
            "primary",
          ),
        );
      if (["consumable", "material", "misc"].includes(item.category))
        detail.append(
          this.button("Discard one", () => {
            service.inventory.remove(item.id, 1);
            service.feedback("item", `${item.name} ×1 set aside`);
          }),
        );
      if (item.slot) {
        const equipped = service.state.equipment[item.slot] === item.id;
        detail.append(
          this.button(
            equipped ? "Unequip" : `Equip · ${item.slot}`,
            () => {
              if (equipped) {
                service.inventory.unequip(item.slot!);
                service.feedback("equip", "Equipment removed");
              } else service.equip(item.id);
            },
            "primary",
          ),
        );
      }
    }
    layout.append(list, detail);
    host.append(layout);
  }
  private renderEquipment(host: HTMLElement): void {
    const service = this.runtime.service;
    host.append(
      el("h1", "", "Prepared for the road"),
      el(
        "p",
        "rpg-subtle",
        "Select a compatible owned piece to replace it. Nothing is consumed.",
      ),
    );
    for (const slot of ["weapon", "head", "body"] as const) {
      const row = el("article", "rpg-equipment-row"),
        id = service.state.equipment[slot];
      row.append(
        el("small", "rpg-eyebrow", slot.toUpperCase()),
        el("h2", "", id ? ITEMS[id]!.name : "Unoccupied"),
      );
      if (id)
        row.append(
          this.button(`Remove ${slot}`, () => {
            service.inventory.unequip(slot);
            service.feedback("equip", `${slot} unequipped`);
          }),
        );
      for (const stack of service.inventory
        .list()
        .filter((s) => ITEMS[s.id]?.slot === slot && s.id !== id))
        row.append(
          this.button(`Equip ${ITEMS[stack.id]!.name}`, () =>
            service.equip(stack.id),
          ),
        );
      if (!service.inventory.list().some((s) => ITEMS[s.id]?.slot === slot))
        row.append(el("p", "rpg-subtle", "No compatible pieces owned."));
      host.append(row);
    }
    host.append(
      el(
        "p",
        "rpg-statline",
        `Attack ${service.stats.attack} · Defense ${service.stats.defense} · Maximum HP ${service.stats.maxHealth}`,
      ),
    );
  }
  private renderCharacter(host: HTMLElement): void {
    const s = this.runtime.service,
      stats = s.stats,
      level = s.progression.level;
    const layout = el("div", "rpg-character");
    const profile = el("article");
    profile.append(
      el("small", "rpg-eyebrow", "BASIN SURVEYOR"),
      el("h1", "", "The Wayfarer"),
      el(
        "p",
        "",
        "A traveler with a blank book and a promise to bring back an honest account.",
      ),
      el("h2", "", `Level ${level}`),
      el(
        "p",
        "rpg-subtle",
        `${s.state.xp} total XP · ${LEVEL_CURVE[level] ? `${LEVEL_CURVE[level]! - s.state.xp} to next level` : "Maximum level"}`,
      ),
    );
    const progress = el("progress");
    progress.max = LEVEL_CURVE[level]
      ? LEVEL_CURVE[level]! - LEVEL_CURVE[level - 1]!
      : 1;
    progress.value = LEVEL_CURVE[level]
      ? s.state.xp - LEVEL_CURVE[level - 1]!
      : 1;
    progress.setAttribute("aria-label", "Level experience");
    profile.append(progress);
    for (const [label, value] of [
      ["Maximum health", stats.maxHealth],
      ["Attack power", stats.attack],
      ["Defense", stats.defense],
      [
        "Damage reduction",
        `${Math.round((stats.defense / (100 + stats.defense)) * 100)}%`,
      ],
    ]) {
      const row = el("div", "rpg-stat-row");
      row.append(
        el("span", "", String(label)),
        el("strong", "", String(value)),
      );
      profile.append(row);
    }
    const story = el("article", "rpg-character-lore");
    story.append(
      el("small", "rpg-eyebrow", "THE WAYFARER / LIVE CHARACTER"),
      el("div", "rpg-character-window"),
      el(
        "p",
        "rpg-subtle",
        s.state.choices.message
          ? `The message: ${s.state.choices.message === "share" ? "shared with Windchime" : "preserved as an untouched record"}.`
          : "Your first account is still unwritten.",
      ),
      el(
        "small",
        "rpg-subtle",
        "Your actual rig and equipped weapon • paused-scene view.",
      ),
    );
    layout.append(profile, story);
    host.append(layout);
  }
  private renderQuests(host: HTMLElement): void {
    const s = this.runtime.service;
    host.append(el("h1", "", "Routes & recollections"));
    const layout = el("div", "rpg-two-column"),
      list = el("div", "rpg-quest-list");
    for (const q of QUESTS.filter((q) => s.quests.available(q.id))) {
      const r = s.quests.get(q.id);
      list.append(
        this.button(
          `${q.category.toUpperCase()} / ${q.title}\n${r?.status ?? "Available"}`,
          () => {
            this.selectedQuest = q.id;
            this.render();
          },
          this.selectedQuest === q.id ? "selected" : "",
        ),
      );
    }
    const q = QUEST_BY_ID[this.selectedQuest],
      detail = el("article", "rpg-detail");
    if (q && s.quests.available(q.id)) {
      const r = s.quests.get(q.id);
      detail.append(
        el("small", "rpg-eyebrow", q.category),
        el("h2", "", q.title),
        el("p", "", q.description),
      );
      for (const o of q.objectives)
        detail.append(
          el(
            "p",
            (r?.progress[o.id] ?? 0) >= o.count
              ? "rpg-objective done"
              : "rpg-objective",
            `${(r?.progress[o.id] ?? 0) >= o.count ? "✓" : "◇"} ${o.label}  ${r?.progress[o.id] ?? 0}/${o.count}`,
          ),
        );
      detail.append(
        el(
          "p",
          "rpg-statline",
          `Reward: ${q.reward.xp} XP${q.reward.items?.map((i) => ` · ${ITEMS[i.id]!.name} ×${i.quantity}`).join("") ?? ""}`,
        ),
      );
      if (r)
        detail.append(
          this.button(
            s.state.pinned === q.id ? "Unpin route" : "Track route",
            () => s.quests.pin(s.state.pinned === q.id ? null : q.id),
          ),
        );
      else
        detail.append(
          el(
            "p",
            "rpg-subtle",
            q.id === "unsent"
              ? "Speak to Mira in Windchime to begin."
              : "Speak to Oren in Windchime to begin.",
          ),
        );
      if (r?.history.length) {
        const history = el("details");
        history.append(el("summary", "", "Survey history"));
        for (const h of r.history) history.append(el("p", "rpg-subtle", h));
        detail.append(history);
      }
    }
    layout.append(list, detail);
    host.append(layout);
  }
  private renderMap(host: HTMLElement): void {
    host.append(
      el("h1", "", "The Waterline Atlas"),
      el(
        "p",
        "rpg-subtle",
        "N ↑ • Three connected territories • Select a region to focus, or a point to place a bearing.",
      ),
    );
    const ns = "http://www.w3.org/2000/svg",
      svg = document.createElementNS(ns, "svg");
    const focus = WORLD_REGIONS.find((r) => r.id === this.mapRegion),
      b = focus?.bounds ?? [-288, -864, 864, 288];
    svg.setAttribute(
      "viewBox",
      `${b[0]} ${b[1]} ${b[2]! - b[0]!} ${b[3]! - b[1]!}`,
    );
    const regionNav = el("div", "rpg-tools");
    regionNav.append(
      this.button("Entire waterline", () => {
        this.mapRegion = "world";
        this.render();
      }),
    );
    for (const r of WORLD_REGIONS)
      regionNav.append(
        this.button(r.name, () => {
          this.mapRegion = r.id;
          this.render();
        }),
      );
    host.append(regionNav);
    svg.setAttribute("class", "rpg-map");
    svg.setAttribute("aria-label", "Connected world map, north up");
    const make = (
      tag: string,
      attributes: Record<string, string | number>,
      text?: string,
    ) => {
      const node = document.createElementNS(ns, tag);
      for (const [k, v] of Object.entries(attributes))
        node.setAttribute(k, String(v));
      if (text) node.textContent = text;
      svg.append(node);
      return node;
    };
    make("rect", {
      x: -288,
      y: -288,
      width: 576,
      height: 576,
      fill: "#142a30",
    });
    for (const r of WORLD_REGIONS) {
      const bounds = r.bounds;
      make("rect", {
        x: bounds[0],
        y: bounds[1],
        width: bounds[2] - bounds[0],
        height: bounds[3] - bounds[1],
        fill: r.id.includes("nacre")
          ? "#24423f"
          : r.id.includes("tidemark")
            ? "#283f53"
            : "#142a30",
        stroke: "#99b5ad",
        "stroke-width": 2,
      });
      make(
        "text",
        {
          x: (bounds[0] + bounds[2]) / 2,
          y: bounds[1] + 32,
          fill: "#f2d49a",
          "font-size": this.mapRegion === "world" ? 38 : 22,
          "text-anchor": "middle",
        },
        r.name,
      );
      make(
        "text",
        {
          x: (bounds[0] + bounds[2]) / 2,
          y: bounds[1] + 62,
          fill: "#9bb7ad",
          "font-size": this.mapRegion === "world" ? 22 : 14,
          "text-anchor": "middle",
        },
        this.runtime.service.state.discoveries.includes(`region:${r.id}`)
          ? "Recorded territory"
          : "Uncharted territory",
      );
    }
    for (const settlement of SETTLEMENTS) {
      make("rect", {
        x: settlement.x - 10,
        y: settlement.z - 10,
        width: 20,
        height: 20,
        fill: "#f4d69e",
      });
      make(
        "text",
        {
          x: settlement.x + 14,
          y: settlement.z - 14,
          fill: "#f4d69e",
          "font-size": this.mapRegion === "world" ? 26 : 18,
        },
        settlement.name,
      );
    }
    for (const zone of BIOME_ZONES.filter(
      (z) => !z.id.includes("nacre") && !z.id.includes("tidemark"),
    )) {
      make("circle", {
        cx: zone.centerX,
        cy: zone.centerZ,
        r: zone.radiusM,
        fill: zone.id.includes("water")
          ? "#234c60"
          : zone.id.includes("forest")
            ? "#25483b"
            : "#293e3c",
        opacity: 0.7,
      });
      make(
        "text",
        {
          x: zone.centerX,
          y: zone.centerZ + 28,
          fill: "#c6d2ba",
          "font-size": this.mapRegion === "world" ? 18 : 12,
          "text-anchor": "middle",
        },
        zone.title,
      );
    }
    for (const path of EXPLORATION_PATHS)
      make("polyline", {
        points: path.points.map((p) => p.join(",")).join(" "),
        fill: "none",
        stroke: "#b7aa7e",
        "stroke-width": this.mapRegion === "world" ? 3 : 1.4,
        opacity: 0.6,
      });
    for (const landmark of EXPLORATION_LANDMARKS) {
      const node = make("circle", {
        cx: landmark.x,
        cy: landmark.z,
        r: this.mapRegion === "world" ? 7 : 3.5,
        fill: this.runtime.service.state.discoveries.includes(landmark.id)
          ? "#b6f3d2"
          : "#829a9d",
      });
      const title = document.createElementNS(ns, "title");
      title.textContent = landmark.title;
      node.append(title);
    }
    for (const id of ["mira", "oren", "vesna", "ilyan"]) {
      const p = this.ports.npcPosition(id);
      if (p) {
        make("rect", {
          x: p.x - 3,
          y: p.z - 3,
          width: 6,
          height: 6,
          fill: "#f4d69e",
        });
        make(
          "text",
          {
            x: p.x + 6,
            y: p.z + (id === "mira" ? -7 : 7),
            fill: "#f4d69e",
            "font-size": this.mapRegion === "world" ? 18 : 12,
          },
          id[0]!.toUpperCase() + id.slice(1),
        );
      }
    }
    const s = this.runtime.service,
      q = s.state.pinned ? QUEST_BY_ID[s.state.pinned] : null,
      objective = s.quests.next();
    const marker =
      objective?.marker ??
      (q?.turnIn && s.quests.get(q.id)?.status === "ready"
        ? (() => {
            const n = this.ports.npcPosition(q.turnIn!);
            return n ? [n.x, n.z] : null;
          })()
        : null);
    if (marker)
      make("path", {
        d: `M${marker[0]},${marker[1]! - 7} l6,7 -6,7 -6,-7Z`,
        fill: "#f7ce7b",
        stroke: "#fff2cc",
        "stroke-width": 1.5,
      });
    const p = this.runtime.ports.position();
    make("circle", {
      cx: p.x,
      cy: p.z,
      r: 5,
      fill: "#e8ffff",
      stroke: "#5fcfe6",
      "stroke-width": 2,
    });
    if (this.waypoint) {
      make("circle", {
        cx: this.waypoint.x,
        cy: this.waypoint.z,
        r: 5,
        fill: "none",
        stroke: "#f1b6d1",
        "stroke-width": 2,
      });
      make("line", {
        x1: p.x,
        y1: p.z,
        x2: this.waypoint.x,
        y2: this.waypoint.z,
        stroke: "#f1b6d1",
        "stroke-width": 1,
        "stroke-dasharray": "4 3",
      });
    }
    svg.onclick = (e) => {
      const point = svg.createSVGPoint();
      point.x = e.clientX;
      point.y = e.clientY;
      const matrix = svg.getScreenCTM();
      if (!matrix) return;
      const world = point.matrixTransform(matrix.inverse());
      this.waypoint = { x: world.x, z: world.y, title: "Personal waypoint" };
      this.updateHud();
      this.render();
    };
    host.append(
      svg,
      el(
        "p",
        "rpg-subtle",
        "White: you   ·   Gold diamond: tracked objective   ·   Gold squares: residents   ·   Mint: attuned landmarks",
      ),
    );
    const controls = el("div", "rpg-tools");
    for (const l of EXPLORATION_LANDMARKS)
      controls.append(
        this.button(l.title.replace(/ Resonance | Harmonic /g, " "), () => {
          this.waypoint = { x: l.x, z: l.z, title: l.title };
          this.updateHud();
          this.render();
        }),
      );
    controls.append(
      this.button("Clear waypoint", () => {
        this.waypoint = null;
        this.updateHud();
        this.render();
      }),
    );
    host.append(controls);
  }
  private renderSettings(host: HTMLElement): void {
    const scaleLabel = el("label", "rpg-scale-label", "Internal resolution "),
      scale = el("select");
    scale.setAttribute("aria-label", "Resolution scale");
    for (const [value, label] of [
      ["auto", "Preset default"],
      ["0.5", "50%"],
      ["0.65", "65%"],
      ["0.75", "75%"],
      ["0.85", "85%"],
      ["1", "100%"],
    ]) {
      const option = el("option", "", label);
      option.value = value!;
      scale.append(option);
    }
    scale.value =
      this.ports.scale() === null ? "auto" : String(this.ports.scale());
    scale.onchange = () => {
      this.ports.setScale(scale.value === "auto" ? null : Number(scale.value));
      this.render();
    };
    scaleLabel.append(scale);
    host.append(scaleLabel);
    host.append(el("p", "rpg-subtle", this.ports.settingsStatus()));

    host.append(
      el("h1", "", "A quieter moment"),
      el("h2", "", "Presentation"),
      this.button(`Graphics · ${this.ports.quality().toUpperCase()}`, () => {
        this.ports.cycleQuality();
        this.render();
      }),
      this.button(`All audio · ${this.muted ? "muted" : "on"}`, () => {
        this.muted = !this.muted;
        this.ports.mute(this.muted);
        this.render();
      }),
      el("h2", "", "Keep your place"),
      el("p", "rpg-subtle", this.runtime.persistence.status),
      this.button("Save now", () => {
        this.runtime.checkpoint();
        void this.runtime.persistence.flush().then(() => this.render());
      }),
      el("h2", "", "Keyboard & mouse"),
      el(
        "p",
        "rpg-controls",
        "WASD / arrows — move · Shift — sprint · Space — jump\nMouse — orbit · Wheel — zoom · F — talk / inspect\nJ / left click — light attack · K / E — heavy attack\nQ / X — dodge · U / right click — target lock\nI — inventory · L — quests · B — character · H — equipment · Y — map\nEsc — pause / return · Tab / Shift+Tab — menu focus · Enter — activate",
      ),
      el(
        "p",
        "rpg-subtle",
        "Automatic saves follow changes and moved-position checkpoints every 15 seconds. M6 world saves remain separate and compatible. Quality, resolution scale and audio preferences persist locally. Anti-aliasing is chosen by the preset at startup; a preset change across AA modes takes effect fully on the next launch.",
      ),
    );
  }
  private renderDialogue(): void {
    const node = this.runtime.service.dialogue.current;
    if (!node) return;
    const panel = el("div", "rpg-dialogue-panel");
    panel.append(
      el("small", "rpg-eyebrow", "WINDCHIME / AURELIA BASIN"),
      el("h2", "", node.speaker),
      el("p", "rpg-dialogue-text", node.text),
    );
    const choices = el("div", "rpg-dialogue-choices");
    node.choices.forEach((c, index) =>
      choices.append(
        this.button(c.label, () => this.runtime.service.dialogue.choose(index)),
      ),
    );
    panel.append(
      choices,
      this.button(
        "Leave conversation · Esc",
        () => this.runtime.service.dialogue.close(),
        "subtle",
      ),
    );
    this.modal.append(panel);
    choices.querySelector("button")?.focus();
  }
  public dispose(): void {
    this.off.forEach((fn) => fn());
    this.off = [];
    window.removeEventListener("keydown", this.keyTrap);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.close();
    this.root.remove();
    document.body.classList.remove("ar0-rpg-active");
  }
}
