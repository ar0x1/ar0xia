import { describe, expect, it } from "vitest";
import {
  getNextGraphicsPreset,
  GRAPHICS_PRESETS,
  resolveEngineConfig,
} from "../../src/config/EngineConfig";

describe("EngineConfig", () => {
  it("resolves PC-first defaults when query string is empty", () => {
    const cfg = resolveEngineConfig("", false);
    expect(cfg.initialPreset).toBe("high");
    expect(cfg.backendPreference).toBe("auto");
    expect(cfg.development.debugOverlayVisible).toBe(false);
    expect(cfg.development.showReferenceGrid).toBe(true);
    expect(cfg.runtime.fixedTimestepHz).toBe(60);
    expect(
      resolveEngineConfig("?debug=1", false).development.debugOverlayVisible,
    ).toBe(true);
  });

  it("defaults to medium preset on coarse-pointer (mobile/tablet) devices unless overridden", () => {
    const mobileDefault = resolveEngineConfig("", true);
    expect(mobileDefault.initialPreset).toBe("medium");

    const explicitLow = resolveEngineConfig("?preset=low", true);
    expect(explicitLow.initialPreset).toBe("low");
  });

  it("parses URL query overrides and falls back safely on unknown values", () => {
    const overridden = resolveEngineConfig(
      "?backend=webgl2&preset=ultra&debug=0&grid=false",
    );
    expect(overridden.backendPreference).toBe("webgl2");
    expect(overridden.initialPreset).toBe("ultra");
    expect(overridden.development.debugOverlayVisible).toBe(false);
    expect(overridden.development.showReferenceGrid).toBe(false);

    const malformed = resolveEngineConfig(
      "?backend=invalid&preset=extreme&debug=maybe",
    );
    expect(malformed.backendPreference).toBe("auto");
    expect(malformed.initialPreset).toBe("high");
    expect(malformed.development.debugOverlayVisible).toBe(false);
  });

  it("cycles through all four quality presets in deterministic order", () => {
    expect(getNextGraphicsPreset("low")).toBe("medium");
    expect(getNextGraphicsPreset("medium")).toBe("high");
    expect(getNextGraphicsPreset("high")).toBe("ultra");
    expect(getNextGraphicsPreset("ultra")).toBe("low");
    expect(GRAPHICS_PRESETS.low.shadowsEnabled).toBe(false);
    expect(GRAPHICS_PRESETS.high.shadowsEnabled).toBe(true);
  });
});
