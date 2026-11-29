export function node<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls = "",
  text = "",
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  e.textContent = text;
  return e;
}
export function Button(
  label: string,
  action: () => void,
  cls = "",
): HTMLButtonElement {
  const b = node("button", `menu-button ${cls}`);
  b.type = "button";
  b.append(
    node("span", "menu-button-mark", "◇"),
    node("span", "menu-button-label", label),
    node("span", "menu-button-arrow", "↗"),
  );
  b.onclick = action;
  return b;
}
