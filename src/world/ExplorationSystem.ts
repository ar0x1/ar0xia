import type { ISystem, SystemTickContext } from "../core/ecs/System";
import type { World } from "../core/ecs/World";
import type { EngineEventMap } from "../core/EngineEvents";
import type { EventBus } from "../core/EventBus";
import type { InputManager } from "../core/input/InputManager";
import type { TerrainHeightfield } from "../rendering/environment/TerrainHeightfield";
import {
  type BiomeZoneId,
  EXPLORATION_LANDMARKS,
  type ExplorationLandmarkDefinition,
  worldToChunkCoord,
} from "./RegionConfig";

export interface ExplorationStatusSnapshot {
  readonly activeZoneId: BiomeZoneId;
  readonly activeZoneTitle: string;
  readonly currentChunkKey: string;
  readonly attunedCount: number;
  readonly totalLandmarks: number;
  readonly nearbyLandmarkId: string | null;
}

/**
 * M4 Region Exploration, Zone Discovery & Environmental Interaction System (§9).
 *
 * Uses the existing M3 InputManager (`interactJustPressed` = `[F]` key) and EventBus
 * to support:
 * - Seamless geographic zone transitions across all 7 areas of Aurelia Resonance Basin
 * - M6-ready 64m × 64m spatial chunk coordinate tracking (`cx:cz`)
 * - 7 Interactive Resonance Landmarks / Lore Steles without premature quest/inventory bloat
 */
export class ExplorationSystem implements ISystem {
  public readonly id = "m4-world-exploration";
  public readonly phase = "postUpdate" as const;
  public readonly priority = 42;

  private static readonly INTERACT_RADIUS_M = 4.0;

  private activeZoneId: BiomeZoneId = "sunbreeze-grasslands";
  private activeZoneTitle = "Sunbreeze Grasslands";
  private currentChunkKey = "0:0";
  private nearbyLandmark: ExplorationLandmarkDefinition | null = null;
  private nearbyAlreadyAttuned = false;
  private initializedZone = false;

  private readonly attunedIds = new Set<string>();
  private readonly probePos = { x: 0, y: 0, z: 0 };

  public constructor(
    private readonly heightfield: TerrainHeightfield,
    private readonly input: InputManager,
    private readonly eventBus: EventBus<EngineEventMap>,
    private readonly getPlayerPosition: (out: {
      x: number;
      y: number;
      z: number;
    }) => boolean,
    private readonly onLandmarkAttunedVisual?: (landmarkId: string) => void,
    private readonly hasPriorityInteraction?: () => boolean,
  ) {}

  public restoreAttuned(ids: readonly string[]): void {
    for (const id of ids)
      if (EXPLORATION_LANDMARKS.some((l) => l.id === id)) {
        this.attunedIds.add(id);
        this.onLandmarkAttunedVisual?.(id);
      }
  }

  public getSnapshot(): ExplorationStatusSnapshot {
    return {
      activeZoneId: this.activeZoneId,
      activeZoneTitle: this.activeZoneTitle,
      currentChunkKey: this.currentChunkKey,
      attunedCount: this.attunedIds.size,
      totalLandmarks: EXPLORATION_LANDMARKS.length,
      nearbyLandmarkId: this.nearbyLandmark?.id ?? null,
    };
  }

  public execute(_world: World, _context: SystemTickContext): void {
    if (!this.getPlayerPosition(this.probePos)) return;

    const px = this.probePos.x;
    const pz = this.probePos.z;

    // 1. Track M6-compatible 64m × 64m spatial chunk coordinate
    const chunk = worldToChunkCoord(px, pz);
    this.currentChunkKey = chunk.key;

    // 2. Detect entry into any of the 7 named geographic sub-regions
    const zone = this.heightfield.resolveBiomeZone(px, pz);
    if (!this.initializedZone || zone.id !== this.activeZoneId) {
      this.initializedZone = true;
      this.activeZoneId = zone.id;
      this.activeZoneTitle = zone.title;
      this.eventBus.emit("world:zone-entered", {
        zoneId: zone.id,
        title: zone.title,
        subtitle: zone.subtitle,
        chunkKey: chunk.key,
      });
    }

    if (this.hasPriorityInteraction?.()) {
      if (this.nearbyLandmark) {
        this.nearbyLandmark = null;
        this.eventBus.emit("world:interaction-prompt", {
          landmarkId: null,
          promptText: null,
          alreadyAttuned: false,
        });
      }
      return;
    }

    // 3. Evaluate proximity to the 7 interactive Resonance Landmarks
    let closest: ExplorationLandmarkDefinition | null = null;
    let bestDistSq =
      ExplorationSystem.INTERACT_RADIUS_M * ExplorationSystem.INTERACT_RADIUS_M;

    for (let i = 0; i < EXPLORATION_LANDMARKS.length; i += 1) {
      const lm = EXPLORATION_LANDMARKS[i]!;
      const dx = px - lm.x;
      const dz = pz - lm.z;
      const dSq = dx * dx + dz * dz;
      if (dSq <= bestDistSq) {
        bestDistSq = dSq;
        closest = lm;
      }
    }

    const isAttuned = closest ? this.attunedIds.has(closest.id) : false;
    if (
      closest !== this.nearbyLandmark ||
      isAttuned !== this.nearbyAlreadyAttuned
    ) {
      this.nearbyLandmark = closest;
      this.nearbyAlreadyAttuned = isAttuned;
      this.eventBus.emit("world:interaction-prompt", {
        landmarkId: closest ? closest.id : null,
        promptText: closest
          ? `[F] ${isAttuned ? "Inspect" : closest.promptVerb} — ${closest.title}`
          : null,
        alreadyAttuned: isAttuned,
      });
    }

    // 4. Trigger environmental interaction on [F] (`interactJustPressed`)
    if (closest && this.input.state.interactJustPressed) {
      if (!this.attunedIds.has(closest.id)) {
        this.attunedIds.add(closest.id);
        this.nearbyAlreadyAttuned = true;
        this.onLandmarkAttunedVisual?.(closest.id);
        this.eventBus.emit("world:interaction-prompt", {
          landmarkId: closest.id,
          promptText: `[F] Inspect — ${closest.title}`,
          alreadyAttuned: true,
        });
      }

      this.eventBus.emit("world:landmark-attuned", {
        landmarkId: closest.id,
        title: closest.title,
        loreText: closest.loreText,
        attunedCount: this.attunedIds.size,
        totalCount: EXPLORATION_LANDMARKS.length,
      });
    }
  }
}
