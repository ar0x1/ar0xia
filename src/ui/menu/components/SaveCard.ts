import { node } from "./Button";
import { formatSaveCard, type MenuCheckpoint } from "../SaveRepository";
/** Blob remains in IDB; a cancellable reader avoids revoked-URL races on fast screen changes. */
export function SaveCard(value: MenuCheckpoint | null): {
  root: HTMLElement;
  dispose(): void;
} {
  const root = node("article", "menu-save-card");
  let reader: FileReader | null = null;
  let disposed = false;
  if (value) {
    if (value.thumbnail) {
      const img = node("img");
      img.alt = "Your last checkpoint in the Waterline Territories";
      root.append(img);
      reader = new FileReader();
      reader.onload = () => {
        if (!disposed && typeof reader?.result === "string")
          img.src = reader.result;
      };
      reader.onerror = () => {
        img.remove();
      };
      reader.readAsDataURL(value.thumbnail);
    }
    root.append(
      node("small", "menu-kicker", "LAST LIGHT • LOCAL CHECKPOINT"),
      node(
        "p",
        "",
        formatSaveCard(
          value.rpg,
          value.living,
          value.savedAt > 0 ? value.playSeconds : null,
        ),
      ),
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
      disposed = true;
      if (reader) {
        reader.onload = null;
        reader.onerror = null;
        if (reader.readyState === FileReader.LOADING) reader.abort();
        reader = null;
      }
    },
  };
}
