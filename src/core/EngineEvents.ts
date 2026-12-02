import type { FeedbackKind, InterfacePage } from "../gameplay/rpg/RpgTypes";
import type {
  ActiveRenderBackend,
  CameraModeId,
  GraphicsPresetConfig,
  LightingMoodConfig,
  RenderBackendPreference,
} from "../config/EngineConfig";
import type { InputContext } from "./input/InputActions";

export type EngineLifecycleState =
  | "uninitialized"
  | "booting"
  | "running"
  | "paused"
  | "error"
  | "disposed";

export type RuntimeErrorSeverity = "warning" | "error" | "fatal";

export interface RuntimeErrorRecord {
  readonly id: number;
  readonly severity: RuntimeErrorSeverity;
  readonly source: string;
  readonly message: string;
  readonly timestampMs: number;
}

export interface ViewportMetrics {
  readonly cssWidth: number;
  readonly cssHeight: number;
  readonly pixelRatio: number;
  readonly resolutionScale: number;
  readonly renderWidth: number;
  readonly renderHeight: number;
  readonly fovDeg: number;
}

export interface AssetLoadProgress {
  readonly assetId: string;
  readonly url: string;
  readonly loadedBytes: number;
  readonly totalBytes: number;
  readonly fraction: number;
}

export interface EngineEventMap {
  "menu:opened": {
    readonly state: import("../ui/menu/MenuController").MenuState;
  };
  "menu:closed": {
    readonly previous: import("../ui/menu/MenuController").MenuState;
  };
  "menu:action": {
    readonly previous: import("../ui/menu/MenuController").MenuState;
    readonly current: import("../ui/menu/MenuController").MenuState;
  };
  "settings:changed": {
    readonly settings: import("../ui/menu/SettingsStore").MenuSettings;
  };
  "rpg:changed": Record<string, never>;
  "rpg:dialogue-changed": Record<string, never>;
  "rpg:level-up": { readonly level: number };
  "rpg:feedback": { readonly kind: FeedbackKind; readonly text: string };
  "rpg:interface-action": { readonly page: InterfacePage };

  "engine:lifecycle": {
    readonly previous: EngineLifecycleState;
    readonly current: EngineLifecycleState;
  };
  "engine:error": RuntimeErrorRecord;
  "renderer:ready": {
    readonly activeBackend: ActiveRenderBackend;
    readonly requestedBackend: RenderBackendPreference;
    readonly usedFallback: boolean;
    readonly viewport: ViewportMetrics;
  };
  "renderer:resize": ViewportMetrics;
  "renderer:device-lost": {
    readonly api: string;
    readonly message: string;
  };
  "config:preset-changed": {
    readonly preset: GraphicsPresetConfig;
  };
  "config:lighting-changed": {
    readonly mood: LightingMoodConfig;
  };
  "config:fov-changed": {
    readonly fovDeg: number;
  };
  "config:grid-toggled": {
    readonly visible: boolean;
  };
  "camera:viewpoint-changed": {
    readonly index: number;
    readonly label: string;
  };
  "camera:mode-changed": {
    readonly mode: CameraModeId;
  };
  "character:state-changed": {
    readonly previous: string;
    readonly current: string;
    readonly planarSpeed: number;
  };
  "character:landed": {
    readonly impactSpeed: number;
  };
  "debug:toggled": {
    readonly visible: boolean;
  };
  "input:context-changed": {
    readonly context: InputContext;
  };
  "input:pointer-lock-changed": {
    readonly locked: boolean;
  };
  "assets:changed": {
    readonly residentCount: number;
    readonly inFlightCount: number;
    readonly accountedBytes: number;
  };
  "assets:progress": AssetLoadProgress;
  "living:atmosphere": {
    readonly hour: number;
    readonly day: number;
    readonly weather: string;
  };
  "living:npc-prompt": {
    readonly id: string | null;
    readonly name: string | null;
  };
  "living:npc-interaction": {
    readonly id: string;
    readonly name: string;
    readonly state: "greeting";
    readonly message: string;
  };
  "world:region-transition": {
    readonly fromRegionId: string | null;
    readonly toRegionId: string;
  };
  "world:zone-entered": {
    readonly zoneId: string;
    readonly title: string;
    readonly subtitle: string;
    readonly chunkKey: string;
  };
  "world:interaction-prompt": {
    readonly landmarkId: string | null;
    readonly promptText: string | null;
    readonly alreadyAttuned: boolean;
  };
  "world:landmark-attuned": {
    readonly landmarkId: string;
    readonly title: string;
    readonly loreText: string;
    readonly attunedCount: number;
    readonly totalCount: number;
  };
  "combat:attack-started": {
    readonly attackerEntityId: number;
    readonly faction: "player" | "enemy";
    readonly moveId: string;
    readonly attackKind:
      | "light-1"
      | "light-2"
      | "light-3"
      | "heavy"
      | "enemy-melee"
      | "skill";
    readonly originX: number;
    readonly originY: number;
    readonly originZ: number;
    readonly yawRad: number;
  };
  "combat:damage-dealt": {
    readonly attackerEntityId: number;
    readonly targetEntityId: number;
    readonly targetFaction: "player" | "enemy";
    readonly moveId: string;
    readonly isHeavy: boolean;
    readonly amount: number;
    readonly remainingHealth: number;
    readonly maxHealth: number;
    readonly hitX: number;
    readonly hitY: number;
    readonly hitZ: number;
    readonly dirX: number;
    readonly dirZ: number;
    readonly causedStagger: boolean;
    readonly causedDefeat: boolean;
  };
  "combat:attack-evaded": {
    readonly evaderEntityId: number;
    readonly attackerEntityId: number;
    readonly x: number;
    readonly y: number;
    readonly z: number;
  };
  "combat:dodge-triggered": {
    readonly entityId: number;
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly dirX: number;
    readonly dirZ: number;
  };
  "combat:entity-defeated": {
    readonly entityId: number;
    readonly faction: "player" | "enemy";
    readonly archetypeId: string;
    readonly x: number;
    readonly y: number;
    readonly z: number;
  };
  "combat:health-changed": {
    readonly entityId: number;
    readonly faction: "player" | "enemy";
    readonly currentHealth: number;
    readonly maxHealth: number;
  };
  "combat:target-changed": {
    readonly locked: boolean;
    readonly targetEntityId: number | null;
    readonly targetTitle: string | null;
  };
  "combat:combo-updated": {
    readonly hitCount: number;
    readonly stageLabel: string;
  };
}
