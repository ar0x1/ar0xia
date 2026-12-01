import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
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
    expect(sources.art.source).toContain("not a gameplay screenshot");
  });
  it("ships compressed title artwork and keeps the entire local UI asset pack under 512 KiB", () => {
    const art = readFileSync(join(root, "waterline-title-art.webp"));
    expect(art.toString("ascii", 0, 4)).toBe("RIFF");
    expect(art.toString("ascii", 8, 12)).toBe("WEBP");
    const size = (dir: string): number =>
      readdirSync(dir).reduce((total, file) => {
        const p = join(dir, file),
          stat = statSync(p);
        return total + (stat.isDirectory() ? size(p) : stat.size);
      }, 0);
    expect(size(root)).toBeLessThan(512 * 1024);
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
