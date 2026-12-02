import type { KeyBindingsConfig } from "../../core/input/InputActions";
export type BindingAction = keyof KeyBindingsConfig;
export function bindingConflict(
  bindings: KeyBindingsConfig,
  action: BindingAction,
  code: string,
): BindingAction | undefined {
  return (Object.keys(bindings) as BindingAction[]).find(
    (k) => k !== action && bindings[k].includes(code),
  );
}
/** Swap the conflicting key with this action's primary; preserve unrelated secondary keys. */
export function rebind(
  bindings: KeyBindingsConfig,
  action: BindingAction,
  code: string,
  swap = false,
): KeyBindingsConfig {
  const conflict = bindingConflict(bindings, action, code);
  if (conflict && !swap) throw new Error(`Already bound to ${conflict}`);
  const next = structuredClone(bindings),
    old = bindings[action][0];
  if (conflict)
    Object.assign(next, {
      [conflict]: [
        ...new Set(
          bindings[conflict].map((k) => (k === code ? (old ?? code) : k)),
        ),
      ],
    });
  Object.assign(next, { [action]: [code] });
  return next;
}
