import { Button, node } from "./Button";
import {
  DEFAULT_KEY_BINDINGS,
  type KeyBindingsConfig,
} from "../../../core/input/InputActions";
import { bindingConflict, rebind, type BindingAction } from "../Keybindings";
import { Modal } from "./Modal";
const label = (key: string) =>
  key.replace(/([A-Z])/g, " $1").replace(/^./, (s) => s.toUpperCase());
export function KeybindRow(
  action: BindingAction,
  bindings: () => KeyBindingsConfig,
  change: (v: KeyBindingsConfig) => void,
  host: HTMLElement,
): HTMLElement {
  const row = node("div", "menu-keybind"),
    key = Button(bindings()[action].join(" / "), () => {
      const dialog = Modal(
        host,
        `Bind ${label(action)}`,
        "Press a key or a mouse button. Escape cancels. Reserved menu and diagnostic keys cannot be rebound.",
        () => {},
        "Close",
      );
      const capture = (e: KeyboardEvent | MouseEvent) => {
        if (e instanceof KeyboardEvent && e.code === "Escape") return;
        const code = e instanceof KeyboardEvent ? e.code : `Mouse${e.button}`;
        if (
          !/^(Key[A-Z]|Digit[0-9]|Arrow(Up|Down|Left|Right)|Space|Tab|CapsLock|Shift(Left|Right)|Alt(Left|Right)|Control(Left|Right)|Mouse[0-2])$/.test(
            code,
          ) ||
          [
            "KeyI",
            "KeyL",
            "KeyB",
            "KeyH",
            "KeyY",
            "KeyP",
            "KeyT",
            "KeyG",
            "KeyV",
          ].includes(code)
        )
          return;
        e.preventDefault();
        e.stopImmediatePropagation();
        dialog.close();
        const conflict = bindingConflict(bindings(), action, code);
        const apply = () => {
          change(rebind(bindings(), action, code, !!conflict));
          key.querySelector(".menu-button-label")?.replaceChildren(code);
        };
        if (conflict)
          Modal(
            host,
            "Binding conflict",
            `${code} belongs to ${label(conflict)}. Swap its key with ${label(action)}?`,
            apply,
            "Swap",
          );
        else apply();
      };
      dialog.root.addEventListener("keydown", capture, true);
      dialog.root.addEventListener("mousedown", capture, true);
    });
  row.dataset.action = action;
  key.setAttribute("aria-label", `Rebind ${label(action)}`);
  row.append(
    node("span", "", label(action)),
    key,
    Button("Reset", () => {
      const conflicts = DEFAULT_KEY_BINDINGS[action].some(
        (code) => !!bindingConflict(bindings(), action, code),
      );
      if (conflicts) {
        Modal(
          host,
          "Reset conflicts with another action",
          "Resetting this action would duplicate a key. Reset all bindings instead, or cancel and rebind with Swap.",
          () => change(structuredClone(DEFAULT_KEY_BINDINGS)),
          "Reset all",
        );
        return;
      }
      change({ ...bindings(), [action]: [...DEFAULT_KEY_BINDINGS[action]] });
      key
        .querySelector(".menu-button-label")
        ?.replaceChildren(DEFAULT_KEY_BINDINGS[action].join(" / "));
    }),
  );
  return row;
}
