import type { MenuState } from "./MenuController";
import type { MenuSettings, SettingsStore } from "./SettingsStore";
import type {
  MenuCheckpoint,
  SaveRepository,
  SaveSlot,
} from "./SaveRepository";
import type { RpgRuntime } from "../../gameplay/rpg/RpgRuntime";
import type { InterfacePage } from "../../gameplay/rpg/RpgTypes";
export interface MenuPorts {
  pause(): void;
  resume(): void;
  applySettings(value: MenuSettings): void;
  gameplayPage(page: InterfacePage): void;
  summary(): { region: string; hour: number; weather: string; quest: string };
  backend(): string;
  canvas(): HTMLCanvasElement | null;
  save(): Promise<void>;
  load(value: MenuCheckpoint): Promise<void>;
  newJourney(keepBackup: boolean): Promise<void>;
  importJourney(text: string): Promise<void>;
  title(active: boolean): void;
}
export interface ScreenContext {
  host: HTMLElement;
  settings: SettingsStore;
  saves: SaveRepository;
  runtime: RpgRuntime;
  ports: MenuPorts;
  checkpoint: MenuCheckpoint | null;
  playSeconds: number;
  go(state: MenuState): void;
  back(): void;
  start(slot?: SaveSlot): Promise<void>;
  save(): Promise<boolean>;
  announce(text: string): void;
  risky(patch: Partial<MenuSettings>): void;
}
export interface Screen {
  root: HTMLElement;
  dispose(): void;
}
