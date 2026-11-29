import type { GraphicsPresetId } from "../config/EngineConfig";
export interface ClientSettings {
  version: 1;
  preset: GraphicsPresetId;
  muted: boolean;
  resolutionScale: number | null;
}
export interface SettingsStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}
export const CLIENT_SETTINGS_KEY = "ar0xia-client-settings";
export function validateClientSettings(raw: unknown): ClientSettings | null {
  if (!raw || typeof raw !== "object") return null;
  const v = raw as ClientSettings;
  if (
    v.version !== 1 ||
    !["low", "medium", "high", "ultra"].includes(v.preset) ||
    typeof v.muted !== "boolean" ||
    (v.resolutionScale !== null &&
      (typeof v.resolutionScale !== "number" ||
        !Number.isFinite(v.resolutionScale) ||
        v.resolutionScale < 0.5 ||
        v.resolutionScale > 1))
  )
    return null;
  return {
    version: 1,
    preset: v.preset,
    muted: v.muted,
    resolutionScale: v.resolutionScale,
  };
}
/** Tiny client preferences only, never gameplay saves. Denied/quota storage remains nonfatal. */
export class ClientSettingsStore {
  public status = "Settings ready";
  public constructor(private storage?: SettingsStorage) {}
  public load(): ClientSettings | null {
    try {
      const json = this.storage?.getItem(CLIENT_SETTINGS_KEY);
      const valid = json ? validateClientSettings(JSON.parse(json)) : null;
      if (valid) this.status = "Saved settings restored";
      return valid;
    } catch {
      this.status = "Settings storage unavailable";
      return null;
    }
  }
  public save(settings: ClientSettings): boolean {
    const valid = validateClientSettings(settings);
    if (!valid) return false;
    try {
      if (!this.storage) {
        this.status = "Settings are session-only";
        return false;
      }
      this.storage.setItem(CLIENT_SETTINGS_KEY, JSON.stringify(valid));
      this.status = "Settings saved";
      return true;
    } catch {
      this.status = "Settings are session-only • storage unavailable";
      return false;
    }
  }
}
export function browserSettingsStore(): ClientSettingsStore {
  try {
    return new ClientSettingsStore(
      typeof localStorage !== "undefined" ? localStorage : undefined,
    );
  } catch {
    return new ClientSettingsStore();
  }
}
