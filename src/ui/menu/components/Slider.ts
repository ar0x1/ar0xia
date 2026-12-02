import { node } from "./Button";
export function Slider(
  label: string,
  value: number,
  min: number,
  max: number,
  step: number,
  change: (n: number) => void,
  format: (n: number) => string = String,
): HTMLLabelElement {
  const row = node("label", "menu-setting"),
    text = node("span", "", label),
    out = node("output", "", format(value)),
    input = node("input");
  input.type = "range";
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  input.value = String(value);
  input.setAttribute("aria-label", label);
  const update = () => {
    out.value = format(Number(input.value));
    input.setAttribute("aria-valuetext", out.value);
  };
  update();
  input.oninput = () => {
    update();
    change(Number(input.value));
  };
  row.append(text, out, input);
  return row;
}
