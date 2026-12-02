import { node } from "../components/Button";
import { PageHeader, PageFooter, MenuIcon } from "../components/PageChrome";
import type { Screen, ScreenContext } from "../MenuTypes";

export function CreditsScreen(c: ScreenContext): Screen {
  const root = node("section", "menu-page menu-credits menu-glass"),
    content = node("div", "menu-credits-content"),
    grid = node("div", "menu-credits-grid");
  content.tabIndex = 0;
  content.setAttribute("aria-label", "Credits and asset licenses");
  for (const [icon, title, text] of [
    [
      "compass",
      "An original world",
      "AR0XIA · The Waterline Territories\nCreated by ar0x1.",
    ],
    [
      "monitor",
      "Technology",
      "Three.js · MIT\nRapier · Apache-2.0\nTypeScript · Apache-2.0\nVite & Vitest · MIT",
    ],
    [
      "gamepad-2",
      "Character & motion",
      "Anime Girl Kawaii · user-selected GLB and embedded textures\nar0x1/ar0x-assets\nQuaternius Universal Animation Library Standard · CC0 1.0",
    ],
    [
      "map-pin",
      "World & equipment",
      "User-selected tree.fbx scenery and Dark Night Samurai sword from ar0x1/ar0x-assets. Model distribution rights not independently verified.\nOriginal procedural world kits, residents and wildlife.",
    ],
    [
      "speaker",
      "Sound",
      "Procedural ambience and interface tones. No music soundtrack shipped.\nWind, water, settlement and wildlife sound layers.",
    ],
    [
      "book-open",
      "Interface & open assets",
      "Cinzel & Manrope Project Authors · SIL OFL 1.1\nLucide Contributors · ISC / MIT\nKenney Game Icons · CC0 1.0\nNative DOM/CSS components and motion.\nThe title background is the live in-engine world, not an image.",
    ],
  ]) {
    const card = node("article", "menu-credit-card");
    card.append(MenuIcon(icon!), node("h2", "", title), node("p", "", text));
    grid.append(card);
  }
  content.append(
    grid,
    node("p", "menu-credit-thanks", "Thank you for exploring the Waterline."),
  );
  root.append(
    PageHeader(
      "scroll-text",
      "THE PEOPLE & TOOLS",
      "Credits",
      "An original journey, made with an open-source foundation.",
    ),
    content,
    PageFooter(c.back),
  );
  // Deliberately static. Only user input scrolls; Back/Enter/Escape are immediate.
  return { root, dispose: () => {} };
}
