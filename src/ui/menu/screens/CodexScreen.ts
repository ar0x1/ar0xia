import {
  DEFAULT_REGION_01_ENEMY_SPAWNS,
  HOLLOW_AETHER_CONSTRUCT_ARCHETYPE,
} from "../../../ai/enemy/EnemyTypes";
import {
  REGIONAL_ARCHETYPES,
  REGIONAL_ENEMIES,
} from "../../../ai/enemy/RegionalEnemies";
import { Button, node } from "../components/Button";
import { EXPLORATION_LANDMARKS } from "../../../world/RegionConfig";
import type { Screen, ScreenContext } from "../MenuTypes";
export function CodexScreen(c: ScreenContext): Screen {
  const root = node("section", "menu-page menu-glass");
  const s = c.runtime.service.state;
  root.append(
    node("small", "menu-kicker", "THE WAYFARER’S FIELD NOTES"),
    node("h1", "", "Echoes of the Waterline"),
    node(
      "p",
      "",
      "A catalogue of places attuned and encounters resolved. Undiscovered entries remain sealed.",
    ),
  );
  const grid = node("div", "menu-codex-grid");
  for (const l of EXPLORATION_LANDMARKS) {
    const seen = s.discoveries.includes(l.id),
      card = node("article", "menu-codex-card");
    card.append(
      node("div", "menu-codex-icon", seen ? "✧" : "◇"),
      node("h2", "", seen ? l.title : "Unwritten echo"),
      node(
        "p",
        "",
        seen ? l.loreText : "Follow the roads. Listen for a resonance.",
      ),
    );
    grid.append(card);
  }
  const placements = [
    ...DEFAULT_REGION_01_ENEMY_SPAWNS,
    ...Object.values(REGIONAL_ENEMIES).flat(),
  ];
  for (const archetype of [
    HOLLOW_AETHER_CONSTRUCT_ARCHETYPE,
    ...REGIONAL_ARCHETYPES,
  ]) {
    const defeated =
      placements.some(
        (p) =>
          p.archetype.id === archetype.id &&
          s.claimed.includes(`enemy:${p.spawnId}`),
      ) ||
      (archetype.encounterRole === "boss" &&
        s.claimed.includes("boss:nacre-warden"));
    const card = node("article", "menu-codex-card");
    card.append(
      node("small", "menu-kicker", "FIELD BESTIARY"),
      node("h2", "", defeated ? archetype.displayName : "Unrecorded construct"),
      node(
        "p",
        "",
        defeated
          ? `${archetype.maxHealth} vitality · ${archetype.maxPoise} poise\nDefeat recorded · prototype field silhouette`
          : "Defeat an encounter to recover its field record.",
      ),
    );
    grid.append(card);
  }
  const notes = node("section", "menu-codex-card");
  notes.append(
    node("h2", "", "Hollow Aether Constructs"),
    node(
      "p",
      "",
      `${s.claimed.filter((k) => k.startsWith("enemy:")).length} first-salvage records\nFlood Warden: ${s.claimed.includes("boss:nacre-warden") ? "Defeated" : "Not recorded"}`,
    ),
    node("h2", "", "Residents & gallery · Prototype"),
    node(
      "p",
      "",
      "Earlier saves do not contain a residents-met ledger or unlockable artwork. No encounters or images have been invented for this page.",
    ),
  );
  grid.append(notes);
  root.append(grid, Button("Back", c.back));
  return { root, dispose: () => {} };
}
