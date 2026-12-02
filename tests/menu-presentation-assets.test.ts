import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";

const root = "public/assets/ui";
describe("Self-hosted title presentation assets", () => {
  it("records immutable upstream revisions and retains font/icon redistribution licenses", () => {
    const sources = JSON.parse(
      readFileSync(join(root, "SOURCES.json"), "utf8"),
    );
    expect(sources.fonts.commit).toMatch(/^[a-f0-9]{40}$/);
    expect(sources.icons.commit).toMatch(/^[a-f0-9]{40}$/);
    for (const family of ["cinzel", "manrope"]) {
      expect(
        readFileSync(join(root, `fonts/${family}-OFL.txt`), "utf8"),
      ).toContain("SIL OPEN FONT LICENSE");
      expect(
        readFileSync(join(root, `fonts/${family}.ttf`)).readUInt32BE(0),
      ).toBe(0x00010000);
    }
    const license = readFileSync(join(root, "icons/LICENSE"), "utf8");
    expect(license).toContain("ISC License");
    expect(license).toContain("The MIT License");
    expect(sources.kenney.license).toContain("CC0");
    expect(readFileSync(join(root, "kenney/LICENSE.txt"), "utf8")).toContain(
      "License (CC0)",
    );
    expect(sources.background.source).toContain("Live in-engine 3D world");
  });
  it("ships no title background image and keeps the entire local UI asset pack under 512 KiB", () => {
    expect(existsSync(join(root, "waterline-title-art.webp"))).toBe(false);
    const title = readFileSync("src/ui/menu/screens/TitleScreen.ts", "utf8");
    expect(title).not.toContain("AN ORIGINAL OPEN-WORLD ADVENTURE");
    expect(title).not.toContain("For every road still waiting");
    expect(readFileSync("src/ui/menu/index.ts", "utf8")).not.toContain(
      "menu-keyart",
    );
    const size = (dir: string): number =>
      readdirSync(dir).reduce((total, file) => {
        const p = join(dir, file),
          stat = statSync(p);
        return total + (stat.isDirectory() ? size(p) : stat.size);
      }, 0);
    expect(size(root)).toBeLessThan(512 * 1024);
  });
  it("omits removed Settings annotations and the title Sound control", () => {
    const settings = readFileSync(
      "src/ui/menu/screens/SettingsScreen.ts",
      "utf8",
    );
    for (const text of [
      "0 = browser refresh rate.",
      "LIVE RENDERER",
      "Procedural synthesis only.",
      "Camera shake:",
      "OS reduced-motion preference",
    ]) {
      expect(settings).not.toContain(text);
    }
    const title = readFileSync("src/ui/menu/screens/TitleScreen.ts", "utf8");
    expect(title).not.toContain("menu-title-sound");
    expect(title).not.toContain("Sound on");
    expect(settings).toContain('toggle("Mute all audio", "muted")');
  });
  it("does not ship orphaned sound-button icons", () => {
    for (const name of ["volume-2", "volume-x"]) {
      expect(existsSync(join(root, `icons/${name}.svg`))).toBe(false);
    }
  });
  it("loads presentation assets locally instead of relying on font CDNs or an animation service", () => {
    const css = readFileSync("src/ui/menu/cinematic.css", "utf8");
    for (const match of css.matchAll(/url\(["']?([^\s"')]+)/g)) {
      expect(match[1]).toMatch(/^\/assets\/ui\//);
    }
    expect(css).toContain("prefers-reduced-motion");
    expect(css).toContain("data-reduce-motion");
  });
});
