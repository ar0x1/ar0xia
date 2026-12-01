import { Button, node } from "../components/Button";
import type { Screen, ScreenContext } from "../MenuTypes";
export function CreditsScreen(c: ScreenContext): Screen {
  const root = node("section", "menu-page menu-credits menu-glass"),
    roll = node("div", "menu-credits-roll");
  roll.append(
    node("small", "menu-kicker", "A SEASON THAT WAS NEVER SENT"),
    node("h1", "", "AR0XIA"),
    node("p", "", "An original world by ar0x1\nThe Waterline Territories"),
    node("h2", "", "Built with"),
    node(
      "p",
      "",
      "Three.js • MIT\nRapier • Apache-2.0\nTypeScript • Apache-2.0\nVite & Vitest • MIT",
    ),
    node("h2", "", "Original prototype art & sound"),
    node(
      "p",
      "",
      "Procedural world kits, Wayfarer, residents,\nHollow Aether Constructs and wildlife.\nSynthesized soundscapes and interface tones.\nSee the world content catalogue for provenance.",
    ),
    node("h2", "", "Playable character & animation"),
    node(
      "p",
      "",
      "Sasha · user-supplied FBX and textures\nar0x1/ar0x-assets on GitHub",
    ),
    node(
      "p",
      "",
      "Retargeted motion · Quaternius\nUniversal Animation Library Standard · CC0 1.0",
    ),
    node("h2", "", "Imported biome scenery"),
    node(
      "p",
      "",
      "Trees, shrubs, rocks and flowers · user-selected tree.fbx\nar0x1/ar0x-assets on GitHub\nModel distribution rights not independently verified.",
    ),
    node("h2", "", "Imported weapon visual"),
    node(
      "p",
      "",
      "Dark Night Samurai · user-selected textured FBX\nar0x1/ar0x-assets on GitHub",
    ),
    node("h2", "", "Title screen art & design"),
    node(
      "p",
      "",
      "Original AI-generated Waterline environment key art (illustration, not gameplay).\nCinzel · The Cinzel Project Authors · SIL Open Font License 1.1\nManrope · The Manrope Project Authors · SIL Open Font License 1.1\nLucide icons · Lucide Contributors · ISC / MIT (see asset license).\nOriginal DOM/CSS components and motion; no animation framework.",
    ),
    node("h2", "", "For every road still waiting."),
    node("p", "", "Thank you for returning to the light."),
  );
  const button = Button("Hold to skip · Escape to return", () => {});
  let timer: ReturnType<typeof setTimeout> | null = null;
  const cancel = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    button.classList.remove("holding");
  };
  const hold = () => {
    if (timer) return;
    button.classList.add("holding");
    timer = setTimeout(() => {
      timer = null;
      c.back();
    }, c.settings.value.holdConfirmMs);
  };
  button.onpointerdown = hold;
  button.onpointerup = cancel;
  button.onpointerleave = cancel;
  button.onkeydown = (e) => {
    if (e.code === "Space" || e.code === "Enter") {
      e.preventDefault();
      hold();
    }
  };
  button.onkeyup = cancel;
  button.onblur = cancel;
  root.append(roll, button);
  return { root, dispose: cancel };
}
