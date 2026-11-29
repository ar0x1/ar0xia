import type { EventBus } from "../core/EventBus";
import type { EngineEventMap } from "../core/EngineEvents";
/** Spatial talk readiness; M7 dialogue is owned by the RPG layer. */
export class LivingWorldHud {
  private readonly root = document.createElement("div");
  private readonly prompt = document.createElement("div");
  private readonly greeting = document.createElement("div");
  private readonly unsubscribers: (() => void)[];
  private remaining = 0;
  public constructor(host: HTMLElement, bus: EventBus<EngineEventMap>) {
    this.root.className = "ar0-living-hud";
    this.prompt.className = "ar0-npc-prompt";
    this.greeting.className = "ar0-npc-greeting";
    this.prompt.hidden = true;
    this.greeting.hidden = true;
    this.root.append(this.prompt, this.greeting);
    host.append(this.root);
    this.unsubscribers = [
      bus.on("living:npc-prompt", (e) => {
        this.prompt.hidden = !e.id;
        this.prompt.textContent = e.name ? `[F] Talk to ${e.name}` : "";
      }),
      bus.on("living:npc-interaction", (e) => {
        this.greeting.textContent = `${e.name}: “${e.message}”`;
        this.greeting.hidden = false;
        this.remaining = 6;
      }),
    ];
  }
  public update(dt: number, visible: boolean): void {
    this.root.hidden = !visible;
    if (this.remaining > 0) {
      this.remaining -= dt;
      if (this.remaining <= 0) this.greeting.hidden = true;
    }
  }
  public dispose(): void {
    this.unsubscribers.forEach((u) => u());
    this.root.remove();
  }
}
