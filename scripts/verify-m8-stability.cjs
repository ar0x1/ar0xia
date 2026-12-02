// Serial rendered QA, setting persistence, repeated streaming and resource teardown.
const path = require("node:path"),
  { createRequire } = require("node:module"),
  fs = require("node:fs");
const tools = createRequire(
  path.join(
    process.env.AR0XIA_BROWSER_TOOLS || "/tmp/ar0xia-browser",
    "package.json",
  ),
);
const { chromium } = tools("playwright"),
  bin = tools("@sparticuz/chromium").default;
(async () => {
  const browser = await chromium.launch({
    executablePath: await bin.executablePath(),
    args: [...bin.args, "--enable-precise-memory-info"],
    headless: true,
  });
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
  });
  page.setDefaultTimeout(20000);
  const errors = [],
    warnings = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
    if (m.type() === "warning") warnings.push(m.text());
  });
  const report = { checks: {}, cycles: [], errors, warnings };
  await page.goto("http://127.0.0.1:5173/?backend=webgl2&preset=low&debug=0");
  await require("./menu-test-entry.cjs").enterJourney(page);
  await page.waitForFunction(
    () => window.__AR0XIA_RUNTIME__?.app.state === "running",
    {},
    { timeout: 90000 },
  );
  await page.evaluate(async () => {
    const a = window.__AR0XIA_RUNTIME__.app;
    await a.pause();
    a.livingWorld.clock.speed = 0;
    a.livingWorld.clock.setHour(12);
  });
  const step = (n) =>
    page.evaluate((n) => {
      const a = window.__AR0XIA_RUNTIME__.app;
      for (let i = 0; i < n; i++) {
        a.inputManager.pollFrame();
        a.world.runPhase("fixedUpdate", 1 / 60, 0, i);
        a.eventBus.flush();
        a.world.runPhase("postUpdate", 1 / 60, 1, i);
      }
      const c = a.rendererService.camera;
      a.environmentScene.updateVegetationFocus(c.position.x, c.position.z);
      a.rpgInterface.updateHud();
    }, n);
  const key = async (k, n = 1) => {
    await page.keyboard.down(k);
    await step(n);
    await page.keyboard.up(k);
    await step(1);
  };
  const teleport = (x, z) =>
    page.evaluate(([x, z]) => window.__AR0XIA_DEV__.teleport(x, z), [x, z]);
  const capture = async (name) => {
    await page.evaluate(() =>
      window.__AR0XIA_RUNTIME__.app.rendererService.renderFrame(),
    );
    await page.screenshot({
      path: `docs/M8-verification/${name}.png`,
      timeout: 90000,
    });
  };
  await teleport(72, 103);
  for (let i = 0; i < 36; i++) {
    await step(2);
    await page.waitForTimeout(30);
  }
  // Settings have real effects at each preset and persist independently of URL override.
  await page.keyboard.press("Escape");
  await require("./menu-test-entry.cjs").settings(page);
  report.checks.presets = [];
  for (let i = 0; i < 4; i++) {
    const preset = await page.evaluate(() => {
      const a = window.__AR0XIA_RUNTIME__.app;
      return {
        id: a.rendererService.preset.id,
        viewport: { ...a.rendererService.viewport },
        shadows: a.rendererService.rawRenderer.shadowMap.enabled,
        shadowSize: a.environmentScene.lightingSystem.sunLight.shadow.mapSize.x,
        terrainVertices:
          a.environmentScene.terrainMesh.geometry.attributes.position.count,
        vegetation: a.environmentScene.getVegetationStats(),
      };
    });
    report.checks.presets.push(preset);
    await require("./menu-test-entry.cjs").cycleQuality(page);
  }
  await require("./menu-test-entry.cjs").setScale(page, 0.65);
  await require("./menu-test-entry.cjs").mute(page);
  await capture("15-persistent-settings");
  report.checks.settingsBefore = await page.evaluate(() => ({
    scale:
      window.__AR0XIA_RUNTIME__.app.rendererService.viewport.resolutionScale,
    stored: JSON.parse(localStorage.getItem("ar0xia-client-settings")),
  }));
  await page.evaluate(() =>
    window.__AR0XIA_RUNTIME__.app.menu.settings.flush(),
  );
  await page.goto("http://127.0.0.1:5173/?backend=webgl2&debug=0");
  await require("./menu-test-entry.cjs").enterJourney(page);
  await page.waitForFunction(
    () => window.__AR0XIA_RUNTIME__?.app.state === "running",
    {},
    { timeout: 90000 },
  );
  await page.evaluate(() => window.__AR0XIA_RUNTIME__.app.pause());
  report.checks.settingsAfter = await page.evaluate(() => {
    const a = window.__AR0XIA_RUNTIME__.app;
    return {
      scale: a.rendererService.viewport.resolutionScale,
      preset: a.rendererService.preset.id,
      combatMuted: a.combatAudioService.muted,
      worldMuted: a.livingWorld.ambience.muted,
      rpgMuted: a.rpgAudio.muted,
    };
  });
  if (
    report.checks.settingsAfter.scale !== 0.65 ||
    !report.checks.settingsAfter.combatMuted ||
    !report.checks.settingsAfter.worldMuted ||
    !report.checks.settingsAfter.rpgMuted
  )
    throw Error("Settings persistence failed");
  // Retained HUD identity and actual movement/jump/dodge, no progress/HP edits.
  await teleport(25, 36);
  await step(10);
  await page.evaluate(
    () => (window._journalButton = document.querySelector(".rpg-hud button")),
  );
  const before = await page.evaluate(() =>
    window.__AR0XIA_RUNTIME__.app.rpg.ports.position(),
  );
  await key("w", 30);
  const after = await page.evaluate(() =>
    window.__AR0XIA_RUNTIME__.app.rpg.ports.position(),
  );
  if (Math.hypot(after.x - before.x, after.z - before.z) < 0.1)
    throw Error("Movement failed");
  report.checks.hudRetained = await page.evaluate(
    () => window._journalButton === document.querySelector(".rpg-hud button"),
  );
  if (!report.checks.hudRetained) throw Error("HUD recreated");
  await page.evaluate(() => {
    window._dodge = 0;
    window.__AR0XIA_RUNTIME__.app.eventBus.on(
      "combat:dodge-triggered",
      () => window._dodge++,
    );
  });
  await key("q");
  report.checks.dodgeEvents = await page.evaluate(() => window._dodge);
  if (!report.checks.dodgeEvents) throw Error("Dodge failed");
  await step(100);
  await key("Space", 2);
  await step(120);
  report.checks.movement = {
    before,
    after,
    state: await page.evaluate(() =>
      window.__AR0XIA_RUNTIME__.app.characterController.getStateSnapshot(),
    ),
  };
  // Three enemies awake at once, genuine attacks/damage still dispatched.
  await teleport(44, -16);
  await page.evaluate(() => {
    window._attacks = [];
    window._damage = [];
    const a = window.__AR0XIA_RUNTIME__.app;
    a.eventBus.on("combat:attack-started", (e) => window._attacks.push(e));
    a.eventBus.on("combat:damage-dealt", (e) => window._damage.push(e));
  });
  await step(45);
  await key("j");
  await step(45);
  await key("k");
  await step(65);
  report.checks.crowdCombat = await page.evaluate(() => {
    const a = window.__AR0XIA_RUNTIME__.app;
    return {
      states: a.enemySystem
        .getEnemyEntityIds()
        .map((id) => a.enemySystem.getEnemyState(id)),
      attacks: window._attacks,
      damage: window._damage,
      skippedFarSteps: a.enemySystem.instances.map((e) => e.cadence.skipped),
    };
  });
  if (
    report.checks.crowdCombat.attacks.filter((e) => e.faction === "enemy")
      .length < 2
  )
    throw Error("Multiple enemies did not attack");
  // Inspect all seven established zones at the same terrain sampling; no geography changes.
  report.checks.region = [];
  for (const [name, x, z] of [
    ["citadel", -48, -32],
    ["highlands", -94, -136],
    ["waterways", 24, -132],
    ["relay", 109, -42],
    ["forest", -132, 92],
    ["hamlet", 74, 102],
    ["grasslands", 12, 20],
  ]) {
    await teleport(x, z);
    await step(3);
    await page.evaluate(
      ([x, z]) => {
        const a = window.__AR0XIA_RUNTIME__.app,
          y = a.environmentScene.heightfield.sampleHeight(x, z),
          c = a.rendererService.camera;
        a.thirdPersonCamera.setEnabled(false);
        c.position.set(x + 15, y + 12, z + 20);
        c.lookAt(x, y + 1, z);
        c.updateMatrixWorld();
        a.environmentScene.updateVegetationFocus(c.position.x, c.position.z);
      },
      [x, z],
    );
    await capture("region-" + name);
    report.checks.region.push(
      await page.evaluate(() =>
        window.__AR0XIA_RUNTIME__.app.explorationSystem.getSnapshot(),
      ),
    );
  }
  // Four repeated unload/re-entry cycles with GC and renderer/accounting snapshots.
  const cdp = await page.context().newCDPSession(page);
  const sample = async () => {
    await cdp.send("HeapProfiler.collectGarbage");
    return page.evaluate(() => {
      const a = window.__AR0XIA_RUNTIME__.app;
      return {
        heapBytes: performance.memory.usedJSHeapSize,
        assets: a.assetManager.getDiagnostics(),
        renderer: { ...a.rendererService.getDiagnostics() },
        living: a.livingWorld.getDiagnostics(),
        grass: a.environmentScene.getVegetationStats(),
        listeners: a.eventBus.listenerCount(),
      };
    });
  };
  for (let cycle = 0; cycle < 8; cycle++) {
    await teleport(-270, -270);
    await step(850);
    await page.evaluate(() =>
      window.__AR0XIA_RUNTIME__.app.rendererService.renderFrame(),
    );
    const far = await sample();
    await teleport(72, 103);
    for (let i = 0; i < 50; i++) {
      await step(2);
      await page.waitForTimeout(20);
    }
    await page.evaluate(() =>
      window.__AR0XIA_RUNTIME__.app.rendererService.renderFrame(),
    );
    const near = await sample();
    if (far.living.loadedVisuals !== 0 || near.living.loadedVisuals !== 24)
      throw Error("Streaming failed");
    const heapUsage = await cdp.send("Runtime.getHeapUsage");
    report.cycles.push({ cycle, far, near, heapUsage });
    console.log(
      "cycle",
      cycle,
      "far",
      far.living.loadedVisuals,
      "near",
      near.living.loadedVisuals,
      "heap",
      near.heapBytes,
      "assets",
      near.assets.residentCount,
      "listeners",
      near.listeners,
    );
  }
  const lastCycles = report.cycles.slice(-4);
  if (
    Math.max(...lastCycles.map((c) => c.heapUsage.backingStorageSize)) -
      Math.min(...lastCycles.map((c) => c.heapUsage.backingStorageSize)) >
    128 * 1024
  )
    throw Error("Streaming backing storage did not stabilize");
  if (
    new Set(report.cycles.map((c) => c.near.listeners)).size !== 1 ||
    new Set(report.cycles.map((c) => c.near.renderer.gpuMemoryBytes)).size !== 1
  )
    throw Error("Renderer/listener resources grew");
  // Night/rain retain live atmosphere/VFX. No claim of roof-aware rain.
  await page.evaluate(() => {
    const a = window.__AR0XIA_RUNTIME__.app;
    a.livingWorld.clock.setHour(0);
    a.livingWorld.selectWeather("rain");
  });
  await step(900);
  report.checks.weather = await page.evaluate(() => ({
    living: window.__AR0XIA_RUNTIME__.app.livingWorld.getDiagnostics(),
    rainVisible:
      window.__AR0XIA_RUNTIME__.app.livingWorld.precipitation.rain.visible,
  }));
  await capture("16-night-weather");
  // Actual isolated same-rig portrait + narrow PC layout, restore layer test has unit coverage.
  await page.keyboard.press("b");
  await capture("17-isolated-character");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.setViewportSize({ width: 768, height: 560 });
  await capture("18-compact-layout");
  report.checks.layout = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    width: innerWidth,
    modal: document
      .querySelector(".menu-settings")
      .getBoundingClientRect()
      .toJSON(),
  }));
  const teardown = await page.evaluate(async () => {
    const a = window.__AR0XIA_RUNTIME__.app;
    const contexts = [
      a.combatAudioService.ctx,
      a.rpgAudio.ctx,
      a.livingWorld.ambience.ctx,
    ].filter(Boolean);
    a.shutdown();
    await new Promise((r) => setTimeout(r, 100));
    return {
      assets: a.assetManager.getDiagnostics(),
      entities: a.world.entityCount,
      canvasCount: document.querySelectorAll("canvas").length,
      rpgNodes: document.querySelectorAll(".rpg-layer").length,
      worldDevNodes: document.querySelectorAll(".ar0-world-dev").length,
      audioStates: contexts.map((c) => c.state),
      lifecycle: a.state,
      listeners: a.eventBus.listenerCount(),
    };
  });
  report.checks.teardown = teardown;
  if (
    teardown.assets.residentCount ||
    teardown.entities ||
    teardown.canvasCount ||
    teardown.rpgNodes ||
    teardown.audioStates.some((s) => s !== "closed")
  )
    throw Error("Resource teardown failed");
  fs.writeFileSync(
    "docs/M8-verification/stability.json",
    JSON.stringify(report, null, 2),
  );
  if (errors.length) throw Error(errors.join("\n"));
  await browser.close();
  console.log("M8 stability complete");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
