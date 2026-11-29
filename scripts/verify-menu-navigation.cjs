/* Regression for stale dynamic-screen chunks and the simplified title menu.
 * Run after npm run build with the production preview on port 4173.
 */
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { createRequire } = require("node:module");
const tools = createRequire(path.join(process.env.AR0XIA_BROWSER_TOOLS || "/tmp/ar0xia-browser", "package.json"));
const { chromium } = tools("playwright");
const out = process.env.MENU_VERIFICATION_DIR || "docs/menu-verification/navigation-fix";
fs.mkdirSync(out, { recursive: true });
(async () => {
  let browser;
  const results = { checks: [], screenChunkRequests: [], errors: [], passed: false };
  try {
    const bin = tools("@sparticuz/chromium").default;
    browser = await chromium.launch({ executablePath: await bin.executablePath(), args: bin.args, headless: true });
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.on("pageerror", e => results.errors.push(String(e)));
    page.on("console", m => { if (m.type() === "error") results.errors.push(m.text()); });
    // Simulate the screenshot's missing screen chunk. The corrected build must
    // open these screens without ever making such a request.
    await page.route(/\/(SettingsScreen|CodexScreen|CreditsScreen)-[^/]+\.js(?:\?.*)?$/, route => {
      results.screenChunkRequests.push(route.request().url());
      return route.abort("failed");
    });
    const url = process.env.MENU_URL || "http://127.0.0.1:4173/?backend=webgl2&preset=low&debug=0";
    const boot = async () => {
      await page.goto(url, { timeout: 90000 });
      await page.waitForSelector(".menu-title", { timeout: 90000 });
      assert.equal(await page.locator(".menu-gate, .menu-gate-title, .menu-gate-note").count(), 0);
      assert.equal(await page.evaluate(() => window.__AR0XIA_RUNTIME__?.app.menu?.state), "Title");
      results.checks.push("Loading reaches Title without any keypress or click; no ready gate exists");
    };
    const title = () => page.waitForSelector(".menu-title", { timeout: 30000 });
    const open = async (name, selector) => {
      await page.getByRole("menuitem", { name }).click();
      await page.waitForSelector(selector, { timeout: 30000 });
      assert.equal(await page.getByText("Unable to open screen", { exact: false }).count(), 0);
    };
    await boot();
    for (const selector of [".menu-topline", ".menu-build", ".menu-input-hints", ".menu-title-aside", ".menu-title-lower", ".menu-coordinate", ".menu-title .menu-save-card"]) {
      assert.equal(await page.locator(selector).count(), 0, `${selector} should be removed`);
    }
    results.checks.push("Requested status/build/key-hint, checkpoint and story/location title overlays removed");
    await page.screenshot({ path: path.join(out, "title-clean.png"), animations: "disabled", timeout: 90000 });
    for (let i = 0; i < 2; i++) {
      await open("Settings", ".menu-settings");
      for (const tab of ["Graphics", "Audio", "Controls", "Gameplay", "Accessibility", "Data"]) {
        await page.getByRole("tab", { name: tab, exact: true }).click();
        await page.waitForFunction(label => document.querySelector('[role="tab"][aria-selected="true"]')?.textContent === label, tab);
      }
      await page.getByRole("tab", { name: "Graphics", exact: true }).click();
      if (!i) await page.screenshot({ path: path.join(out, "settings-working.png"), animations: "disabled", timeout: 90000 });
      await page.keyboard.press("Escape");
      await title();
      await open("Codex / Gallery", ".menu-codex-grid");
      if (!i) await page.screenshot({ path: path.join(out, "codex-working.png"), animations: "disabled", timeout: 90000 });
      await page.keyboard.press("Escape");
      await title();
      await open("Credits", ".menu-credits");
      if (!i) await page.screenshot({ path: path.join(out, "credits-working.png"), animations: "disabled", timeout: 90000 });
      await page.keyboard.press("Escape");
      await title();
      if (!i) { await boot(); results.checks.push("Fresh reload returns to a functioning title menu"); }
    }
    results.checks.push("Settings: all six tabs; Codex/Gallery and Credits open and return twice, including after reload");
    await open("Load / Saves", ".menu-save-grid");
    await page.keyboard.press("Escape");
    await title();
    await page.getByRole("menuitem", { name: "New Journey" }).click();
    await page.waitForFunction(() => window.__AR0XIA_RUNTIME__?.app.menu?.state === "Playing", {}, { timeout: 90000 });
    await page.keyboard.press("Escape");
    await page.waitForSelector(".menu-pause");
    await page.getByRole("menuitem", { name: "Settings" }).click();
    await page.waitForSelector(".menu-settings");
    await page.keyboard.press("Escape");
    await page.waitForSelector(".menu-pause");
    results.checks.push("Load / Saves, New Journey, Pause and Pause → Settings → Pause remain functional");
    assert.deepEqual(results.screenChunkRequests, []);
    assert.deepEqual(results.errors, []);
    results.checks.push("No separate screen chunks requested, even with failed-screen-download interception enabled");
    results.passed = true;
  } catch (e) {
    results.failure = String(e);
    process.exitCode = 1;
  } finally {
    fs.writeFileSync(path.join(out, "results.json"), JSON.stringify(results, null, 2) + "\n");
    console.log(JSON.stringify(results, null, 2));
    await browser?.close();
  }
})();
