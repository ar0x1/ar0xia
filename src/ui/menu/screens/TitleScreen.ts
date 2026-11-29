import { Button, node } from "../components/Button";
import { SaveCard } from "../components/SaveCard";
import { Tooltip } from "../components/Tooltip";
import type { Screen, ScreenContext } from "../MenuTypes";
export function TitleScreen(c: ScreenContext): Screen {
  const root = node("section", "menu-title"),
    brand = node("header", "menu-brand");
  brand.innerHTML = `<div class="menu-brand-overline"><span>✦</span> AN ORIGINAL OPEN-WORLD JOURNEY <span>01 — ∞</span></div><svg class="menu-wordmark" viewBox="0 0 500 126" role="img" aria-label="AR0XIA"><defs><linearGradient id="wordmark-light" x2=".6" y2="1"><stop stop-color="#fff7df"/><stop offset=".55" stop-color="#e5c78e"/><stop offset="1" stop-color="#b4cfc7"/></linearGradient></defs><g fill="url(#wordmark-light)" font-family="Georgia,serif" font-size="103" letter-spacing="5"><text x="0" y="99">AR</text><text x="277" y="99">XIA</text></g><g class="menu-resonance" fill="none" stroke="url(#wordmark-light)"><ellipse cx="225" cy="64" rx="33" ry="43" stroke-width="3"/><ellipse cx="225" cy="64" rx="42" ry="35" transform="rotate(-24 225 64)"/><path d="M225 12v14m0 76v14m-50-52h14m72 0h14"/><path d="m225 55 5 9-5 9-5-9Z" fill="#f9e5b3"/></g></svg><div class="menu-brand-subtitle"><i></i> THE WATERLINE TERRITORIES <i></i></div>`;
  const nav = node("nav", "menu-main-nav");
  nav.setAttribute("aria-label", "Main menu");
  const continueButton = Button(
    "Continue",
    () => {
      void c.start();
    },
    "continue",
  );
  continueButton.disabled = !c.checkpoint;
  if (!c.checkpoint)
    Tooltip(continueButton, "No checkpoint yet. Begin a New Journey.");
  nav.append(
    continueButton,
    Button("New Journey", () => {
      if (c.checkpoint) c.go("NewGameConfirm");
      else void c.start();
    }),
    Button("Load / Saves", () => c.go("Saves")),
    Button("Settings", () => c.go("Settings")),
    Button("Codex / Gallery", () => c.go("Codex")),
    Button("Credits", () => c.go("Credits")),
  );
  const card = SaveCard(c.checkpoint),
    aside = node("aside", "menu-title-aside");
  aside.append(
    node("span", "menu-chapter-tag", "CHAPTER 01 / THE UNSENT SEASON"),
    node("div", "menu-story-seal", "◈"),
    node("h1", "", "Some seasons\nwait for you."),
    node(
      "p",
      "menu-lore",
      "Beyond the last windchime,\na world remembers the light.",
    ),
  );
  const lower = node("div", "menu-title-lower");
  lower.append(
    card.root,
    node(
      "span",
      "menu-coordinate",
      "AURELIA BASIN\n24° RESONANCE • GOLDEN TIDE",
    ),
  );
  root.append(brand, nav, aside, lower);
  nav.setAttribute("role", "menu");
  nav.querySelectorAll<HTMLButtonElement>("button").forEach((b, i) => {
    b.style.setProperty("--order", String(i));
    b.setAttribute("role", "menuitem");
    b.tabIndex = i === 0 ? 0 : -1;
  });
  return { root, dispose: card.dispose };
}
