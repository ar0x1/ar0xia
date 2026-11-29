import { node } from "./Button";
import { formatSaveCard, type MenuCheckpoint } from "../SaveRepository";
export function SaveCard(value: MenuCheckpoint | null): {
  root: HTMLElement;
  dispose(): void;
} {
  const root = node("article", "menu-save-card");
  let url: string | null = null;
  if (value) {
    if (value.thumbnail) {
      url = URL.createObjectURL(value.thumbnail);
      const img = node("img");
      img.src = url;
      img.alt = "Your last checkpoint in the Waterline Territories";
      root.append(img);
    }
    root.append(
      node("small", "menu-kicker", "LAST LIGHT • LOCAL CHECKPOINT"),
      node("p", "", formatSaveCard(value.rpg, value.living, value.playSeconds)),
    );
  } else
    root.append(
      node("small", "menu-kicker", "A BLANK PAGE"),
      node(
        "p",
        "",
        "Your journey has yet to be written.\nBegin in the Aurelia Resonance Basin.",
      ),
    );
  return {
    root,
    dispose: () => {
      if (url) URL.revokeObjectURL(url);
    },
  };
}
