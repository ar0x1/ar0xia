/* Real production-browser regression for full startup HP, dry weather,
 * bounded fog and instance-root grass. Isolated profile; fixtures are explicit.
 */
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const { createRequire } = require("node:module");
const tools = createRequire(
  path.join(
    process.env.AR0XIA_BROWSER_TOOLS || "/tmp/ar0xia-browser",
    "package.json",
  ),
);
const out =
  process.env.WORLD_VERIFICATION_DIR || "docs/world-presentation-verification";
fs.mkdirSync(out, { recursive: true });
(async () => {
  let browser;
  const r = {
    environment:
      "Chromium WebGL2 / SwiftShader, 960x600; not a hardware benchmark",
    errors: [],
    checks: [],
    passed: false,
  };
  try {
    const bin = tools("@sparticuz/chromium").default;
    browser = await tools("playwright").chromium.launch({
      executablePath: await bin.executablePath(),
      args: bin.args,
      headless: true,
    });
    const page = await browser.newPage({
      viewport: { width: 960, height: 600 },
    });
    page.on("pageerror", (e) => r.errors.push(String(e)));
    page.on("console", (m) => {
      if (m.type() === "error") r.errors.push(m.text());
    });
    const url =
      process.env.WORLD_URL ||
      "http://127.0.0.1:4173/?backend=webgl2&preset=low&debug=0";
    const boot = async () => {
      await page.goto(url, { timeout: 90000 });
      await page.waitForSelector(".menu-title", { timeout: 90000 });
    };
    const hp = () =>
      page.evaluate(() => {
        const a = window.__AR0XIA_RUNTIME__.app;
        const t = a.playerCombatSystem.getTelemetry();
        return {
          current: t.currentHealth,
          max: t.maxHealth,
          statsMax: a.rpg.service.stats.maxHealth,
        };
      });
    await boot();
    r.freshHealth = await hp();
    assert.equal(r.freshHealth.current, 240);
    assert.equal(r.freshHealth.current, r.freshHealth.max);
    assert.equal(r.freshHealth.max, r.freshHealth.statsMax);
    await require("./menu-test-entry.cjs").enterJourney(page);
    // Freeze the clock at noon and isolate a quiet meadow for comparable visuals.
    await page.evaluate(() => {
      const a = window.__AR0XIA_RUNTIME__.app;
      a.livingWorld.clock.setHour(12);
      a.livingWorld.clock.speed = 0;
      a.livingWorld.weather.automatic = false;
      a.livingWorld.weather.select("clear");
      a.livingWorld.weather.step(180);
      a.rpg.ports.teleport(-20, 36);
      a.thirdPersonCamera.snapToTarget(0, 0.24);
    });
    await page.waitForFunction(() => {
      const a = window.__AR0XIA_RUNTIME__.app;
      return (
        a.rendererService.scene.getObjectByName("InstancedMeadowGrass")?.count >
        0
      );
    });
    await page.screenshot({
      path: path.join(out, "01-clear-meadow.png"),
      animations: "disabled",
      timeout: 90000,
    });
    r.groundRoots = await page.evaluate(() => {
      const a = window.__AR0XIA_RUNTIME__.app,
        mesh = a.rendererService.scene.getObjectByName("InstancedMeadowGrass");
      const attr = mesh.geometry.getAttribute("grassRoot"),
        matrices = mesh.instanceMatrix.array;
      let maxError = 0;
      for (let i = 0; i < mesh.count; i++)
        for (let n = 0; n < 3; n++)
          maxError = Math.max(
            maxError,
            Math.abs(attr.array[i * 3 + n] - matrices[i * 16 + 12 + n]),
          );
      return {
        submitted: mesh.count,
        instancedRoots: attr.isInstancedBufferAttribute,
        maxError,
      };
    });
    assert.equal(r.groundRoots.instancedRoots, true);
    assert.equal(r.groundRoots.maxError, 0);
    // Genuine damage followed by a stat change must not act as a free heal.
    r.damageAndStats = await page.evaluate(() => {
      const a = window.__AR0XIA_RUNTIME__.app,
        id = a.characterController.entityId;
      a.healthService.tickEntityTimers(id, 1);
      const damage = a.healthService.applyDamage({
        attackerEntityId: -1,
        attackerFaction: "enemy",
        targetEntityId: id,
        moveId: "verification",
        isHeavy: false,
        rawDamage: 30,
        element: "physical",
        poiseDamage: 0,
        knockbackDirX: 0,
        knockbackDirZ: 0,
        knockbackSpeedMps: 0,
        hitX: -20,
        hitY: 2,
        hitZ: 36,
      });
      const before = a.playerCombatSystem.getTelemetry();
      a.rpg.service.progression.addXp(320);
      const added = a.rpg.service.inventory.add([
        { id: "tidecoat", quantity: 1 },
      ]);
      const equipped = a.rpg.service.inventory.equip("tidecoat");
      a.eventBus.flush();
      const after = a.playerCombatSystem.getTelemetry();
      return {
        damageApplied: damage.applied,
        added,
        equipped,
        before: before.currentHealth,
        after: after.currentHealth,
        max: after.maxHealth,
      };
    });
    assert.equal(r.damageAndStats.damageApplied, true);
    assert.equal(r.damageAndStats.added, true);
    assert.equal(r.damageAndStats.equipped, true);
    assert.equal(r.damageAndStats.before, 210);
    assert.equal(r.damageAndStats.after, 210);
    assert.equal(r.damageAndStats.max, 328);
    // A real schema-compatible storm is persisted to test old saves, not just a
    // manual selector that already normalizes its input.
    await page.evaluate(async () => {
      const a = window.__AR0XIA_RUNTIME__.app;
      a.rpg.checkpoint();
      await a.rpg.persistence.flush();
      const legacy = a.livingWorld.snapshot();
      legacy.weather.target = "heavy-rain";
      legacy.weather.current.rain = 1;
      legacy.weather.current.wetness = 1;
      await a.livingWorld.persistence.save(legacy);
      // Do not let lifecycle autosave replace our intentionally old fixture.
      a.livingWorld.savingEnabled = false;
    });
    await boot();
    r.restoredHealth = await hp();
    assert.equal(r.restoredHealth.current, r.restoredHealth.max);
    assert.equal(r.restoredHealth.max, r.restoredHealth.statsMax);
    assert.equal(r.restoredHealth.max, r.damageAndStats.max);
    r.restoredWeather = await page.evaluate(() => {
      const w = window.__AR0XIA_RUNTIME__.app.livingWorld.weather;
      return {
        target: w.target,
        rain: w.current.rain,
        wetness: w.current.wetness,
      };
    });
    assert.equal(r.restoredWeather.target, "cloudy");
    assert.equal(r.restoredWeather.rain, 0);
    assert.equal(r.restoredWeather.wetness, 0);
    await require("./menu-test-entry.cjs").enterJourney(page);
    r.weather = await page.evaluate(() => {
      const a = window.__AR0XIA_RUNTIME__.app,
        l = a.livingWorld;
      l.selectWeather("heavy-rain");
      l.weather.step(60);
      l.precipitation.update(1, 1, 1, 0, 0, 0);
      a.environmentScene.applyWorldConditions(12, 1, 1, 0, 1, 0.5, 0);
      const density = a.environmentScene.lightingSystem.uHazeDensity.value;
      return {
        target: l.weather.target,
        rain: l.weather.current.rain,
        visible: l.precipitation.rain.visible,
        drawCount: l.precipitation.rain.geometry.drawRange.count,
        fogDensity: density,
        ambientRain: l.ambience.weights.rain,
      };
    });
    assert.equal(r.weather.target, "cloudy");
    assert.equal(r.weather.rain, 0);
    assert.equal(r.weather.visible, false);
    assert.equal(r.weather.drawCount, 0);
    assert.equal(r.weather.ambientRain, 0);
    assert(r.weather.fogDensity <= 0.0035);
    await page.screenshot({
      path: path.join(out, "02-restored-full-health-dry-world.png"),
      animations: "disabled",
      timeout: 90000,
    });
    r.checks.push(
      "Fresh startup and persisted level/equipment reload start at full final max HP",
      "Real damage and later equipment/level stat sync do not heal the player",
      "Per-instance grass roots match compacted transforms exactly; shader compiles and renders without errors",
      "Legacy storm save restores as dry cloudy weather immediately",
      "Rain geometry has no draws even on a direct intensity=1 update; ambience rain gain remains zero",
      "Maximum fog density is bounded at 0.0035",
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
