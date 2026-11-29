import type { InterfacePage } from "../../gameplay/rpg/RpgTypes";
import type { EngineEventMap } from "../EngineEvents";
import type { EventBus } from "../EventBus";
import {
  createEmptyInputSnapshot,
  type IInputAdapter,
  type InputContext,
  type InputSnapshot,
  type MutableInputSnapshot,
  resetFrameInputSnapshot,
} from "./InputActions";

/**
 * Centralized device-agnostic input coordinator.
 * Merges registered physical adapters (PC Keyboard/Mouse now; Touch/Gamepad ready)
 * into a single normalized snapshot and enforces an InputContext focus stack.
 */
export class InputManager {
  private readonly adapters: IInputAdapter[] = [];
  private readonly contextStack: InputContext[] = ["gameplay"];
  private readonly snapshot: MutableInputSnapshot = createEmptyInputSnapshot();

  // Immediate semantic UI input continues while the simulation loop is paused.
  private readonly interfaceKey = (event: KeyboardEvent): void => {
    if (
      event.repeat ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      (event.code !== "Escape" &&
        event.target instanceof HTMLElement &&
        ["INPUT", "SELECT", "TEXTAREA"].includes(event.target.tagName))
    )
      return;
    const bindings: Record<string, InterfacePage> = {
      Escape: "menu",
      KeyI: "inventory",
      KeyL: "quests",
      KeyB: "character",
      KeyH: "equipment",
      KeyY: "map",
    };
    const page = bindings[event.code];
    if (page) {
      event.preventDefault();
      this.eventBus?.emit("rpg:interface-action", { page });
    }
  };
  public constructor(private readonly eventBus?: EventBus<EngineEventMap>) {
    if (typeof window !== "undefined")
      window.addEventListener("keydown", this.interfaceKey);
  }

  public get currentContext(): InputContext {
    return this.contextStack[this.contextStack.length - 1] ?? "gameplay";
  }

  public get state(): InputSnapshot {
    return this.snapshot;
  }

  public setKeyBindings(
    bindings: import("./InputActions").KeyBindingsConfig,
  ): void {
    for (const adapter of this.adapters) adapter.setKeyBindings?.(bindings);
    this.resetAllStates();
  }

  public registerAdapter(adapter: IInputAdapter): void {
    if (this.adapters.some((existing) => existing.id === adapter.id)) {
      throw new Error(`Input adapter "${adapter.id}" is already registered.`);
    }
    this.adapters.push(adapter);
  }

  public unregisterAdapter(adapterId: string): boolean {
    const idx = this.adapters.findIndex((a) => a.id === adapterId);
    if (idx < 0) return false;
    const [removed] = this.adapters.splice(idx, 1);
    removed?.dispose();
    return true;
  }

  public pushContext(context: InputContext): void {
    const previous = this.currentContext;
    this.contextStack.push(context);
    if (this.currentContext !== previous) {
      this.eventBus?.emit("input:context-changed", {
        context: this.currentContext,
      });
    }
  }

  public popContext(): InputContext {
    if (this.contextStack.length > 1) {
      const previous = this.currentContext;
      this.contextStack.pop();
      if (this.currentContext !== previous) {
        this.eventBus?.emit("input:context-changed", {
          context: this.currentContext,
        });
      }
    }
    return this.currentContext;
  }

  public pollFrame(): InputSnapshot {
    const context = this.currentContext;
    const allowGameplay = context === "gameplay";
    resetFrameInputSnapshot(this.snapshot, context);

    for (let i = 0; i < this.adapters.length; i += 1) {
      const adapter = this.adapters[i]!;
      const hadActivity = adapter.poll(this.snapshot, allowGameplay);
      if (hadActivity) {
        this.snapshot.activeDevice = adapter.deviceKind;
      }
    }

    // Clamp combined movement vector to unit circle so diagonal movement never exceeds speed 1.0.
    const magSq =
      this.snapshot.moveX * this.snapshot.moveX +
      this.snapshot.moveY * this.snapshot.moveY;
    if (magSq > 1) {
      const invMag = 1 / Math.sqrt(magSq);
      this.snapshot.moveX *= invMag;
      this.snapshot.moveY *= invMag;
    }
    this.snapshot.elevateY = Math.max(-1, Math.min(1, this.snapshot.elevateY));

    return this.snapshot;
  }

  public resetAllStates(): void {
    for (let i = 0; i < this.adapters.length; i += 1) {
      this.adapters[i]!.resetState();
    }
    resetFrameInputSnapshot(this.snapshot, this.currentContext);
  }

  public dispose(): void {
    if (typeof window !== "undefined")
      window.removeEventListener("keydown", this.interfaceKey);
    for (let i = this.adapters.length - 1; i >= 0; i -= 1) {
      this.adapters[i]!.dispose();
    }
    this.adapters.length = 0;
    this.contextStack.length = 0;
    this.contextStack.push("gameplay");
  }
}
