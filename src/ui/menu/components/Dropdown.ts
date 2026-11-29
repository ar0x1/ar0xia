import { node } from "./Button";
export function Dropdown(
  label: string,
  value: string,
  options: readonly string[],
  change: (s: string) => void,
): HTMLLabelElement {
  const row = node("label", "menu-setting"),
    select = node("select");
  select.setAttribute("aria-label", label);
  for (const id of options) {
    const o = node("option", "", id);
    o.value = id;
    select.append(o);
  }
  select.value = value;
  select.onchange = () => change(select.value);
  row.append(node("span", "", label), select);
  return row;
}
