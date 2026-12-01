/* Isolated browser QA: live 3D backdrop and redesigned archive/system pages. */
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
const out =
  process.env.MENU_VERIFICATION_DIR || "docs/menu-live-verification/pages";
fs.mkdirSync(out, { recursive: true });
(async () => {
  let b;
  const r = {
    environment:
      "Chromium WebGL2 / SwiftShader; not hardware/device certification",
    passed: false,
    errors: [],
    checks: [],
    layouts: [],
  };
  try {
    const bin = tools("@sparticuz/chromium").default;
    b = await tools("playwright").chromium.launch({
      executablePath: await bin.executablePath(),
      args: bin.args,
      headless: true,
    });
    const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
    p.on("pageerror", (e) => r.errors.push(String(e)));
    p.on("console", (m) => {
      if (m.type() === "error") r.errors.push(m.text());
    });
    p.on("response", (res) => {
      if (res.status() >= 400) r.errors.push(`${res.status()} ${res.url()}`);
    });
    await p.goto("http://127.0.0.1:4173/?backend=webgl2&preset=low&debug=0", {
      timeout: 120000,
    });
    await p.waitForSelector(".menu-title", { timeout: 90000 });
    await p.evaluate(() => document.fonts.ready);
    const shot = async (name) => {
      await p.evaluate(() =>
        Promise.all(
          [...document.querySelectorAll(".waterline-menu img")].map((i) =>
            i.decode().catch(() => {}),
          ),
        ),
      );
      await p.screenshot({
        path: path.join(out, name + ".png"),
        timeout: 120000,
        animations: "disabled",
      });
    };
    const open = async (name, selector) => {
      await p.getByRole("menuitem", { name, exact: true }).click();
      await p.waitForSelector(selector);
    };
    const back = async () => {
      await p.getByRole("button", { name: "Back", exact: true }).click();
      await p.waitForSelector(".menu-title");
    };
    const frames = async () => {
      const n = await p.evaluate(
        () => window.__AR0XIA_RUNTIME__.getSnapshot().loop.framesTotal,
      );
      await p.waitForFunction(
        (n) =>
          window.__AR0XIA_RUNTIME__.getSnapshot().loop.framesTotal >= n + 6,
        n,
        { timeout: 60000 },
      );
    };
    const snapshot = () =>
      p.evaluate(() => {
        const a = window.__AR0XIA_RUNTIME__.app,
          s = window.__AR0XIA_RUNTIME__.getSnapshot();
        return {
          camera: a.rendererService.camera.position.toArray(),
          ticks: s.loop.fixedTicksTotal,
          hour: s.livingWorld.hour,
        };
      });
    assert.equal(
      await p
        .locator(
          ".menu-keyart,.menu-vista-fade,.menu-brand-overline,.menu-title-invitation,.menu-title-sound",
        )
        .count(),
      0,
    );
    assert.equal(
      await p
        .getByText("AN ORIGINAL OPEN-WORLD ADVENTURE", { exact: true })
        .count(),
      0,
    );
    assert.equal(
      await p
        .getByText("For every road still waiting.", { exact: true })
        .count(),
      0,
    );
    const a = await snapshot();
    await frames();
    const z = await snapshot();
    assert(z.camera.some((v, i) => Math.abs(v - a.camera[i]) > 1e-5));
    assert.equal(z.ticks, a.ticks);
    assert(z.hour > a.hour);
    r.live = { before: a, after: z };
    r.checks.push(
      "Removed requested title text and image/fade elements; actual camera and clock advance on Low while gameplay ticks remain frozen",
    );
    await shot("01-live-title");
    await open("Settings", ".menu-settings");
    for (const tab of [
      "Graphics",
      "Audio",
      "Controls",
      "Gameplay",
      "Accessibility",
      "Data",
    ]) {
      await p.getByRole("tab", { name: tab, exact: true }).click();
      for (const text of [
        "0 = browser refresh rate.",
        "LIVE RENDERER",
        "Procedural synthesis only.",
        "Camera shake:",
        "OS reduced-motion preference",
      ]) {
        assert.equal(await p.getByText(text, { exact: false }).count(), 0);
      }
      assert.equal(
        await p.locator(".menu-settings-heading h2").textContent(),
        tab,
      );
    }
    await p.getByRole("tab", { name: "Graphics", exact: true }).click();
    const fov = p.getByRole("slider", { name: "Field of view", exact: true }),
      before = Number(await fov.inputValue());
    await fov.focus();
    await p.keyboard.press("ArrowRight");
    assert.equal(
      await p.evaluate(
        () => window.__AR0XIA_RUNTIME__.app.menu.settings.value.fov,
      ),
      before + 1,
    );
    await shot("02-settings-graphics");
    await p.getByRole("tab", { name: "Audio", exact: true }).click();
    await p
      .getByRole("switch", { name: "Mute all audio", exact: true })
      .check();
    assert(
      await p.evaluate(
        () => window.__AR0XIA_RUNTIME__.app.menu.settings.value.muted,
      ),
    );
    await p.getByRole("tab", { name: "Accessibility", exact: true }).click();
    await p.getByRole("switch", { name: "Reduce motion", exact: true }).check();
    await frames();
    const still = await snapshot();
    await frames();
    assert.deepEqual((await snapshot()).camera, still.camera);
    await p
      .getByRole("switch", { name: "Reduce motion", exact: true })
      .uncheck();
    r.checks.push(
      "Requested Settings annotations and title Sound button absent; all six categories render; real FOV keyboard edit and mute toggle update settings; reduced motion stops camera",
    );
    for (const width of [390, 320]) {
      await p.setViewportSize({ width, height: 844 });
      const layout = await p.evaluate(() => {
        const e = document.querySelector(".menu-page");
        return {
          width: innerWidth,
          scroll: e.scrollWidth,
          client: e.clientWidth,
        };
      });
      assert(layout.scroll <= layout.client + 1);
      r.layouts.push(layout);
      if (width === 390) await shot("03-settings-mobile");
    }
    await p.setViewportSize({ width: 1440, height: 900 });
    await back();
    await open("Codex / Gallery", ".menu-codex-grid");
    await shot("04-codex");
    await p.getByRole("button", { name: "Bestiary", exact: true }).click();
    assert((await p.locator(".menu-codex-card").count()) > 0);
    assert(
      (
        await p.locator(".menu-record-top .menu-kicker").allTextContents()
      ).every((x) => x === "Bestiary"),
    );
    await p
      .getByRole("searchbox", { name: "Search codex records" })
      .fill("no-record-matches-this");
    await p.getByText("No matching records", { exact: true }).waitFor();
    await p.getByRole("searchbox", { name: "Search codex records" }).fill("");
    await p.getByRole("button", { name: "Gallery", exact: true }).click();
    await p.getByText("No gallery artwork yet", { exact: true }).waitFor();
    await shot("05-gallery");
    await p.setViewportSize({ width: 390, height: 844 });
    await shot("06-gallery-mobile");
    await p.setViewportSize({ width: 1440, height: 900 });
    await back();
    r.checks.push(
      "Codex collection filters, actual search/no-results and honest prototype Gallery state work",
    );
    await open("Load / Saves", ".menu-save-grid");
    assert.equal(await p.locator(".menu-slot").count(), 2);
    assert.equal(
      await p
        .getByRole("button", { name: "Load checkpoint", exact: true })
        .count(),
      0,
    );
    await shot("07-empty-saves");
    await p.setViewportSize({ width: 390, height: 844 });
    await shot("08-saves-mobile");
    await p.setViewportSize({ width: 1440, height: 900 });
    await back();
    r.checks.push(
      "Empty current/backup slots and native JSON importer render without fake Load buttons, including portrait layout",
    );
    await open("Credits", ".menu-credits");
    assert.equal(
      await p.getByText("Hold to skip", { exact: false }).count(),
      0,
    );
    assert.equal(await p.locator(".menu-credits-roll").count(), 0);
    const top = await p
      .locator(".menu-credits-content")
      .evaluate((e) => e.scrollTop);
    await frames();
    assert.equal(
      await p.locator(".menu-credits-content").evaluate((e) => e.scrollTop),
      top,
    );
    assert.equal(
      await p
        .locator(".menu-credits-content")
        .evaluate(
          (e) =>
            e
              .getAnimations({ subtree: true })
              .filter((a) => a.effect?.getTiming().iterations === Infinity)
              .length,
        ),
      0,
    );
    await shot("09-static-credits");
    await p.locator(".menu-credits-content").hover();
    await p.mouse.wheel(0, 500);
    await p.waitForFunction(
      () => document.querySelector(".menu-credits-content").scrollTop > 0,
    );
    await p.getByRole("button", { name: "Back", exact: true }).focus();
    await p.keyboard.press("Enter");
    await p.waitForSelector(".menu-title");
    await open("Credits", ".menu-credits");
    await p.getByRole("button", { name: "Back", exact: true }).focus();
    await p.evaluate(() =>
      Object.defineProperty(navigator, "getGamepads", {
        configurable: true,
        value: () => [
          {
            axes: [0, 0],
            buttons: Array.from({ length: 17 }, (_, i) => ({
              pressed: i === 0,
              value: i === 0 ? 1 : 0,
              touched: i === 0,
            })),
          },
        ],
      }),
    );
    await p.waitForSelector(".menu-title");
    await p.evaluate(() =>
      Object.defineProperty(navigator, "getGamepads", {
        configurable: true,
        value: () => [],
      }),
    );
    r.checks.push(
      "Credits stays still without input, scrolls manually, and Back works immediately with keyboard and simulated gamepad A (not physical-controller certification)",
    );
    assert.deepEqual(r.errors, []);
    r.passed = true;
  } catch (e) {
    r.failure = String(e);
    process.exitCode = 1;
  } finally {
    fs.writeFileSync(
      path.join(out, "results.json"),
      JSON.stringify(r, null, 2) + "\n",
    );
    console.log(JSON.stringify(r, null, 2));
    await b?.close();
  }
})();
