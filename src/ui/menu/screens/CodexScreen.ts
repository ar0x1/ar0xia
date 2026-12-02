import {
  DEFAULT_REGION_01_ENEMY_SPAWNS,
  HOLLOW_AETHER_CONSTRUCT_ARCHETYPE,
} from "../../../ai/enemy/EnemyTypes";
import {
  REGIONAL_ARCHETYPES,
  REGIONAL_ENEMIES,
} from "../../../ai/enemy/RegionalEnemies";
import { node } from "../components/Button";
import { PageHeader, PageFooter, MenuIcon } from "../components/PageChrome";
import { EXPLORATION_LANDMARKS } from "../../../world/RegionConfig";
import type { Screen, ScreenContext } from "../MenuTypes";

export function CodexScreen(c: ScreenContext): Screen {
  const root = node("section", "menu-page menu-codex menu-glass"),
    s = c.runtime.service.state;
  const placements = [
    ...DEFAULT_REGION_01_ENEMY_SPAWNS,
    ...Object.values(REGIONAL_ENEMIES).flat(),
  ];
  const entries = [
    ...EXPLORATION_LANDMARKS.map((l) => ({
      category: "Landmarks",
      known: s.discoveries.includes(l.id),
      title: l.title,
      body: l.loreText,
      lockedTitle: "Undiscovered landmark",
      hint: "Explore the Waterline to reveal this place.",
      icon: "map-pin",
    })),
    ...[HOLLOW_AETHER_CONSTRUCT_ARCHETYPE, ...REGIONAL_ARCHETYPES].map((a) => ({
      category: "Bestiary",
      known:
        placements.some(
          (p) =>
            p.archetype.id === a.id && s.claimed.includes(`enemy:${p.spawnId}`),
        ) ||
        (a.encounterRole === "boss" && s.claimed.includes("boss:nacre-warden")),
      title: a.displayName,
      body: `${a.maxHealth} vitality · ${a.maxPoise} poise\nEncounter recorded · prototype field record`,
      lockedTitle: "Unrecorded construct",
      hint: "Resolve an encounter to recover its field record.",
      icon: "shield",
    })),
  ];
  const toolbar = node("div", "menu-codex-toolbar"),
    filters = node("div", "menu-codex-filters"),
    searchLabel = node("label", "menu-search"),
    search = node("input"),
    grid = node("div", "menu-codex-grid"),
    status = node("span", "menu-record-count");
  let category = "All entries";
  filters.setAttribute("role", "group");
  filters.setAttribute("aria-label", "Codex categories");
  search.type = "search";
  search.placeholder = "Search records";
  search.setAttribute("aria-label", "Search codex records");
  searchLabel.append(MenuIcon("search"), search);
  status.setAttribute("role", "status");
  const render = () => {
    grid.replaceChildren();
    for (const button of filters.querySelectorAll("button"))
      button.setAttribute(
        "aria-pressed",
        String(button.textContent === category),
      );
    if (category === "Gallery") {
      const empty = node("article", "menu-library-empty");
      empty.append(
        MenuIcon("menuGrid", true),
        node("small", "menu-kicker", "ARTWORK COLLECTION"),
        node("h2", "", "No gallery artwork yet"),
        node(
          "p",
          "",
          "This prototype does not include unlockable artwork or a residents-met ledger. Your discoveries and encounter records are available in the other collections.",
        ),
      );
      grid.append(empty);
      status.textContent = "Gallery · Prototype";
      return;
    }
    const query = search.value.trim().toLocaleLowerCase();
    const filtered = entries.filter(
      (e) =>
        (category === "All entries" || e.category === category) &&
        `${e.known ? e.title : e.lockedTitle} ${e.category}`
          .toLocaleLowerCase()
          .includes(query),
    );
    status.textContent = `${entries.filter((e) => e.known).length} / ${entries.length} records revealed · ${filtered.length} shown`;
    for (const e of filtered) {
      const card = node(
          "article",
          `menu-codex-card ${e.known ? "is-revealed" : "is-locked"}`,
        ),
        art = node("div", "menu-record-emblem"),
        top = node("div", "menu-record-top");
      art.append(MenuIcon(e.known ? e.icon : "locked", !e.known));
      top.append(
        node("small", "menu-kicker", e.category),
        node("span", "menu-record-state", e.known ? "Revealed" : "Locked"),
      );
      card.append(
        top,
        art,
        node("h2", "", e.known ? e.title : e.lockedTitle),
        node("p", "", e.known ? e.body : e.hint),
      );
      grid.append(card);
    }
    if (!filtered.length) {
      const empty = node("article", "menu-library-empty");
      empty.append(
        MenuIcon("search"),
        node("h2", "", "No matching records"),
        node("p", "", "Try a different search or collection."),
      );
      grid.append(empty);
    }
  };
  for (const name of ["All entries", "Landmarks", "Bestiary", "Gallery"]) {
    const button = node("button", "", name);
    button.type = "button";
    button.onclick = () => {
      category = name;
      render();
    };
    filters.append(button);
  }
  search.oninput = render;
  toolbar.append(filters, searchLabel);
  root.append(
    PageHeader(
      "book-open",
      "THE FIELD ARCHIVE",
      "Codex & Gallery",
      "Places discovered. Encounters remembered. Records earned through exploration.",
    ),
    toolbar,
    status,
    grid,
    PageFooter(c.back),
  );
  render();
  return { root, dispose: () => {} };
}
