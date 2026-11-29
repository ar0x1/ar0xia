export function Tooltip(target: HTMLElement, text: string): void {
  target.title = text;
  target.setAttribute("aria-description", text);
}
