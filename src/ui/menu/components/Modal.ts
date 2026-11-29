import { Button, node } from "./Button";
export interface ModalHandle {
  root: HTMLElement;
  close(): void;
}
export function Modal(
  host: HTMLElement,
  title: string,
  body: string,
  accept: () => void,
  acceptLabel = "Confirm",
  onClose: () => void = () => {},
): ModalHandle {
  const previous = document.activeElement,
    root = node("div", "menu-modal-scrim"),
    panel = node("section", "menu-dialog");
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-modal", "true");
  panel.setAttribute("aria-label", title);
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    root.remove();
    if (previous instanceof HTMLElement && previous.isConnected)
      previous.focus();
    onClose();
  };
  panel.append(
    node("small", "menu-kicker", "A MOMENT, WAYFARER"),
    node("h2", "", title),
    node("p", "", body),
  );
  const actions = node("div", "menu-dialog-actions");
  actions.append(
    Button("Cancel", close),
    Button(
      acceptLabel,
      () => {
        close();
        accept();
      },
      "primary",
    ),
  );
  panel.append(actions);
  root.append(panel);
  host.append(root);
  root.onkeydown = (e) => {
    e.stopPropagation();
    if (
      e.code === "Escape" ||
      (e.code === "Backspace" && !(e.target instanceof HTMLInputElement))
    ) {
      e.preventDefault();
      close();
    }
    if (e.code === "Tab") {
      const nodes = [...panel.querySelectorAll<HTMLElement>("button,input")],
        first = nodes[0],
        last = nodes[nodes.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    }
  };
  actions.querySelector("button")?.focus();
  return { root, close };
}
