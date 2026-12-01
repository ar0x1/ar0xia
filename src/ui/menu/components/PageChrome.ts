import { Button, node } from "./Button";

/** Locally vendored, licensed UI symbols. Empty alt keeps control names clean. */
export function MenuIcon(name: string, kenney = false): HTMLImageElement {
  const icon = node("img", "menu-ui-icon");
  icon.src = `/assets/ui/${kenney ? "kenney" : "icons"}/${name}.${kenney ? "png" : "svg"}`;
  icon.alt = "";
  icon.width = icon.height = 20;
  icon.setAttribute("aria-hidden", "true");
  return icon;
}
export function IconButton(
  label: string,
  icon: string,
  action: () => void,
  cls = "",
  kenney = false,
): HTMLButtonElement {
  const button = Button(label, action, cls);
  button
    .querySelector(".menu-button-mark")!
    .replaceChildren(MenuIcon(icon, kenney));
  button
    .querySelector(".menu-button-mark")!
    .setAttribute("aria-hidden", "true");
  button
    .querySelector(".menu-button-arrow")!
    .setAttribute("aria-hidden", "true");
  return button;
}
export function PageHeader(
  icon: string,
  category: string,
  title: string,
  description: string,
): HTMLElement {
  const header = node("header", "menu-page-header"),
    emblem = node("div", "menu-page-emblem"),
    text = node("div");
  emblem.append(MenuIcon(icon));
  text.append(
    node("small", "menu-kicker", category),
    node("h1", "", title),
    node("p", "", description),
  );
  header.append(emblem, text);
  return header;
}
export function PageFooter(back: () => void, note = ""): HTMLElement {
  const footer = node("footer", "menu-page-footer");
  footer.append(IconButton("Back", "arrow-left", back));
  if (note) footer.append(node("span", "menu-page-footnote", note));
  return footer;
}
