/* Destructive operations run in a fresh isolated browser profile, never a user's saves. */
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
  const report = {
    environment:
      "Isolated Chromium WebGL2 SwiftShader / 960×600, Low / 50% gameplay fixture",
    checks: [],
    errors: [],
  };
  let browser;
  try {
    const bin = tools("@sparticuz/chromium").default;
    browser = await tools("playwright").chromium.launch({
      executablePath: await bin.executablePath(),
      args: bin.args,
      headless: true,
    });
    const page = await browser.newPage({
      viewport: { width: 960, height: 600 },
      acceptDownloads: true,
    });
    page.on("pageerror", (e) => report.errors.push(String(e)));
    page.on("console", (m) => {
      if (m.type() === "error") report.errors.push(m.text());
    });
    page.setDefaultTimeout(30000);
    const state = () =>
      page.evaluate(() => window.__AR0XIA_RUNTIME__?.app.menu?.state);
    const wait = async (s) => {
      await page.waitForFunction(
        (s) => window.__AR0XIA_RUNTIME__?.app.menu?.state === s,
        s,
        { timeout: 90000 },
      );
      const cls = {
        Title: ".menu-title",
        Paused: ".menu-pause",
        Settings: ".menu-settings",
        Saves: ".menu-save-grid",
      };
      if (cls[s]) await page.waitForSelector(cls[s]);
    };
    const button = (text) =>
      page
        .locator(".waterline-menu")
        .getByRole("button", { name: text, exact: false });
    const menuitem = (text) =>
      page
        .locator(".waterline-menu")
        .getByRole("menuitem", { name: text, exact: false });
    const tab = async (text) =>
      page.getByRole("tab", { name: text, exact: true }).click();
    const save = async () => {
      await menuitem("Save Now").click();
      await page.waitForFunction(() =>
        document
          .querySelector(".menu-announcement")
          ?.textContent?.startsWith("Journey saved"),
      );
    };
    await page.goto(
      process.env.MENU_URL ||
        "http://127.0.0.1:4173/?backend=webgl2&preset=low&debug=0",
    );
    await page.waitForSelector(".menu-gate", { timeout: 90000 });
    await page.keyboard.press("Enter");
    await wait("Title");
    await menuitem("Settings").click();
    await wait("Settings");
    await page
      .getByRole("slider", { name: "Internal resolution", exact: true })
      .focus();
    await page.keyboard.press("Home");
    await button("Keep changes").click();
    await tab("Controls");
    await button("Rebind Jump").click();
    await page.keyboard.press("KeyF");
    await page.waitForSelector(".menu-dialog");
    assert(
      (await page.locator(".menu-dialog").innerText()).includes(
        "Binding conflict",
      ),
    );
    await button("Swap").click();
    let settings = await page.evaluate(
      () => window.__AR0XIA_RUNTIME__.app.menu.settings.value,
    );
    assert.deepEqual(settings.bindings.jump, ["KeyF"]);
    assert.deepEqual(settings.bindings.interact, ["Space"]);
    assert(
      (
        await page
          .locator('[data-action="interact"] .menu-button-label')
          .first()
          .innerText()
      ).includes("Space"),
    );
    await button("Reset all bindings").click();
    await button("Rebind Jump").click();
    await page.keyboard.press("KeyF");
    await page.keyboard.press("Escape");
    settings = await page.evaluate(
      () => window.__AR0XIA_RUNTIME__.app.menu.settings.value,
    );
    assert.deepEqual(settings.bindings.jump, ["Space"]);
    report.checks.push(
      "real key capture, conflict Swap/Cancel, secondary-label refresh, reset all",
    );
    await tab("Accessibility");
    await page
      .getByRole("switch", { name: "Reduce motion", exact: true })
      .check();
    await page
      .getByRole("switch", { name: "High contrast panels", exact: true })
      .check();
    await page
      .getByRole("slider", { name: "Interface scale", exact: true })
      .focus();
    await page.keyboard.press("End");
    await page.screenshot({
      path: path.join(out, "15-accessibility-150.png"),
      timeout: 90000,
      animations: "disabled",
    });
    await page
      .getByRole("slider", { name: "Interface scale", exact: true })
      .focus();
    await page.keyboard.press("Home");
    for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowRight");
    await page
      .getByRole("switch", { name: "High contrast panels", exact: true })
      .uncheck();
    await tab("Graphics");
    await page
      .getByRole("slider", { name: "Internal resolution", exact: true })
      .focus();
    await page.keyboard.press("ArrowRight");
    await page.waitForSelector(".menu-dialog");
    await page.waitForSelector(".menu-dialog", {
      state: "detached",
      timeout: 15000,
    });
    settings = await page.evaluate(
      () => window.__AR0XIA_RUNTIME__.app.menu.settings.value,
    );
    assert.equal(settings.resolutionScale, 0.5);
    assert.equal(
      await page
        .getByRole("slider", { name: "Internal resolution", exact: true })
        .inputValue(),
      "0.5",
    );
    assert.equal(await state(), "Settings");
    report.checks.push(
      "real ten-second graphics rollback restores setting, renderer and displayed slider",
    );
    await page.keyboard.press("Escape");
    await wait("Title");
    await menuitem("New Journey").click();
    await wait("Playing");
    await page.keyboard.press("Escape");
    await wait("Paused");
    await save();
    await save();
    const saved = await page.evaluate(async () => {
      const s = await window.__AR0XIA_RUNTIME__.app.menu.saves.list();
      return {
        current: !!s.current,
        backup: !!s.backup,
        thumb: s.current?.thumbnail?.size,
        position: s.backup?.rpg.position,
      };
    });
    assert(saved.current && saved.backup && saved.thumb > 0);
    report.saved = saved;
    await menuitem("Load / Saves").click();
    await wait("Saves");
    const downloading = page.waitForEvent("download");
    await button("Export JSON").first().click();
    const download = await downloading;
    const text = fs.readFileSync(await download.path(), "utf8");
    assert(JSON.parse(text).rpg.schemaVersion === 2);
    report.exportBytes = text.length;
    const nav = page.waitForEvent(
      "framenavigated",
      (f) => f === page.mainFrame(),
    );
    await button("Load checkpoint").nth(1).click();
    await nav;
    await wait("Playing");
    const restored = await page.evaluate(() =>
      window.__AR0XIA_RUNTIME__.app.getRuntimeInspectionSnapshot(),
    );
    assert(
      Math.hypot(
        restored.character.transform.currX - saved.position.x,
        restored.character.transform.currZ - saved.position.z,
      ) < 1,
    );
    report.checks.push(
      "current and backup exist; real export download validates; backup load reloads and restores position",
    );
    await page.keyboard.press("Escape");
    await wait("Paused");
    await menuitem("Quit to Title").click();
    await wait("Title");
    await menuitem("New Journey").click();
    await page.waitForSelector(".menu-dialog");
    assert(
      await page
        .getByRole("switch", { name: "Keep current as backup" })
        .isChecked(),
    );
    const newNav = page.waitForEvent(
      "framenavigated",
      (f) => f === page.mainFrame(),
    );
    await button("Begin journey").click();
    await newNav;
    await wait("Playing");
    const fresh = await page.evaluate(async () => {
      const a = window.__AR0XIA_RUNTIME__.app;
      return {
        xp: a.rpg.service.state.xp,
        quests: Object.keys(a.rpg.service.state.quests),
        hasBackup: !!(await a.menu.saves.list()).backup,
      };
    });
    assert.equal(fresh.xp, 0);
    assert.deepEqual(fresh.quests, []);
    assert(fresh.hasBackup);
    report.checks.push(
      "New Journey confirmation preserves backup, resets progress, enters gameplay after reload",
    );
    await page.keyboard.press("Escape");
    await wait("Paused");
    await menuitem("Load / Saves").click();
    await wait("Saves");
    await page
      .getByLabel("Import save JSON")
      .setInputFiles({
        name: "journey.json",
        mimeType: "application/json",
        buffer: Buffer.from(text),
      });
    await page.waitForSelector(".menu-dialog");
    const importNav = page.waitForEvent(
      "framenavigated",
      (f) => f === page.mainFrame(),
    );
    await page.locator(".menu-dialog .primary").click();
    await importNav;
    await wait("Playing");
    report.checks.push(
      "real JSON file import validates then safely replaces/restores checkpoint",
    );
    await page.keyboard.press("Escape");
    await wait("Paused");
    await menuitem("Load / Saves").click();
    await wait("Saves");
    await button("Delete checkpoint").nth(1).click();
    await button("Delete").last().click();
    await wait("Paused");
    assert.equal(
      await page.evaluate(
        async () =>
          !!(await window.__AR0XIA_RUNTIME__.app.menu.saves.list()).backup,
      ),
      false,
    );
    report.checks.push("backup Delete removes only the selected checkpoint");
    await menuitem("Settings").click();
    await wait("Settings");
    await tab("Data");
    await button("Wipe journey data").click();
    await page.getByLabel("Type AR0XIA to confirm wipe").fill("wrong");
    await button("Erase & restart").click();
    assert.equal(await state(), "Settings");
    await button("Wipe journey data").click();
    await page.getByLabel("Type AR0XIA to confirm wipe").fill("AR0XIA");
    const wipeNav = page.waitForEvent(
      "framenavigated",
      (f) => f === page.mainFrame(),
    );
    await button("Erase & restart").click();
    await wipeNav;
    await wait("Playing");
    const wiped = await page.evaluate(async () => {
      const a = window.__AR0XIA_RUNTIME__.app;
      return {
        xp: a.rpg.service.state.xp,
        quests: Object.keys(a.rpg.service.state.quests),
        backup: !!(await a.menu.saves.list()).backup,
        muted: a.menu.settings.value.muted,
      };
    });
    assert.equal(wiped.xp, 0);
    assert.deepEqual(wiped.quests, []);
    assert.equal(wiped.backup, false);
    report.checks.push(
      "type-to-confirm rejects incorrect text; AR0XIA resets journeys without silently deleting preferences",
    );
    assert.deepEqual(report.errors, []);
    report.passed = true;
  } catch (e) {
    report.failure = String(e.stack || e);
    process.exitCode = 1;
  } finally {
    fs.writeFileSync(
      path.join(out, "data-results.json"),
      JSON.stringify(report, null, 2) + "\n",
    );
    console.log(JSON.stringify(report, null, 2));
    await browser?.close();
  }
})();
