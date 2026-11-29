// Optional tooling, intentionally not runtime dependencies. See docs/M7-verification/README.md.
const path = require("node:path"),
  { createRequire } = require("node:module");
const tools = process.env.AR0XIA_BROWSER_TOOLS
  ? createRequire(path.join(process.env.AR0XIA_BROWSER_TOOLS, "package.json"))
  : require;
const { chromium } = tools("playwright"),
  binary = process.env.AR0XIA_SERVERLESS_CHROMIUM
    ? tools("@sparticuz/chromium").default
    : null,
  fs = require("fs");
const root = path.join(
  process.cwd(),
  process.env.AR0XIA_VERIFICATION_DIR || "docs/M7-verification",
);
fs.mkdirSync(root, { recursive: true });
(async () => {
  const browser = await chromium.launch({
    executablePath: binary
      ? await binary.executablePath()
      : process.env.AR0XIA_CHROMIUM_EXECUTABLE,
    args: binary
      ? binary.args
      : ["--no-sandbox", "--enable-unsafe-swiftshader"],
    headless: true,
  });
  const page = await browser.newPage({
    viewport: {
      width: Number(process.env.M7_VIEWPORT_WIDTH || 1440),
      height: Number(process.env.M7_VIEWPORT_HEIGHT || 900),
    },
  });
  page.setDefaultTimeout(30000);
  page.setDefaultNavigationTimeout(90000);
  const errors = [],
    warnings = [],
    report = {
      backend:
        "Chromium WebGL2 / SwiftShader Low. Deterministic fixed-step harness; navigation teleports; genuine keyboard interactions and combat, no quest/progress/HP assignments.",
      checks: {},
    };
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
    if (m.type() === "warning") warnings.push(m.text());
  });
  await page.goto(
    process.env.M7_PREVIEW_URL ||
      "http://127.0.0.1:5173/?backend=webgl2&preset=low&debug=0",
  );
  await require("./menu-test-entry.cjs").enterJourney(page);
  await page.waitForFunction(
    () => window.__AR0XIA_RUNTIME__?.getSnapshot().lifecycleState === "running",
    {},
    { timeout: 90000 },
  );
  await page.evaluate(async () => {
    const app = window.__AR0XIA_RUNTIME__.app;
    await app.pause();
    app.livingWorld.clock.speed = 0;
    app.livingWorld.clock.setHour(12);
    window._combatEvidence = [];
    app.eventBus.on("combat:damage-dealt", (e) =>
      window._combatEvidence.push(e),
    );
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
      a.rpgInterface.updateHud();
      a.combatHud.update(
        1 / 60,
        a.rendererService.camera,
        1440,
        900,
        a.playerCombatSystem.getTelemetry(),
        a.enemySystem.getHudSnapshots(),
        a.targetingSystem.lockedTargetEntityId,
      );
    }, n);
  const key = async (k, n = 1) => {
    await page.keyboard.down(k);
    await step(n);
    await page.keyboard.up(k);
    await step(1);
  };
  const view = () =>
    page.evaluate(() => {
      if (document.querySelector(".rpg-layer.is-character")) return;
      const a = window.__AR0XIA_RUNTIME__.app,
        p = a.rpg.ports.position(),
        y = a.environmentScene.heightfield.sampleHeight(p.x, p.z);
      a.thirdPersonCamera.setEnabled(false);
      const c = a.rendererService.camera;
      c.position.set(p.x + 5, y + 4, p.z + 8);
      c.lookAt(p.x, y + 1, p.z);
      c.updateMatrixWorld();
    });
  const shot = async (name) => {
    await view();
    await page.evaluate(() =>
      window.__AR0XIA_RUNTIME__.app.rendererService.renderFrame(),
    );
    await page.screenshot({ path: `${root}/${name}.png`, timeout: 90000 });
  };
  const state = () =>
    page.evaluate(() =>
      structuredClone(window.__AR0XIA_RUNTIME__.app.rpg.service.state),
    );
  const talk = async (id) => {
    await page.evaluate((id) => {
      const a = window.__AR0XIA_RUNTIME__.app,
        n = a.livingWorld.actors.actors.find((n) => n.def.id === id).record;
      a.rpg.ports.teleport(n.x + 1, n.z);
    }, id);
    await step(2);
    await key("f");
  };
  console.log("booted");
  await step(60);
  for (let warm = 0; warm < 30; warm++) {
    await step(2);
    await page.waitForTimeout(40);
  }
  await shot("01-world-journal-hud");
  await talk("mira");
  await shot("02-mira-dialogue");
  console.log(
    "dialogue",
    await page.locator(".rpg-dialogue-panel").innerText(),
  );
  await page
    .getByRole("button", { name: "I’ll chart the route.", exact: true })
    .click();
  await page.getByRole("button", { name: "Set out.", exact: true }).click();
  report.checks.accepted = await state();
  console.log("accepted");
  await page.evaluate(() =>
    window.__AR0XIA_RUNTIME__.app.rpg.ports.teleport(30, -12),
  );
  await step(15);
  report.checks.reachedCrossing = (await state()).quests.unsent;
  // Isolated real sentinel. Navigation positioning only; health/damage/quests untouched.
  for (let swing = 0; swing < 24; swing++) {
    const done = await page.evaluate(
      () =>
        window.__AR0XIA_RUNTIME__.app.rpg.service.quests.get("unsent").progress
          .sentinel === 1,
    );
    if (done) break;
    await page.evaluate(() => {
      const a = window.__AR0XIA_RUNTIME__.app,
        e = a.enemySystem.instances[4];
      const x = e.currX,
        z = e.currZ + 1.65,
        y = a.environmentScene.heightfield.sampleHeight(x, z) + 0.05;
      a.characterController.teleportTo(x, y, z, Math.PI);
    });
    await key("k", 1);
    await step(62);
    console.log(
      "swing",
      swing,
      await page.evaluate(() => ({
        health:
          window.__AR0XIA_RUNTIME__.app.playerCombatSystem.getTelemetry()
            .currentHealth,
        hits: window._combatEvidence.length,
        quest: window.__AR0XIA_RUNTIME__.app.rpg.service.quests.get("unsent"),
      })),
    );
  }
  report.checks.combat = await page.evaluate(() => ({
    events: window._combatEvidence,
    quest: window.__AR0XIA_RUNTIME__.app.rpg.service.quests.get("unsent"),
    telemetry: window.__AR0XIA_RUNTIME__.app.playerCombatSystem.getTelemetry(),
  }));
  if (report.checks.combat.quest.progress.sentinel !== 1)
    throw Error("Real keyboard combat did not defeat sentinel");
  await shot("03-real-combat-reward");
  await page.evaluate(() =>
    window.__AR0XIA_RUNTIME__.app.rpg.ports.teleport(109, -40.5),
  );
  await step(3);
  await key("f");
  await shot("04-artifact-recovered");
  report.checks.artifact = await state();
  if (report.checks.artifact.quests.unsent.status !== "ready")
    throw Error("Artifact not recovered by F");
  await talk("mira");
  await shot("05-return-to-mira");
  await page
    .getByRole("button", {
      name: "Share the warning with Windchime.",
      exact: true,
    })
    .click();
  await shot("06-story-conclusion");
  await page
    .getByRole("button", { name: "A first page worth keeping.", exact: true })
    .click();
  report.checks.rewarded = await state();
  // Real optional quest: NPC acceptance, well F interaction, NPC reward.
  await talk("oren");
  await page
    .getByRole("button", { name: "I’ll listen at the well.", exact: true })
    .click();
  await page.evaluate(() =>
    window.__AR0XIA_RUNTIME__.app.rpg.ports.teleport(76, 106.5),
  );
  await step(3);
  await key("f");
  await talk("oren");
  await page
    .getByRole("button", { name: "Thank you, Oren.", exact: true })
    .click();
  report.checks.sideQuest = await state();
  if (report.checks.sideQuest.quests.well.status !== "completed")
    throw Error("Side quest failed");
  await page.keyboard.press("h");
  await page
    .getByRole("button", { name: "Equip Chimekeeper blade", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Equip Surveyor circlet", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Equip Windwoven coat", exact: true })
    .click();
  await shot("07-equipment");
  report.checks.equipment = await page.evaluate(() => ({
    state: window.__AR0XIA_RUNTIME__.app.rpg.service.state,
    stats: window.__AR0XIA_RUNTIME__.app.rpg.service.stats,
    weapon:
      window.__AR0XIA_RUNTIME__.app.playerCombatSystem.getWeapon()
        .baseAttackPower,
    socket: window.__AR0XIA_RUNTIME__.app.weaponAttachment.socketGroup.visible,
  }));
  await page.getByRole("button", { name: "Character", exact: true }).click();
  await shot("08-character");
  await page.getByRole("button", { name: "Inventory", exact: true }).click();
  const preHeal = await page.evaluate(() =>
    window.__AR0XIA_RUNTIME__.app.playerCombatSystem.getTelemetry(),
  );
  await page.getByRole("button", { name: "Use infusion", exact: true }).click();
  const postHeal = await page.evaluate(() =>
    window.__AR0XIA_RUNTIME__.app.playerCombatSystem.getTelemetry(),
  );
  report.checks.healing = {
    before: preHeal.currentHealth,
    after: postHeal.currentHealth,
  };
  if (postHeal.currentHealth <= preHeal.currentHealth)
    throw Error("Infusion did not heal");
  await page.getByLabel("Item category").selectOption("equipment");
  report.checks.filteredItems = await page
    .locator(".rpg-item-grid")
    .innerText();
  await page.getByRole("button", { name: "Sort: name", exact: true }).click();
  await page.getByLabel("Item category").selectOption("all");
  await shot("09-inventory");
  await page.getByRole("button", { name: "Quests", exact: true }).click();
  await page.getByRole("button", { name: /MAIN \/ A Signal/ }).click();
  await shot("10-journal-history");
  await page.getByRole("button", { name: "Map", exact: true }).click();
  await page.locator(".rpg-map").click({ position: { x: 150, y: 180 } });
  await shot("11-regional-map");
  const before = await page.evaluate(() =>
    window.__AR0XIA_RUNTIME__.app.characterController.getTransformSnapshot(),
  );
  await key("w", 30);
  await key("j", 10);
  const after = await page.evaluate(() =>
    window.__AR0XIA_RUNTIME__.app.characterController.getTransformSnapshot(),
  );
  report.checks.inputIsolation = {
    before,
    after,
    context: await page.evaluate(
      () => window.__AR0XIA_RUNTIME__.app.inputManager.currentContext,
    ),
  };
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.waitForSelector(".menu-settings");
  await require("./menu-test-entry.cjs").cycleQuality(page);
  await require("./menu-test-entry.cjs").mute(page);
  if (process.env.M7_SOFTWARE_SCALE) {
    await page.getByRole("tab", { name: "Graphics", exact: true }).click();
    await require("./menu-test-entry.cjs").setScale(
      page,
      Number(process.env.M7_SOFTWARE_SCALE),
    );
  }
  await page.evaluate(async () => {
    const a = window.__AR0XIA_RUNTIME__.app;
    a.rpg.checkpoint();
    await a.rpg.persistence.flush();
  });
  await shot("12-settings");
  // Movement and combat suppression must hold for actual menu context, not just visual overlay.
  if (
    Math.hypot(after.currX - before.currX, after.currZ - before.currZ) > 0.00001
  )
    throw Error("Menu movement leaked");
  await page.keyboard.press("Tab");
  report.checks.focusInside = await page.evaluate(() =>
    document.querySelector(".menu-settings").contains(document.activeElement),
  );
  await require("./menu-test-entry.cjs").leaveSettings(page);
  await page.evaluate(() => window.__AR0XIA_RUNTIME__.app.pause());
  // Re-engage the same respawned sentinel with equipped/leveled stats; gather actual damage and defense evidence.
  await step(900);
  await page.evaluate(() => (window._combatEvidence = []));
  for (let swing = 0; swing < 6; swing++) {
    await page.evaluate(() => {
      const a = window.__AR0XIA_RUNTIME__.app,
        e = a.enemySystem.instances[4];
      const x = e.currX,
        z = e.currZ + 1.65,
        y = a.environmentScene.heightfield.sampleHeight(x, z) + 0.05;
      a.characterController.teleportTo(x, y, z, Math.PI);
    });
    await key("k");
    await step(65);
  }
  report.checks.equippedCombat = await page.evaluate(() => ({
    events: window._combatEvidence,
    stats: window.__AR0XIA_RUNTIME__.app.rpg.service.stats,
  }));
  if (
    !report.checks.equippedCombat.events.some(
      (e) => e.targetFaction === "enemy" && e.amount > 54,
    )
  )
    throw Error("Equipped attack did not increase real damage");
  if (
    !report.checks.equippedCombat.events.some(
      (e) => e.targetFaction === "player" && e.amount < 22,
    )
  )
    throw Error("Defense did not reduce real incoming damage");
  // Reach two additional real landmarks for exploration quest completion.
  for (const [x, z] of [
    [13.5, 5.5],
    [-95, -144.5],
  ]) {
    await page.evaluate(
      ([x, z]) => window.__AR0XIA_RUNTIME__.app.rpg.ports.teleport(x, z),
      [x, z],
    );
    await step(3);
    await key("f");
  }
  report.checks.exploration = await state();
  if (report.checks.exploration.quests.atlas.status !== "completed")
    throw Error("Exploration survey not completed");
  // Real M6 world event created by world time/conditions, observed through the RPG port.
  await page.evaluate(() => {
    const a = window.__AR0XIA_RUNTIME__.app;
    a.livingWorld.clock.setHour(17.5);
    a.livingWorld.selectWeather("clear");
    a.rpg.ports.teleport(74, 109);
  });
  await step(240);
  report.checks.worldEvent = await state();
  if (report.checks.worldEvent.quests.circle.status !== "completed")
    throw Error("World event objective not observed");
  // Legacy living-world save persists alongside the new database.
  await page.evaluate(async () => {
    const a = window.__AR0XIA_RUNTIME__.app;
    await a.livingWorld.save();
    a.rpg.checkpoint();
    await a.rpg.persistence.flush();
  });
  report.checks.performance = await page.evaluate(() => {
    const a = window.__AR0XIA_RUNTIME__.app,
      samples = [];
    for (let i = 0; i < 600; i++) {
      const t = performance.now();
      a.rpg.execute(a.world, { dtSec: 1 / 60, alpha: 1, fixedTick: i });
      a.rpgInterface.updateHud();
      samples.push(performance.now() - t);
    }
    samples.sort((a, b) => a - b);
    return {
      scope:
        "RPG world adapter + unchanged HUD update only; not rendering, full engine, GPU or FPS",
      samples: 600,
      meanMs: samples.reduce((a, b) => a + b, 0) / 600,
      p95Ms: samples[570],
      maxMs: samples[599],
      domNodes: document.querySelectorAll(".rpg-layer *").length,
    };
  });
  report.checks.saved = await state();
  await page.evaluate(() =>
    window.__AR0XIA_RUNTIME__.app.rpg.persistence.flush(),
  );
  await page.reload();
  await require("./menu-test-entry.cjs").enterJourney(page);
  await page.waitForFunction(
    () => window.__AR0XIA_RUNTIME__?.getSnapshot().lifecycleState === "running",
    {},
    { timeout: 90000 },
  );
  await page.evaluate(() => window.__AR0XIA_RUNTIME__.app.pause());
  report.checks.restored = await state();
  report.checks.restoreStatus = await page.evaluate(
    () => window.__AR0XIA_RUNTIME__.app.rpg.persistence.status,
  );
  if (
    JSON.stringify(report.checks.saved) !==
    JSON.stringify(report.checks.restored)
  )
    throw Error("RPG reload mismatch");
  await shot("13-reloaded-journey");
  report.checks.legacyRestore = await page.evaluate(() => ({
    livingStatus: window.__AR0XIA_RUNTIME__.app.livingWorld.persistence.status,
    attuned:
      window.__AR0XIA_RUNTIME__.app.explorationSystem.getSnapshot()
        .attunedCount,
  }));
  const restoredXp = report.checks.restored.xp;
  await page.evaluate(() =>
    window.__AR0XIA_RUNTIME__.app.rpg.ports.teleport(109, -40.5),
  );
  await step(3);
  await key("f");
  await talk("mira");
  await page
    .getByRole("button", { name: "Until then, Mira.", exact: true })
    .click();
  report.checks.revisited = await state();
  if (report.checks.revisited.xp !== restoredXp)
    throw Error("Duplicate reward after reload");
  // Real running loop pause/resume; no harness fixed steps during pause.
  await page.evaluate(() => window.__AR0XIA_RUNTIME__.app.resume());
  await page.keyboard.press("Escape");
  await page.waitForFunction(
    () => window.__AR0XIA_RUNTIME__.app.state === "paused",
  );
  const pausedPosition = await page.evaluate(() =>
    window.__AR0XIA_RUNTIME__.app.rpg.ports.position(),
  );
  await page.keyboard.down("w");
  await page.waitForTimeout(300);
  await page.keyboard.up("w");
  report.checks.realPause = {
    before: pausedPosition,
    after: await page.evaluate(() =>
      window.__AR0XIA_RUNTIME__.app.rpg.ports.position(),
    ),
  };
  await page.getByRole("menuitem", { name: /Quit to Title/ }).click();
  await page.waitForSelector(".menu-title");
  await shot("14-main-menu");
  await page.getByRole("menuitem", { name: /Continue/ }).click();
  await require("./menu-test-entry.cjs").enterJourney(page);
  await page.waitForFunction(
    () => window.__AR0XIA_RUNTIME__.app.state === "running",
  );
  report.checks.resume = await page.evaluate(() => ({
    state: window.__AR0XIA_RUNTIME__.app.state,
    context: window.__AR0XIA_RUNTIME__.app.inputManager.currentContext,
  }));
  await page.evaluate(() => window.__AR0XIA_RUNTIME__.app.pause());
  report.errors = errors;
  report.warnings = warnings;
  fs.writeFileSync(
    root + "/browser-results.json",
    JSON.stringify(report, null, 2),
  );
  console.log(
    "COMPLETE",
    JSON.stringify({
      errors,
      warnings,
      quest: report.checks.restored.quests.unsent,
      stats: report.checks.equipment.stats,
    }),
  );
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
