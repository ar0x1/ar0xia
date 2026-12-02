/* Real production browser checks for the text-only bottom HUD. Isolated saves. */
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
const out = process.env.HUD_VERIFICATION_DIR || "docs/clean-hud-verification";
fs.mkdirSync(out, { recursive: true });
(async () => {
  let browser;
  const r = {
    passed: false,
    environment: "Chromium WebGL2 / SwiftShader; not hardware certification",
    errors: [],
    checks: [],
  };
  try {
    const bin = tools("@sparticuz/chromium").default;
    browser = await tools("playwright").chromium.launch({
      executablePath: await bin.executablePath(),
      args: bin.args,
      headless: true,
    });
    const p = await browser.newPage({ viewport: { width: 1280, height: 720 } });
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
    await require("./menu-test-entry.cjs").enterJourney(p);
    await p.evaluate(async () => {
      const a = window.__AR0XIA_RUNTIME__.app;
      await a.pause();
      a.livingWorld.clock.setHour(12);
      a.livingWorld.clock.speed = 0;
      a.rpg.ports.teleport(14.5, 4.2);
    });
    const step = (n) =>
      p.evaluate((n) => {
        const a = window.__AR0XIA_RUNTIME__.app;
        for (let i = 0; i < n; i++) {
          a.inputManager.pollFrame();
          a.world.runPhase("preUpdate", 1 / 60, 0, i);
          a.world.runPhase("fixedUpdate", 1 / 60, 0, i);
          a.eventBus.flush();
          a.world.runPhase("postUpdate", 1 / 60, 1, i);
        }
      }, n);
    await step(45);
    await p.locator(".ar0-interact-prompt").waitFor({ state: "visible" });
    assert.match(
      await p.locator(".ar0-interact-prompt").innerText(),
      /Wayfarer Crossroads Stele/,
    );
    assert.equal(
      await p
        .locator(
          ".ar0-player-hp-track,.ar0-player-hp-fill,.ar0-player-hp-lag,.ar0-dodge-pip,.rpg-level",
        )
        .count(),
      0,
    );
    r.status = await p.evaluate(() => {
      const t = window.__AR0XIA_RUNTIME__.app.playerCombatSystem.getTelemetry();
      return {
        health: `HP ${t.currentHealth} / ${t.maxHealth}`,
        dodge: `Dodge ${t.dodgeChargesAvailable}`,
        weapon: t.equippedWeaponName,
      };
    });
    assert.equal(
      await p.locator(".ar0-player-hp-text").innerText(),
      r.status.health,
    );
    assert.equal(
      await p.locator(".ar0-player-dodge-text").innerText(),
      r.status.dodge,
    );
    assert.equal(
      await p.locator(".ar0-player-weapon-tag").innerText(),
      r.status.weapon,
    );
    r.styles = await p.evaluate(() =>
      [".ar0-player-vitality", ".ar0-interact-prompt"].map((selector) => {
        const c = getComputedStyle(document.querySelector(selector));
        return {
          selector,
          background: c.backgroundColor,
          border: c.borderTopWidth,
          shadow: c.boxShadow,
          backdrop: c.backdropFilter,
        };
      }),
    );
    for (const s of r.styles) {
      assert.equal(s.background, "rgba(0, 0, 0, 0)");
      assert.equal(s.border, "0px");
      assert.equal(s.shadow, "none");
      assert.equal(s.backdrop, "none");
    }
    await p.screenshot({
      path: path.join(out, "01-text-only-desktop.png"),
      timeout: 120000,
    });
    await p.setViewportSize({ width: 390, height: 844 });
    r.mobile = await p.evaluate(() =>
      [".ar0-player-vitality", ".ar0-interact-prompt"].map((s) => {
        const e = document.querySelector(s),
          b = e.getBoundingClientRect();
        return {
          selector: s,
          left: b.left,
          right: b.right,
          scroll: e.scrollWidth,
          client: e.clientWidth,
        };
      }),
    );
    for (const x of r.mobile) {
      assert(x.left >= 0 && x.right <= 391);
      assert(x.scroll <= x.client + 1);
    }
    await p.screenshot({
      path: path.join(out, "02-text-only-mobile.png"),
      timeout: 120000,
    });
    await p.keyboard.down("f");
    await step(2);
    await p.keyboard.up("f");
    await step(3);
    assert(
      await p.evaluate(() =>
        window.__AR0XIA_RUNTIME__.app.rpg.service.state.discoveries.includes(
          "landmark-sunbreeze-stele",
        ),
      ),
    );
    // Deterministic paused fixture: world.runPhase does not invoke EngineApp's
    // onPostUpdate callback. Explicitly run its normal HUD call with real telemetry.
    await p.keyboard.down("q");
    await step(2);
    await p.keyboard.up("q");
    await step(3);
    r.dodge = await p.evaluate(() => {
      const a = window.__AR0XIA_RUNTIME__.app,
        t = a.playerCombatSystem.getTelemetry(),
        vp = a.rendererService.getDiagnostics().viewport;
      a.combatHud.update(
        1 / 60,
        a.rendererService.camera,
        vp.cssWidth,
        vp.cssHeight,
        t,
        [],
        null,
      );
      return {
        available: t.dodgeChargesAvailable,
        text: document.querySelector(".ar0-player-dodge-text").textContent,
      };
    });
    assert(r.dodge.available < 2);
    assert.equal(r.dodge.text, `Dodge ${r.dodge.available}`);
    r.checks.push(
      "No health bar, trailing fill, dodge diamonds or redundant level label in DOM",
      "Health, weapon and dodge remain accurate plain text without panel backgrounds, borders, shadows or blur",
      "Real nearby stele prompt is plain text; F still attunes it",
      "Real Q input changes availability; explicit paused-fixture HUD update reflects real telemetry",
      "390px layout remains inside viewport without horizontal overflow",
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
