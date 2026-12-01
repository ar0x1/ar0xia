/** Title presentation QA against the production build. Not hardware certification. */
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
  process.env.MENU_VERIFICATION_DIR || "docs/menu-cinematic-verification";
fs.mkdirSync(out, { recursive: true });
(async () => {
  let browser;
  const r = {
    environment: "Chromium WebGL2 / SwiftShader",
    passed: false,
    errors: [],
    checks: [],
    layouts: [],
  };
  try {
    const bin = tools("@sparticuz/chromium").default;
    browser = await tools("playwright").chromium.launch({
      executablePath: await bin.executablePath(),
      args: bin.args,
      headless: true,
    });
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    p.on("pageerror", (e) => r.errors.push(String(e)));
    p.on("console", (m) => {
      if (m.type() === "error") r.errors.push(m.text());
    });
    p.on("response", (res) => {
      if (res.status() >= 400) r.errors.push(`${res.status()} ${res.url()}`);
    });
    const boot = async () => {
      await p.goto(
        process.env.MENU_URL ||
          "http://127.0.0.1:4173/?backend=webgl2&preset=low&debug=0",
        { timeout: 120000 },
      );
      await p.waitForSelector(".menu-title", { timeout: 90000 });
      await p.evaluate(() => document.fonts.ready);
      await p.locator(".menu-keyart").evaluate((i) => i.decode());
    };
    await boot();
    assert.equal(
      await p.getByRole("heading", { name: "AR0XIA", exact: true }).count(),
      1,
    );
    assert.equal(await p.getByRole("menuitem").count(), 6);
    assert(
      await p
        .getByRole("menuitem", { name: "Continue", exact: true })
        .isDisabled(),
    );
    assert(
      await p
        .getByRole("menuitem", { name: "New Journey", exact: true })
        .evaluate((e) => e === document.activeElement),
    );
    assert.equal(
      await p
        .locator(
          ".menu-gate,.menu-topline,.menu-coordinate,.menu-title-aside,.menu-input-hints",
        )
        .count(),
      0,
    );
    const assets = await p.evaluate(() => ({
      fonts: ["Cinzel", "Manrope"].map((f) =>
        document.fonts.check(`16px ${f}`),
      ),
      images: [
        ...document.querySelectorAll(".menu-title img,.menu-keyart"),
      ].map((i) => ({
        src: i.getAttribute("src"),
        loaded: i.complete && i.naturalWidth > 0,
      })),
    }));
    assert(assets.fonts.every(Boolean));
    assert(assets.images.every((i) => i.loaded));
    r.assets = assets;
    r.checks.push(
      "Direct title, six named actions, New Journey first-focus, disabled Continue, fonts/art/icons loaded locally; no removed metadata restored",
    );
    // Roving keyboard navigation must skip Continue, including across the two-column layout.
    await p.keyboard.press("ArrowDown");
    assert(
      await p
        .getByRole("menuitem", { name: "Load / Saves", exact: true })
        .evaluate((e) => e === document.activeElement),
    );
    await p.keyboard.press("ArrowDown");
    await p.keyboard.press("Enter");
    await p.waitForSelector(".menu-settings");
    await p.keyboard.press("Escape");
    await p.waitForSelector(".menu-title");
    r.checks.push(
      "Keyboard arrows skip disabled Continue and Enter opens Settings; Escape restores Title",
    );
    const mutedBefore = await p.evaluate(
      () => window.__AR0XIA_RUNTIME__.app.menu.settings.value.muted,
    );
    await p
      .getByRole("button", {
        name: mutedBefore ? "Unmute audio" : "Mute audio",
        exact: true,
      })
      .click();
    assert.equal(
      await p.evaluate(
        () => window.__AR0XIA_RUNTIME__.app.menu.settings.value.muted,
      ),
      !mutedBefore,
    );
    await p.evaluate(() => window.__AR0XIA_RUNTIME__.app.menu.settings.flush());
    await boot();
    assert.equal(
      await p.evaluate(
        () => window.__AR0XIA_RUNTIME__.app.menu.settings.value.muted,
      ),
      !mutedBefore,
    );
    await p
      .getByRole("button", {
        name: !mutedBefore ? "Unmute audio" : "Mute audio",
        exact: true,
      })
      .click();
    r.checks.push(
      "Sound control updates the actual settings and survives reload",
    );
    for (const [width, height] of [
      [1440, 900],
      [960, 568],
      [390, 844],
      [320, 568],
      [844, 390],
      [2560, 1080],
    ]) {
      await p.setViewportSize({ width, height });
      const layout = await p.evaluate(() => {
        const s = document.querySelector(".menu-screen");
        return {
          width: innerWidth,
          height: innerHeight,
          scrollWidth: s.scrollWidth,
          clientWidth: s.clientWidth,
          rootCount: document.querySelectorAll(".waterline-menu").length,
          targets: [...document.querySelectorAll(".menu-title button")].map(
            (b) => ({
              name:
                b.getAttribute("aria-label") ||
                b.querySelector(".menu-button-label")?.firstChild?.textContent,
              height: b.getBoundingClientRect().height,
            }),
          ),
        };
      });
      assert.equal(layout.rootCount, 1);
      assert(layout.scrollWidth <= layout.clientWidth + 1);
      assert(layout.targets.every((b) => b.height >= 44));
      r.layouts.push(layout);
      await p.screenshot({
        path: path.join(out, `title-${width}x${height}.png`),
        timeout: 120000,
        animations: "disabled",
      });
      // In short landscape the content scrolls; every action remains reachable.
      for (const name of [
        "New Journey",
        "Load / Saves",
        "Settings",
        "Codex / Gallery",
        "Credits",
      ]) {
        const button = p.getByRole("menuitem", { name, exact: true });
        await button.scrollIntoViewIfNeeded();
        assert(await button.isVisible());
      }
    }
    await p.setViewportSize({ width: 390, height: 844 });
    await p.evaluate(() =>
      window.__AR0XIA_RUNTIME__.app.menu.settings.set({
        uiScale: 1.5,
        readableFont: true,
      }),
    );
    const scaled = await p.evaluate(() => {
      const e = document.querySelector(".menu-screen");
      return { scroll: e.scrollWidth, client: e.clientWidth };
    });
    assert(scaled.scroll <= scaled.client + 1);
    await p.screenshot({
      path: path.join(out, "title-large-readable-mobile.png"),
      timeout: 120000,
      animations: "disabled",
    });
    await p.evaluate(() =>
      window.__AR0XIA_RUNTIME__.app.menu.settings.set({
        uiScale: 1,
        readableFont: false,
        reduceMotion: true,
      }),
    );
    const motion = () =>
      p.evaluate(() =>
        Object.fromEntries(
          [".menu-keyart", ".menu-resonance", ".menu-motes"].map((s) => {
            const e = document.querySelector(s),
              c = getComputedStyle(e);
            return [s, { animation: c.animationName, display: c.display }];
          }),
        ),
      );
    r.settingReducedMotion = await motion();
    assert.equal(r.settingReducedMotion[".menu-keyart"].animation, "none");
    assert.equal(r.settingReducedMotion[".menu-resonance"].animation, "none");
    assert.equal(r.settingReducedMotion[".menu-motes"].display, "none");
    await p.evaluate(() =>
      window.__AR0XIA_RUNTIME__.app.menu.settings.set({ reduceMotion: false }),
    );
    await p.emulateMedia({ reducedMotion: "reduce" });
    r.osReducedMotion = await motion();
    assert.equal(r.osReducedMotion[".menu-keyart"].animation, "none");
    assert.equal(r.osReducedMotion[".menu-resonance"].animation, "none");
    r.checks.push(
      "Six viewport layouts, 44px minimum controls, scroll reachability, 150% UI scale/readable font and both reduced-motion paths passed",
    );
    await p.setViewportSize({ width: 960, height: 568 });
    await p.getByRole("menuitem", { name: "New Journey", exact: true }).click();
    await p.waitForFunction(
      () => window.__AR0XIA_RUNTIME__.app.menu.state === "Playing",
      null,
      { timeout: 90000 },
    );
    await p.keyboard.press("Escape");
    await p.waitForSelector(".menu-pause");
    await p
      .getByRole("menuitem", { name: "Quit to Title", exact: false })
      .click();
    await p.waitForSelector(".menu-title", { timeout: 90000 });
    assert(
      await p
        .getByRole("menuitem", { name: "Continue", exact: true })
        .isEnabled(),
    );
    assert(
      await p
        .getByRole("menuitem", { name: "Continue", exact: true })
        .evaluate(
          (e) =>
            e === document.activeElement &&
            e.classList.contains("menu-title-primary"),
        ),
    );
    await p.screenshot({
      path: path.join(out, "title-with-checkpoint.png"),
      timeout: 120000,
      animations: "disabled",
    });
    await p.getByRole("menuitem", { name: "New Journey", exact: true }).click();
    await p
      .getByRole("dialog", { name: "Begin a new journey?", exact: true })
      .waitFor();
    await p.keyboard.press("Escape");
    await p.waitForSelector(".menu-title");
    await p.getByRole("menuitem", { name: "Continue", exact: true }).click();
    await p.waitForFunction(
      () => window.__AR0XIA_RUNTIME__.app.menu.state === "Playing",
      null,
      { timeout: 90000 },
    );
    r.checks.push(
      "Actual New Journey -> Playing -> save/Quit to Title enables and focuses primary Continue; New Journey retains backup confirmation; Continue returns to Playing",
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
    await browser?.close();
  }
})();
