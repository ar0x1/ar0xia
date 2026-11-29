/* Real keyboard integration QA. No direct menu transitions or gameplay-state writes. */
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
const { chromium } = tools("playwright");
const out = process.env.MENU_VERIFICATION_DIR || "docs/menu-verification";
fs.mkdirSync(out, { recursive: true });
(async () => {
  let browser;
  const results = {
    environment:
      "Chromium WebGL2 / SwiftShader, 1280×800, not a hardware benchmark",
    errors: [],
    checks: [],
    screenshots: [],
  };
  try {
    const bin = tools("@sparticuz/chromium").default;
    browser = await chromium.launch({
      executablePath: await bin.executablePath(),
      args: [
        ...bin.args,
        "--enable-precise-memory-info",
        "--js-flags=--expose-gc",
      ],
      headless: true,
    });
    const page = await browser.newPage({
      viewport: { width: 1280, height: 800 },
    });
    page.on("pageerror", (e) => results.errors.push(String(e)));
    page.on("console", (m) => {
      if (m.type() === "error") results.errors.push(m.text());
    });
    const base =
      process.env.MENU_URL ||
      "http://127.0.0.1:4173/?backend=webgl2&preset=low&debug=0";
    const state = () =>
      page.evaluate(() => window.__AR0XIA_RUNTIME__?.app.menu?.state);
    const snapshot = () =>
      page.evaluate(() => window.__AR0XIA_RUNTIME__.getSnapshot());
    const wait = async (s) => {
      await page.waitForFunction(
        (s) => window.__AR0XIA_RUNTIME__?.app.menu?.state === s,
        s,
        { timeout: 90000 },
      );
      const selectors = {
        Title: ".menu-title",
        Paused: ".menu-pause",
        Settings: ".menu-settings",
        Saves: ".menu-save-grid",
        Codex: ".menu-codex-grid",
        Credits: ".menu-credits",
      };
      if (selectors[s])
        await page.waitForSelector(selectors[s], { timeout: 30000 });
    };
    const shot = async (name) => {
      await page.screenshot({
        path: path.join(out, `${name}.png`),
        timeout: 90000,
        animations: "disabled",
      });
      results.screenshots.push(name);
    };
    const tabTo = async (text, { exact = false, max = 90 } = {}) => {
      for (let i = 0; i < max; i++) {
        const match = await page.evaluate(
          ({ text, exact }) => {
            const e = document.activeElement;
            if (!e) return false;
            const label = e.getAttribute("aria-label") || e.textContent || "";
            return exact ? label.trim() === text : label.includes(text);
          },
          { text, exact },
        );
        if (match) return;
        await page.keyboard.press("Tab");
      }
      throw new Error(
        `Keyboard focus did not reach ${text}; active=${await page.evaluate(() => document.activeElement?.outerHTML)}`,
      );
    };
    const activate = async (text) => {
      await tabTo(text);
      await page.keyboard.press("Enter");
    };
    const boot = async (url) => {
      await page.goto(url);
      await page.waitForSelector(".menu-gate", { timeout: 90000 });
      await page.keyboard.press("Enter");
      await wait("Title");
      await page.waitForSelector(".menu-title");
    };
    await boot(base);
    const noSave = await page
      .getByRole("menuitem", { name: "Continue", exact: false })
      .isDisabled();
    assert.equal(
      noSave,
      true,
      "fresh browser must not create a checkpoint while on title",
    );
    results.checks.push("fresh title has no Continue checkpoint");
    await shot("01-title-fresh");
    const titleA = await snapshot();
    await page.waitForFunction(
      (n) => window.__AR0XIA_RUNTIME__.getSnapshot().loop.framesTotal > n,
      titleA.loop.framesTotal,
      { timeout: 30000 },
    );
    const titleB = await snapshot();
    assert.equal(titleA.loop.fixedTicksTotal, titleB.loop.fixedTicksTotal);
    assert(titleB.loop.framesTotal > titleA.loop.framesTotal);
    assert(titleB.livingWorld.hour > titleA.livingWorld.hour);
    results.checks.push(
      "Title: gameplay ticks frozen, renderer and world clock live",
    );
    await activate("Settings");
    await wait("Settings");
    await page.waitForSelector('[role="tab"]');
    await shot("02-settings-graphics");
    await tabTo("Quality preset");
    await page.keyboard.press("ArrowDown");
    await page.waitForSelector(".menu-dialog");
    await activate("Keep changes");
    await page.waitForSelector(".menu-dialog", { state: "detached" });
    await tabTo("Internal resolution");
    await page.keyboard.press("ArrowLeft");
    await page.waitForSelector(".menu-dialog");
    await activate("Keep changes");
    await page.waitForSelector(".menu-dialog", { state: "detached" });
    // Open graphics safety prompt again and cancel using Esc; that key must not exit Settings.
    await tabTo("Internal resolution");
    await page.keyboard.press("ArrowLeft");
    await page.waitForSelector(".menu-dialog");
    await page.keyboard.press("Escape");
    assert.equal(await state(), "Settings");
    await activate("Audio");
    await tabTo("Mute all audio");
    await page.keyboard.press("Space");
    await shot("03-settings-audio");
    results.settings = await page.evaluate(() => ({
      ...window.__AR0XIA_RUNTIME__.app.menu.settings.value,
    }));
    assert.equal(results.settings.preset, "medium");
    assert.equal(results.settings.muted, true);
    assert(Math.abs(results.settings.resolutionScale - 0.95) < 0.001);
    // Visit every tab with keyboard; game never receives jump or movement keys.
    await activate("Controls");
    await shot("04-settings-controls");
    await activate("Gameplay");
    await shot("05-settings-gameplay");
    await activate("Accessibility");
    await shot("06-settings-accessibility");
    await activate("Data");
    await shot("07-settings-data");
    const beforeKeys = await snapshot();
    await page.keyboard.press("Space");
    await page.keyboard.press("KeyW");
    const afterKeys = await snapshot();
    assert.equal(
      beforeKeys.loop.fixedTicksTotal,
      afterKeys.loop.fixedTicksTotal,
    );
    assert.deepEqual(
      beforeKeys.character.transform,
      afterKeys.character.transform,
    );
    await page.keyboard.press("Escape");
    await wait("Title");
    await activate("Codex / Gallery");
    await wait("Codex");
    await page.waitForSelector(".menu-codex-grid");
    await shot("08-codex");
    await page.keyboard.press("Escape");
    await wait("Title");
    await activate("Credits");
    await wait("Credits");
    await page.waitForSelector(".menu-credits");
    await shot("09-credits");
    await page.keyboard.press("Escape");
    await wait("Title");
    await activate("Load / Saves");
    await wait("Saves");
    await page.waitForSelector(".menu-save-grid");
    await shot("10-saves-empty");
    await page.keyboard.press("Escape");
    await wait("Title");
    await page.waitForTimeout(400);
    // Remove the explicit quality fixture from URL, so persisted preferences—not URL overrides—win.
    const reloadURL = new URL(base);
    reloadURL.searchParams.delete("preset");
    reloadURL.searchParams.delete("debug");
    await boot(reloadURL.href);
    const restored = await page.evaluate(
      () => window.__AR0XIA_RUNTIME__.app.menu.settings.value,
    );
    assert.equal(restored.preset, "medium");
    assert.equal(restored.muted, true);
    assert.equal(restored.resolutionScale, results.settings.resolutionScale);
    results.checks.push(
      "quality, resolution and mute persist through IndexedDB reload",
    );
    // Software-GPU gameplay fixture: lower rendering load through the actual keyboard UI.
    await activate("Settings");
    await wait("Settings");
    await tabTo("Quality preset");
    await page.keyboard.press("ArrowUp");
    await page.waitForSelector(".menu-dialog");
    await activate("Keep changes");
    await tabTo("Internal resolution");
    await page.keyboard.press("Home");
    await page.waitForSelector(".menu-dialog");
    await activate("Keep changes");
    await page.keyboard.press("Escape");
    await wait("Title");
    await activate("New Journey");
    await wait("Playing");
    await page.waitForTimeout(500);
    await page.keyboard.press("Escape");
    await wait("Paused");
    await shot("11-pause");
    const pausedA = await snapshot();
    await page.waitForFunction(
      (n) => window.__AR0XIA_RUNTIME__.getSnapshot().loop.framesTotal > n,
      pausedA.loop.framesTotal,
      { timeout: 30000 },
    );
    const pausedB = await snapshot();
    assert.equal(pausedA.loop.fixedTicksTotal, pausedB.loop.fixedTicksTotal);
    assert.equal(pausedA.livingWorld.hour, pausedB.livingWorld.hour);
    assert(pausedB.loop.framesTotal > pausedA.loop.framesTotal);
    results.checks.push(
      "Pause: simulation ticks and clock frozen, rendering continues",
    );
    await activate("Settings");
    await wait("Settings");
    const playerBefore = await snapshot();
    await page.keyboard.press("Space");
    await page.keyboard.press("Escape");
    await wait("Paused");
    const playerAfter = await snapshot();
    assert.deepEqual(
      playerBefore.character.transform,
      playerAfter.character.transform,
    );
    await activate("Inventory");
    await page.waitForSelector(".rpg-modal:not([hidden])");
    await page.keyboard.press("Escape");
    await wait("Paused");
    results.checks.push(
      "Settings Space does not jump; Escape closes one layer; legacy Inventory returns to pause",
    );
    await activate("Save Now");
    await page.waitForFunction(
      () =>
        document
          .querySelector(".menu-announcement")
          ?.textContent?.startsWith("Journey saved"),
      {},
      { timeout: 30000 },
    );
    await activate("Load / Saves");
    await wait("Saves");
    await page.waitForSelector(".menu-save-grid");
    await shot("12-saves-checkpoint");
    results.saved = await page.evaluate(async () => {
      const s = await window.__AR0XIA_RUNTIME__.app.menu.saves.list();
      return {
        current: !!s.current,
        backup: !!s.backup,
        thumbnailBytes: s.current?.thumbnail?.size || 0,
        world: !!s.current?.living,
      };
    });
    assert(results.saved.current);
    assert(results.saved.thumbnailBytes > 0);
    assert(results.saved.world);
    await page.keyboard.press("Escape");
    await wait("Paused");
    await page.keyboard.press("Escape");
    await wait("Playing");
    // 100 real keyboard open/close cycles: no test-only transition shortcut.
    const baseline = await page.evaluate(() => ({
      listeners: window.__AR0XIA_RUNTIME__.app.eventBus.listenerCount(),
      nodes: document.querySelectorAll("*").length,
      menuRoots: document.querySelectorAll(".waterline-menu").length,
    }));
    for (let i = 0; i < 100; i++) {
      await page.keyboard.press("Escape");
      await wait("Paused");
      await page.keyboard.press("Escape");
      await wait("Playing");
    }
    await page.keyboard.press("Escape");
    await wait("Paused");
    const end = await page.evaluate(() => ({
      listeners: window.__AR0XIA_RUNTIME__.app.eventBus.listenerCount(),
      nodes: document.querySelectorAll("*").length,
      menuRoots: document.querySelectorAll(".waterline-menu").length,
      menu: window.__AR0XIA_RUNTIME__.app.menu.diagnostics(),
    }));
    assert.equal(end.listeners, baseline.listeners);
    assert.equal(end.menuRoots, 1);
    results.cycles = { count: 100, baseline, end };
    results.checks.push(
      "100 keyboard pause/resume cycles keep EventBus listener count and menu root count stable",
    );
    await activate("Quit to Title");
    await wait("Title");
    await page.waitForSelector(".menu-title");
    await shot("13-title-checkpoint");
    // Screenshot responsive prep, not mobile certification.
    await page.setViewportSize({ width: 390, height: 844 });
    await shot("14-portrait-preparation");
    await page.setViewportSize({ width: 1280, height: 800 });
    const slots = await page.evaluate(async () => {
      const repo = window.__AR0XIA_RUNTIME__.app.menu.saves;
      const text = await repo.exportJSON("current");
      repo.validateImport(text);
      let rejected = false;
      try {
        repo.validateImport('{"rpg":{}}');
      } catch {
        rejected = true;
      }
      return { exportBytes: text.length, rejected };
    });
    assert(slots.rejected);
    results.export = slots;
    results.shutdown = await page.evaluate(() => {
      const a = window.__AR0XIA_RUNTIME__.app;
      a.shutdown();
      return {
        listeners: a.eventBus.listenerCount(),
        menus: document.querySelectorAll(".waterline-menu").length,
        entities: a.world.entityCount,
      };
    });
    assert.equal(results.shutdown.listeners, 0);
    assert.equal(results.shutdown.menus, 0);
    assert.deepEqual(results.errors, []);
    results.passed = true;
  } catch (e) {
    results.failure = String(e.stack || e);
    process.exitCode = 1;
  } finally {
    fs.writeFileSync(
      path.join(out, "browser-results.json"),
      JSON.stringify(results, null, 2) + "\n",
    );
    console.log(JSON.stringify(results, null, 2));
    await browser?.close();
  }
})();
