import { MenuIcon } from "./PageChrome";
import { node } from "./Button";
export function Tabs(
  labels: readonly string[],
  select: (name: string) => void,
): HTMLElement {
  const nav = node("div", "menu-tabs");
  nav.setAttribute("role", "tablist");
  nav.setAttribute("aria-label", "Settings categories");
  labels.forEach((label, index) => {
    const b = node("button");
    const icons: Record<string, string> = {
      Graphics: "monitor",
      Audio: "speaker",
      Controls: "gamepad-2",
      Gameplay: "sliders-horizontal",
      Accessibility: "eye",
      Data: "database",
    };
    if (icons[label]) b.append(MenuIcon(icons[label]!));
    b.append(node("span", "", label));
    b.type = "button";
    b.id = `menu-tab-${label}`;
    b.setAttribute("role", "tab");
    b.setAttribute("aria-selected", String(index === 0));
    b.setAttribute("aria-controls", "menu-settings-panel");
    b.tabIndex = index === 0 ? 0 : -1;
    b.onclick = () => {
      for (const child of nav.children) {
        child.setAttribute("aria-selected", String(child === b));
        (child as HTMLElement).tabIndex = child === b ? 0 : -1;
      }
      select(label);
    };
    nav.append(b);
  });
  nav.onkeydown = (e) => {
    if (
      ![
        "ArrowUp",
        "ArrowDown",
        "ArrowLeft",
        "ArrowRight",
        "KeyQ",
        "KeyE",
        "BracketLeft",
        "BracketRight",
      ].includes(e.code)
    )
      return;
    e.preventDefault();
    e.stopPropagation();
    const items = [...nav.querySelectorAll<HTMLButtonElement>("button")],
      i = items.indexOf(document.activeElement as HTMLButtonElement),
      d = ["ArrowUp", "ArrowLeft", "KeyQ", "BracketLeft"].includes(e.code)
        ? -1
        : 1;
    const next = items[(i + d + items.length) % items.length];
    next?.click();
    next?.focus();
  };
  return nav;
}
