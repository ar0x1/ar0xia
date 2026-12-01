import { Button, node } from "../components/Button";
import { Tooltip } from "../components/Tooltip";
import type { Screen, ScreenContext } from "../MenuTypes";

function icon(name: string): HTMLImageElement {
  const image = node("img", "menu-title-icon");
  image.src = `/assets/ui/icons/${name}.svg`;
  image.alt = "";
  image.width = image.height = 20;
  return image;
}

export function TitleScreen(c: ScreenContext): Screen {
  const root = node("section", "menu-title"),
    composition = node("div", "menu-title-composition"),
    brand = node("header", "menu-brand");
  brand.innerHTML = `<div class="menu-brand-overline"><span></span> AN ORIGINAL OPEN-WORLD ADVENTURE</div>
    <h1 class="menu-wordmark" aria-label="AR0XIA"><span aria-hidden="true">AR</span><svg class="menu-resonance" viewBox="0 0 100 112" aria-hidden="true"><g fill="none" stroke="currentColor"><ellipse cx="50" cy="56" rx="32" ry="43" stroke-width="1.5"/><ellipse cx="50" cy="56" rx="40" ry="35" transform="rotate(-28 50 56)" stroke-width=".7"/><path d="M50 0v23m0 66v23M4 56h23m46 0h23" stroke-width=".7"/><path d="m50 44 6 12-6 12-6-12Z" fill="currentColor" stroke="none"/><circle cx="50" cy="56" r="49" stroke-dasharray="1 12" stroke-width=".6"/></g></svg><span aria-hidden="true">XIA</span></h1>
    <div class="menu-brand-subtitle"><i></i> THE WATERLINE TERRITORIES <i></i></div>`;
  const invitation = node(
    "p",
    "menu-title-invitation",
    "For every road still waiting.",
  );
  const nav = node("nav", "menu-main-nav");
  nav.setAttribute("aria-label", "Main menu");
  nav.setAttribute("role", "menu");
  const action = (
    label: string,
    symbol: string,
    run: () => void,
    primary = false,
  ) => {
    const button = Button(label, run, primary ? "menu-title-primary" : "");
    button.querySelector(".menu-button-mark")!.replaceChildren(icon(symbol));
    button
      .querySelector(".menu-button-mark")!
      .setAttribute("aria-hidden", "true");
    button
      .querySelector(".menu-button-arrow")!
      .setAttribute("aria-hidden", "true");
    button
      .querySelector(".menu-button-arrow")!
      .replaceChildren(icon("arrow-right"));
    if (primary) {
      const note = node(
        "small",
        "menu-title-action-note",
        c.checkpoint ? "Return to your story" : "Step beyond the familiar",
      );
      note.setAttribute("aria-hidden", "true");
      button.querySelector(".menu-button-label")!.append(note);
    }
    return button;
  };
  const continueButton = action(
    "Continue",
    "rotate-ccw",
    () => {
      void c.start();
    },
    !!c.checkpoint,
  );
  continueButton.classList.add("menu-title-continue");
  continueButton.disabled = !c.checkpoint;
  if (!c.checkpoint)
    Tooltip(continueButton, "No checkpoint yet. Begin a New Journey.");
  const newButton = action(
    "New Journey",
    "compass",
    () => {
      if (c.checkpoint) c.go("NewGameConfirm");
      else void c.start();
    },
    !c.checkpoint,
  );
  newButton.classList.add("menu-title-new");
  nav.append(
    ...(c.checkpoint
      ? [continueButton, newButton]
      : [newButton, continueButton]),
    action("Load / Saves", "folder-open", () => c.go("Saves")),
    action("Settings", "settings-2", () => c.go("Settings")),
    action("Codex / Gallery", "book-open", () => c.go("Codex")),
    action("Credits", "scroll-text", () => c.go("Credits")),
  );
  let firstEnabled = true;
  nav.querySelectorAll<HTMLButtonElement>("button").forEach((b, i) => {
    b.style.setProperty("--order", String(i));
    b.setAttribute("role", "menuitem");
    b.tabIndex = !b.disabled && firstEnabled ? 0 : -1;
    if (!b.disabled) firstEnabled = false;
  });
  const sound = node("button", "menu-title-sound"),
    soundIcon = icon("volume-2"),
    soundLabel = node("span");
  sound.type = "button";
  sound.append(soundIcon, soundLabel);
  const updateSound = () => {
    const muted = c.settings.value.muted;
    sound.setAttribute("aria-label", muted ? "Unmute audio" : "Mute audio");
    sound.setAttribute("aria-pressed", String(muted));
    soundIcon.src = `/assets/ui/icons/${muted ? "volume-x" : "volume-2"}.svg`;
    soundLabel.textContent = muted ? "Sound off" : "Sound on";
  };
  sound.onclick = () => c.settings.set({ muted: !c.settings.value.muted });
  updateSound();
  const off = c.settings.subscribe(updateSound);
  composition.append(brand, invitation, nav);
  root.append(composition, sound);
  return { root, dispose: off };
}
