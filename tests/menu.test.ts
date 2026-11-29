import { describe, it, expect, vi } from "vitest";
import {
  SettingsStore,
  defaultSettings,
  validateSettings,
} from "../src/ui/menu/SettingsStore";
import { MemoryWorldSave, packSave } from "../src/persistence/WorldSaveStore";
import { DEFAULT_KEY_BINDINGS } from "../src/core/input/InputActions";
import { bindingConflict, rebind } from "../src/ui/menu/Keybindings";
import {
  MenuController,
  MENU_TRANSITIONS,
  type MenuState,
} from "../src/ui/menu/MenuController";
import { EventBus } from "../src/core/EventBus";
import type { EngineEventMap } from "../src/core/EngineEvents";
import { formatSaveCard, SaveRepository } from "../src/ui/menu/SaveRepository";
import { freshRpgState } from "../src/gameplay/rpg/RpgPersistence";
import { FixedStepLoop } from "../src/core/FixedStepLoop";
describe("Waterline settings", () => {
  it("has fresh independent defaults and refuses invalid/unknown versions", () => {
    const a = defaultSettings(),
      b = defaultSettings();
    expect(a).toEqual(b);
    expect(a.bindings).not.toBe(b.bindings);
    expect(validateSettings(null)).toEqual(b);
    expect(validateSettings({ version: 99, muted: true })).toEqual(b);
    expect(
      validateSettings({
        version: 2,
        master: NaN,
        fov: Infinity,
        preset: "potato",
        invertY: "yes",
      }),
    ).toEqual(b);
  });
  it("migrates v1 preferences, clamps finite values, validates bindings", () => {
    const s = validateSettings({
      version: 1,
      preset: "low",
      muted: true,
      resolutionScale: 0.7,
      fov: 200,
      uiScale: 0.2,
      bindings: { jump: ["KeyO"], dodge: ["Escape"] },
    });
    expect(s.version).toBe(2);
    expect(s.preset).toBe("low");
    expect(s.muted).toBe(true);
    expect(s.resolutionScale).toBe(0.7);
    expect(s.fov).toBe(85);
    expect(s.uiScale).toBe(0.8);
    expect(s.bindings.jump).toEqual(["KeyO"]);
    expect(s.bindings.dodge).toEqual(DEFAULT_KEY_BINDINGS.dodge);
  });
  it("round-trips checksummed storage, subscriptions and debounced writes", async () => {
    vi.useFakeTimers();
    const backend = new MemoryWorldSave(),
      store = new SettingsStore(backend),
      fn = vi.fn();
    await store.load();
    const off = store.subscribe(fn);
    store.set({
      muted: true,
      preset: "medium",
      resolutionScale: 0.65,
      uiScale: 1.2,
    });
    expect(fn).toHaveBeenCalledTimes(1);
    expect(backend.data).toBeUndefined();
    await vi.advanceTimersByTimeAsync(251);
    await store.flush();
    off();
    const restored = new SettingsStore(backend);
    await restored.load();
    expect(restored.value).toEqual(store.value);
    store.set({ master: 0.2 });
    expect(fn).toHaveBeenCalledTimes(1);
    await store.dispose();
    await restored.dispose();
    vi.useRealTimers();
  });
  it("uses legacy v1 if no data and keeps storage denial nonfatal", async () => {
    const denied = {
      read: async () => {
        throw new Error("denied");
      },
      write: async () => {
        throw new Error("quota");
      },
      close: () => {},
    };
    const store = new SettingsStore(denied);
    await store.load({
      version: 1,
      preset: "low",
      muted: true,
      resolutionScale: 0.8,
    });
    expect(store.value.muted).toBe(true);
    await store.flush();
    expect(store.status).toContain("session-only");
    await store.dispose();
  });
  it("loads stored v1 envelopes", async () => {
    const backend = new MemoryWorldSave();
    backend.data = packSave({
      version: 1,
      preset: "ultra",
      muted: true,
      resolutionScale: 0.75,
    });
    const s = new SettingsStore(backend);
    await s.load();
    expect(s.value.version).toBe(2);
    expect(s.value.preset).toBe("ultra");
    await s.dispose();
  });
});
describe("keybinding resolver", () => {
  it("finds conflicts and requires explicit swap", () => {
    expect(bindingConflict(DEFAULT_KEY_BINDINGS, "jump", "KeyF")).toBe(
      "interact",
    );
    expect(() => rebind(DEFAULT_KEY_BINDINGS, "jump", "KeyF")).toThrow(
      "Already bound",
    );
    const next = rebind(DEFAULT_KEY_BINDINGS, "jump", "KeyF", true);
    expect(next.jump).toEqual(["KeyF"]);
    expect(next.interact).toEqual(["Space"]);
    expect(DEFAULT_KEY_BINDINGS.jump).toEqual(["Space"]);
  });
  it("rebinds an unused key without mutating defaults", () => {
    expect(rebind(DEFAULT_KEY_BINDINGS, "jump", "KeyO").jump).toEqual(["KeyO"]);
    expect(
      bindingConflict(DEFAULT_KEY_BINDINGS, "jump", "Space"),
    ).toBeUndefined();
  });
});
describe("menu state machine", () => {
  for (const from of Object.keys(MENU_TRANSITIONS) as MenuState[])
    for (const to of Object.keys(MENU_TRANSITIONS) as MenuState[])
      it(`${from} → ${to} ${MENU_TRANSITIONS[from].includes(to) ? "legal" : "rejected"}`, () => {
        const bus = new EventBus<EngineEventMap>(),
          m = new MenuController(bus, true);
        m.state = from;
        if (MENU_TRANSITIONS[from].includes(to)) {
          expect(m.transition(to)).toBe(true);
          expect(m.state).toBe(to);
        } else {
          expect(() => m.transition(to)).toThrow("Illegal menu transition");
          expect(m.state).toBe(from);
        }
      });
  it("returns to the correct origin and emits typed events without growing listeners over 100 cycles", () => {
    const bus = new EventBus<EngineEventMap>(),
      opened = vi.fn(),
      closed = vi.fn(),
      off = bus.on("menu:opened", opened),
      off2 = bus.on("menu:closed", closed);
    const m = new MenuController(bus, true);
    m.transition("Title");
    m.transition("Loading");
    m.transition("Playing");
    const before = bus.listenerCount();
    for (let i = 0; i < 100; i++) {
      m.transition("Paused");
      m.transition("Settings");
      m.back();
      expect(m.state).toBe("Paused");
      m.transition("Playing");
    }
    expect(bus.listenerCount()).toBe(before);
    expect(closed).toHaveBeenCalledTimes(101);
    off();
    off2();
    expect(bus.listenerCount()).toBe(0);
  });
  it("logs illegal production transitions without changing state", () => {
    const log = vi.spyOn(console, "warn").mockImplementation(() => {}),
      m = new MenuController(new EventBus<EngineEventMap>(), false);
    expect(m.transition("Playing")).toBe(false);
    expect(m.state).toBe("Boot");
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });
});
describe("save-card formatter", () => {
  it("derives real region and level without trusting stored stats", () => {
    const s = freshRpgState();
    s.position = { x: 440, z: 28 };
    s.xp = 620;
    const card = formatSaveCard(s, null, 3660);
    expect(card).toContain("Tidemark Frontier");
    expect(card).toContain("Lv. 4");
    expect(card).toContain("1h 1m");
    expect(card).toContain("Clock not recorded");
    expect(formatSaveCard(s, null, null)).toContain("Playtime not recorded");
  });
  it("rejects invalid imports before writing or stopping the app", () => {
    const repo = new SaveRepository();
    expect(() => repo.validateImport('{"rpg":{}}')).toThrow("Invalid");
    expect(() => repo.validateImport("x")).toThrow();
    expect(() =>
      repo.validateImport(JSON.stringify({ rpg: freshRpgState() })),
    ).not.toThrow();
    repo.dispose();
  });
});
describe("simulation-only pause", () => {
  it("keeps drawing while ticks, gameplay callbacks and input remain frozen", () => {
    const pre = vi.fn(),
      fixed = vi.fn(),
      post = vi.fn(),
      render = vi.fn(),
      idle = vi.fn(),
      loop = new FixedStepLoop(
        { fixedTimestepHz: 60, maxSubSteps: 4, maxFrameDeltaSec: 0.1 },
        {
          onPreUpdate: pre,
          onFixedUpdate: fixed,
          onPostUpdate: post,
          onRender: render,
          onIdleUpdate: idle,
        },
      );
    loop.advanceByMs(17);
    const ticks = loop.getMetricsSnapshot().fixedTicksTotal;
    loop.simulationPaused = true;
    for (let i = 0; i < 100; i++) loop.advanceByMs(17);
    expect(loop.getMetricsSnapshot().fixedTicksTotal).toBe(ticks);
    expect(render).toHaveBeenCalledTimes(101);
    expect(idle).toHaveBeenCalledTimes(100);
    expect(pre).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledTimes(1);
    loop.simulationPaused = false;
    loop.advanceByMs(17);
    expect(loop.getMetricsSnapshot().fixedTicksTotal).toBe(ticks + 1);
  });
});
describe("title persistence gate", () => {
  it("does not manufacture a current checkpoint before Playing", async () => {
    const { RpgPersistence } = await import(
      "../src/gameplay/rpg/RpgPersistence"
    );
    const backend = new MemoryWorldSave(),
      p = new RpgPersistence(backend, freshRpgState, () => {});
    p.setSavingEnabled(false);
    p.schedule();
    await p.flush();
    expect(backend.data).toBeUndefined();
    p.setSavingEnabled(true);
    await p.flush();
    expect(backend.data).toBeDefined();
    await p.dispose();
  });
  it("normalizes duplicate imported bindings rather than installing conflicts", () => {
    const s = validateSettings({
      version: 2,
      bindings: { ...DEFAULT_KEY_BINDINGS, jump: ["KeyF"] },
    });
    expect(s.bindings).toEqual(DEFAULT_KEY_BINDINGS);
  });
});
