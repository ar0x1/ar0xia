import { node } from "./Button";
export function Toggle(
  label: string,
  value: boolean,
  change: (b: boolean) => void,
): HTMLLabelElement {
  const row = node("label", "menu-setting toggle"),
    input = node("input");
  input.type = "checkbox";
  input.setAttribute("aria-label", label);
  input.checked = value;
  input.setAttribute("role", "switch");
  input.onchange = () => change(input.checked);
  row.append(node("span", "", label), input);
  return row;
}
