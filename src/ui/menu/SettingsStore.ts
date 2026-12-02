import {
  DEFAULT_KEY_BINDINGS,
  type KeyBindingsConfig,
} from "../../core/input/InputActions";
import {
  IndexedWorldSave,
  packSave,
  unpackSave,
  type SaveBackend,
} from "../../persistence/WorldSaveStore";
import type { GraphicsPresetId } from "../../config/EngineConfig";
export interface MenuSettings {
  version: 2;
  preset: GraphicsPresetId;
  resolutionScale: number;
  forceWebGL2: boolean;
  fov: number;
  fpsCap: number;
  diagnostics: boolean;
  master: number;
  music: number;
  sfx: number;
  ambience: number;
  ui: number;
  muted: boolean;
  sensitivity: number;
  invertY: boolean;
  lockHold: boolean;
  walkHold: boolean;
  bindings: KeyBindingsConfig;
  damageNumbers: boolean;
  dayMinutes: number;
  hints: boolean;
  uiScale: number;
  reduceMotion: boolean;
  highContrast: boolean;
  safeAccent: boolean;
  subtitleSize: number;
  readableFont: boolean;
  holdConfirmMs: number;
}
export function defaultSettings(): MenuSettings {
  return {
    version: 2,
    preset: "high",
    resolutionScale: 1,
    forceWebGL2: false,
    fov: 55,
    fpsCap: 0,
    diagnostics: false,
    master: 0.8,
    music: 0.7,
    sfx: 0.8,
    ambience: 0.5,
    ui: 0.6,
    muted: false,
    sensitivity: 1,
    invertY: false,
    lockHold: false,
    walkHold: false,
    bindings: structuredClone(DEFAULT_KEY_BINDINGS),
    damageNumbers: true,
    dayMinutes: 24,
    hints: true,
    uiScale: 1,
    reduceMotion: false,
    highContrast: false,
    safeAccent: false,
    subtitleSize: 1,
    readableFont: false,
    holdConfirmMs: 650,
  };
}
const bounds = {
  resolutionScale: [0.5, 1.25],
  fov: [38, 85],
  fpsCap: [0, 144],
  master: [0, 1],
  music: [0, 1],
  sfx: [0, 1],
  ambience: [0, 1],
  ui: [0, 1],
  sensitivity: [0.2, 3],
  dayMinutes: [1, 120],
  uiScale: [0.8, 1.5],
  subtitleSize: [0.8, 1.5],
  holdConfirmMs: [300, 2000],
} as const;
export function validateSettings(raw: unknown): MenuSettings {
  const out = defaultSettings();
  if (!raw || typeof raw !== "object") return out;
  const v = raw as Record<string, unknown>;
  if (v.version !== 1 && v.version !== 2) return out;
  if (["low", "medium", "high", "ultra"].includes(String(v.preset)))
    out.preset = v.preset as GraphicsPresetId;
  for (const key of Object.keys(bounds) as (keyof typeof bounds)[]) {
    const n = v[key],
      range = bounds[key];
    if (typeof n === "number" && Number.isFinite(n))
      out[key] = Math.max(range[0], Math.min(range[1], n));
  }
  for (const key of Object.keys(out) as (keyof MenuSettings)[]) {
    if (typeof out[key] === "boolean" && typeof v[key] === "boolean")
      Object.assign(out, { [key]: v[key] });
  }
  if (v.bindings && typeof v.bindings === "object") {
    const b = v.bindings as Record<string, unknown>;
    for (const key of Object.keys(
      DEFAULT_KEY_BINDINGS,
    ) as (keyof KeyBindingsConfig)[]) {
      const codes = b[key];
      if (
        Array.isArray(codes) &&
        codes.length > 0 &&
        codes.length <= 8 &&
        codes.every(
          (x: unknown) =>
            typeof x === "string" &&
            /^(Key[A-Z]|Digit[0-9]|Arrow(Up|Down|Left|Right)|Space|Tab|CapsLock|Shift(Left|Right)|Alt(Left|Right)|Control(Left|Right)|Mouse[0-2])$/.test(
              x,
            ),
        )
      )
        Object.assign(out.bindings, { [key]: [...new Set(codes)] });
    }
  }
  // Old settings used C for walk-toggle. Migrate only that legacy default,
  // retaining every unrelated custom binding and preference.
  if (v.bindings && typeof v.bindings === "object" && !("crouch" in v.bindings)) {
    if (out.bindings.walkToggle.length === 1 && out.bindings.walkToggle[0] === "KeyC")
      Object.assign(out.bindings, { walkToggle: [...DEFAULT_KEY_BINDINGS.walkToggle] });
  }
  const assigned = new Set<string>();
  for (const codes of Object.values(out.bindings))
    for (const code of codes) {
      if (assigned.has(code)) {
        out.bindings = structuredClone(DEFAULT_KEY_BINDINGS);
        return out;
      }
      assigned.add(code);
    }
  return out;
}
/** Separate database, same atomic/checksummed backend; no gameplay schema change. */
export class SettingsStore {
  public value = defaultSettings();
  public status = "Settings ready";
  private listeners = new Set<(s: MenuSettings) => void>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private writes: Promise<void> = Promise.resolve();
  public constructor(
    private backend: SaveBackend = new IndexedWorldSave("ar0xia-menu-settings"),
  ) {}
  public async load(legacy?: unknown): Promise<void> {
    try {
      const raw = (await this.backend.read()) as {
        current?: unknown;
        backup?: unknown;
      };
      const supported = (v: unknown): boolean =>
        !!v &&
        typeof v === "object" &&
        [1, 2].includes(Number((v as { version?: unknown }).version));
      const current = unpackSave(raw?.current),
        backup = unpackSave(raw?.backup);
      this.value = validateSettings(
        supported(current) ? current : supported(backup) ? backup : legacy,
      );
    } catch {
      this.value = validateSettings(legacy);
      this.status = "Settings are session-only • storage unavailable";
    }
  }
  public set(patch: Partial<MenuSettings>): void {
    this.value = validateSettings({ ...this.value, ...patch });
    for (const fn of this.listeners) fn(this.value);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, 250);
  }
  public subscribe(fn: (s: MenuSettings) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  public async flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const packed = packSave(this.value);
    this.writes = this.writes.then(async () => {
      try {
        await this.backend.write(packed);
        this.status = "Settings saved";
      } catch {
        this.status = "Settings are session-only • write failed";
      }
    });
    await this.writes;
  }
  public async dispose(): Promise<void> {
    await this.flush();
    this.listeners.clear();
    this.backend.close();
  }
}
