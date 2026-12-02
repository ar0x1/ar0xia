import type { EngineEventMap } from "../../core/EngineEvents";
import type { EventBus } from "../../core/EventBus";
export type MenuState =
  | "Boot"
  | "Title"
  | "Saves"
  | "Settings"
  | "Codex"
  | "Credits"
  | "NewGameConfirm"
  | "Loading"
  | "Playing"
  | "Paused";
export const MENU_TRANSITIONS: Record<MenuState, readonly MenuState[]> = {
  Boot: ["Title"],
  Title: ["Saves", "Settings", "Codex", "Credits", "NewGameConfirm", "Loading"],
  Saves: ["Title", "Paused", "Loading"],
  Settings: ["Title", "Paused"],
  Codex: ["Title"],
  Credits: ["Title"],
  NewGameConfirm: ["Title", "Loading"],
  Loading: ["Playing", "Title"],
  Playing: ["Paused"],
  Paused: ["Playing", "Settings", "Saves", "Title"],
};
/** Pure state machine: presentation and storage are adapters, never globals. */
export class MenuController {
  public state: MenuState = "Boot";
  public returnTo: "Title" | "Paused" = "Title";
  public constructor(
    private bus: EventBus<EngineEventMap>,
    private strict = import.meta.env.DEV,
  ) {}
  public transition(next: MenuState): boolean {
    if (!MENU_TRANSITIONS[this.state].includes(next)) {
      const message = `Illegal menu transition ${this.state} → ${next}`;
      if (this.strict) throw new Error(message);
      console.warn(message);
      return false;
    }
    const previous = this.state;
    if (previous === "Title" || previous === "Paused") this.returnTo = previous;
    this.state = next;
    this.bus.emit("menu:action", { previous, current: next });
    if (next === "Playing") this.bus.emit("menu:closed", { previous });
    else this.bus.emit("menu:opened", { state: next });
    return true;
  }
  public back(): void {
    this.transition(this.returnTo);
  }
}
