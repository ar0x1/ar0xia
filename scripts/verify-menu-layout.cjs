const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  { createRequire } = require("node:module");
const tools = createRequire(
  path.join(
    process.env.AR0XIA_BROWSER_TOOLS || "/tmp/ar0xia-browser",
    "package.json",
  ),
);
const out = process.env.MENU_VERIFICATION_DIR || "docs/menu-verification";
(async () => {
  let browser;
  const r = {
    environment:
      "Software Chromium; CSS layout checks are not hardware/mobile certification",
    errors: [],
    layouts: [],
  };
  try {
    const bin = tools("@sparticuz/chromium").default;
    browser = await tools("playwright").chromium.launch({
      executablePath: await bin.executablePath(),
      args: bin.args,
      headless: true,
    });
    const page = await browser.newPage({
      viewport: { width: 1280, height: 720 },
    });
    page.on("pageerror", (e) => r.errors.push(String(e)));
    page.on("console", (m) => {
      if (m.type() === "error") r.errors.push(m.text());
    });
    await page.goto(
      process.env.MENU_URL ||
        "http://127.0.0.1:4173/?backend=webgl2&preset=low&debug=0",
    );
    await page.waitForSelector(".menu-gate", { timeout: 90000 });
    await page.screenshot({
      path: path.join(out, "00-ready-gate.png"),
      animations: "disabled",
      timeout: 90000,
    });
    await page.keyboard.press("Enter");
    await page.waitForSelector(".menu-title");
    await page.screenshot({
      path: path.join(out, "16-title-final-720.png"),
      animations: "disabled",
      timeout: 90000,
    });
    for (const [width, height] of [
      [1280, 720],
      [2560, 1080],
      [3840, 2160],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height });
      const layout = await page.evaluate(() => ({
        width: innerWidth,
        height: innerHeight,
        scrollWidth: document.documentElement.scrollWidth,
        menuRoots: document.querySelectorAll(".waterline-menu").length,
        menuWidth: document
          .querySelector(".waterline-menu")
          .getBoundingClientRect().width,
      }));
      assert(layout.scrollWidth <= width);
      assert.equal(layout.menuRoots, 1);
      r.layouts.push(layout);
    }
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const reduced = await page.evaluate(() => ({
      motes: getComputedStyle(document.querySelector(".menu-motes")).display,
      emblem: getComputedStyle(document.querySelector(".menu-resonance"))
        .animationName,
    }));
    assert.equal(reduced.motes, "none");
    assert.equal(reduced.emblem, "none");
    r.reducedMotion = reduced;
    // Deterministic Gamepad API fixture, NOT a physical-controller certification.
    await page.evaluate(() =>
      Object.defineProperty(navigator, "getGamepads", {
        configurable: true,
        value: () => [
          {
            axes: [0, 0.8],
            buttons: Array.from({ length: 17 }, () => ({
              pressed: false,
              value: 0,
              touched: false,
            })),
          },
        ],
      }),
    );
    await page.waitForFunction(
      () =>
        document
          .querySelector(".menu-input-hints")
          .textContent.includes("D-pad"),
      {},
      { timeout: 30000 },
    );
    r.simulatedGamepadGlyphs = true;
    // Palette-only AA checks use worst-case white behind the actual translucent scrims.
    const rgb = (h) =>
        [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255),
      blend = (fg, bg, a) => fg.map((v, i) => v * a + bg[i] * (1 - a)),
      lum = (v) =>
        v
          .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
          .reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0),
      contrast = (a, b) =>
        (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
    r.paletteContrast = {
      panelMuted: contrast(
        rgb("c0cdc9"),
        blend(rgb("0d1c25"), [1, 1, 1], 0.94),
      ),
      asideLore: contrast(
        rgb("f0edda"),
        blend(rgb("0d1c25"), [1, 1, 1], 199 / 255),
      ),
      smallGoldLabel: contrast(
        rgb("e8ce99"),
        blend(rgb("08151f"), [1, 1, 1], 219 / 255),
      ),
    };
    for (const n of Object.values(r.paletteContrast)) assert(n >= 4.5);
    assert.deepEqual(r.errors, []);
    r.passed = true;
  } catch (e) {
    r.failure = String(e.stack || e);
    process.exitCode = 1;
  } finally {
    fs.writeFileSync(
      path.join(out, "layout-results.json"),
      JSON.stringify(r, null, 2) + "\n",
    );
    console.log(JSON.stringify(r, null, 2));
    await browser?.close();
  }
})();
