import { inPlayableWorld } from "../../world/WorldRegions";
import type { EngineEventMap } from "../../core/EngineEvents";
import type { EventBus } from "../../core/EventBus";
import type { ISystem, SystemTickContext } from "../../core/ecs/System";
import type { World } from "../../core/ecs/World";
import {
  IndexedWorldSave,
  type SaveBackend,
} from "../../persistence/WorldSaveStore";
import { RpgService } from "./RpgService";
import { freshRpgState, RpgPersistence } from "./RpgPersistence";
import { ITEMS } from "./RpgContent";
import type { Stats } from "./RpgTypes";
export interface RpgWorldPorts {
  position(): { x: number; z: number };
  teleport(x: number, z: number): void;
  applyStats(stats: Stats, weaponId: string | undefined): void;
  heal(amount: number): boolean;
  enemyKey(entityId: number): string | null;
  activeEvents(): readonly string[];
}
/** Narrow adapter between existing engine events/ports and independent RPG services. */
export class RpgRuntime implements ISystem {
  public readonly id = "rpg-world-adapter";
  public readonly phase = "postUpdate" as const;
  public readonly priority = 95;
  public service: RpgService;
  public readonly persistence: RpgPersistence;
  private unsubscribers: (() => void)[] = [];
  private elapsed = 0;
  private checkpointElapsed = 0;
  private statKey = "";
  private disposed = false;
  private readonly pageHide = () => {
    this.checkpoint();
    void this.persistence.flush();
  };
  public constructor(
    private bus: EventBus<EngineEventMap>,
    public readonly ports: RpgWorldPorts,
    backend: SaveBackend = new IndexedWorldSave("ar0xia-rpg"),
  ) {
    this.service = new RpgService(freshRpgState(), bus);
    this.persistence = new RpgPersistence(
      backend,
      () => this.service.state,
      () => bus.emit("rpg:feedback", { kind: "menu", text: "" }),
    );
  }
  public async load(): Promise<void> {
    this.service = new RpgService(await this.persistence.load(), this.bus);
    this.unsubscribers = [
      this.bus.on("living:npc-interaction", (e) => this.service.talk(e.id)),
      this.bus.on("world:landmark-attuned", (e) =>
        this.service.landmark(e.landmarkId),
      ),
      this.bus.on("world:zone-entered", (e) =>
        this.service.quests.signal("reach", e.zoneId),
      ),
      this.bus.on("combat:entity-defeated", (e) => {
        if (e.faction === "enemy") {
          const key = this.ports.enemyKey(e.entityId);
          if (key) this.service.defeated(key);
        }
      }),
      this.bus.on("rpg:changed", () => {
        this.syncStats();
        this.persistence.schedule();
      }),
    ];
    this.syncStats();
    if (this.service.state.position)
      this.ports.teleport(
        this.service.state.position.x,
        this.service.state.position.z,
      );
    if (typeof window !== "undefined")
      window.addEventListener("pagehide", this.pageHide);
  }
  private syncStats(): void {
    const stats = this.service.stats,
      weapon = this.service.state.equipment.weapon;
    const key = JSON.stringify([stats, weapon]);
    if (key === this.statKey) return;
    this.statKey = key;
    this.ports.applyStats(stats, weapon);
  }
  public consume(id: string): boolean {
    const item = ITEMS[id];
    if (!item?.heal || !this.service.inventory.quantity(id)) return false;
    if (!this.ports.heal(item.heal)) {
      this.service.feedback(
        "item",
        "No healing needed, or unable to use while defeated.",
      );
      return false;
    }
    this.service.inventory.remove(id, 1);
    this.service.feedback("item", `Restored up to ${item.heal} HP`);
    return true;
  }
  public checkpoint(): void {
    const p = this.ports.position(),
      old = this.service.state.position;
    if (
      inPlayableWorld(p.x, p.z) &&
      (!old || Math.hypot(p.x - old.x, p.z - old.z) > 1)
    ) {
      this.service.state.position = {
        x: p.x,
        z: p.z,
      };
      this.persistence.schedule();
    }
  }
  public execute(_world: World, context: SystemTickContext): void {
    if (this.disposed) return;
    this.elapsed += context.dtSec;
    this.checkpointElapsed += context.dtSec;
    if (this.elapsed >= 0.2) {
      this.elapsed = 0;
      const p = this.ports.position();
      if (Math.hypot(p.x - 42, p.z + 16) < 18)
        this.service.quests.signal("reach", "proving-ring");
      if (Math.hypot(p.x - 74, p.z - 109) < 12)
        for (const id of this.ports.activeEvents())
          this.service.quests.signal("event", id);
    }
    if (this.checkpointElapsed >= 15) {
      this.checkpointElapsed = 0;
      this.checkpoint();
    }
  }
  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.unsubscribers.forEach((fn) => fn());
    this.unsubscribers = [];
    if (typeof window !== "undefined")
      window.removeEventListener("pagehide", this.pageHide);
    this.checkpoint();
    void this.persistence.dispose();
  }
}
