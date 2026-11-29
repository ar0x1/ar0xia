import { Button, node } from "../components/Button";
import type { Screen, ScreenContext } from "../MenuTypes";
export function PauseScreen(c: ScreenContext): Screen {
  const root = node("section", "menu-pause menu-glass"),
    s = c.ports.summary();
  root.append(
    node("small", "menu-kicker", "A BREATH BETWEEN CHAPTERS"),
    node("h1", "", "Journey paused"),
    node(
      "p",
      "menu-pause-meta",
      `${s.region}\n${s.hour.toFixed(1)}h · ${s.weather}`,
    ),
  );
  const nav = node("nav", "menu-main-nav");
  nav.setAttribute("aria-label", "Pause menu");
  nav.append(Button("Resume", () => c.go("Playing"), "continue"));
  for (const [page, label] of [
    ["inventory", "Inventory · I"],
    ["quests", "Quests · L"],
    ["character", "Character · B"],
    ["equipment", "Equipment · H"],
    ["map", "Map · Y"],
  ] as const)
    nav.append(Button(label, () => c.ports.gameplayPage(page)));
  nav.append(
    Button("Settings", () => c.go("Settings")),
    Button("Save Now", () => {
      void c.save();
    }),
    Button("Load / Saves", () => c.go("Saves")),
    Button("Quit to Title", () => {
      void c.save().then((saved) => {
        if (saved) c.go("Title");
      });
    }),
  );
  root.append(
    nav,
    node("p", "menu-pause-quest", `TRACKED JOURNEY\n${s.quest}`),
  );
  nav.setAttribute("role", "menu");
  nav.querySelectorAll<HTMLButtonElement>("button").forEach((b, i) => {
    b.setAttribute("role", "menuitem");
    b.tabIndex = i === 0 ? 0 : -1;
  });
  return { root, dispose: () => {} };
}
