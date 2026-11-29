import { Button, node } from "../components/Button";
import { SaveCard } from "../components/SaveCard";
import { Modal } from "../components/Modal";
import type { Screen, ScreenContext } from "../MenuTypes";
export function downloadSave(text: string): void {
  const url = URL.createObjectURL(
      new Blob([text], { type: "application/json" }),
    ),
    a = node("a");
  a.href = url;
  a.download = "ar0xia-journey.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function importSave(c: ScreenContext): HTMLInputElement {
  const input = node("input");
  input.type = "file";
  input.accept = "application/json,.json";
  input.setAttribute("aria-label", "Import save JSON");
  input.onchange = () => {
    const file = input.files?.[0];
    if (!file) return;
    if (file.size > 4_000_000) {
      c.announce("Import rejected: file exceeds 4 MB");
      return;
    }
    Modal(
      c.host,
      "Import this journey?",
      "This replaces the current checkpoint; the previous current becomes backup. Reload after importing to restore all world state.",
      () => {
        void file
          .text()
          .then((t) => c.ports.importJourney(t))
          .catch((e) => c.announce(String(e)));
      },
      "Import",
    );
  };
  return input;
}
export async function SavesScreen(c: ScreenContext): Promise<Screen> {
  const root = node("section", "menu-page menu-glass"),
    cards: (() => void)[] = [];
  root.append(
    node("small", "menu-kicker", "PAGES KEPT IN THIS BROWSER"),
    node("h1", "", "Your journeys"),
    node(
      "p",
      "",
      "Two local checkpoints. Exports are portable; browser storage can be cleared by your device.",
    ),
  );
  const slots = await c.saves.list(),
    grid = node("div", "menu-save-grid");
  for (const slot of ["current", "backup"] as const) {
    const column = node("section", "menu-slot"),
      value = slots[slot],
      card = SaveCard(value);
    cards.push(card.dispose);
    column.append(
      node(
        "h2",
        "",
        slot === "current" ? "Current checkpoint" : "Backup checkpoint",
      ),
      card.root,
    );
    if (value)
      column.append(
        Button("Load checkpoint", () => {
          void c.start(slot);
        }),
        Button("Export JSON", () => {
          void c.saves
            .exportJSON(slot)
            .then(downloadSave)
            .catch((e) => c.announce(String(e)));
        }),
        Button("Delete checkpoint", () =>
          Modal(
            c.host,
            "Delete checkpoint?",
            "This removes the selected local checkpoint. Export first if you want to keep it.",
            () => {
              void c.saves
                .remove(slot)
                .then(() => {
                  c.announce("Checkpoint deleted");
                  c.back();
                })
                .catch((e) => c.announce(String(e)));
            },
            "Delete",
          ),
        ),
      );
    else
      column.append(node("p", "menu-muted", "No valid checkpoint recorded."));
    grid.append(column);
  }
  root.append(grid, importSave(c), Button("Back", c.back));
  return { root, dispose: () => cards.forEach((fn) => fn()) };
}
