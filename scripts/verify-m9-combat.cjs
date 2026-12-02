const path = require("node:path"),
  { createRequire } = require("node:module"),
  fs = require("node:fs");
const tools = createRequire(
    path.join(
      process.env.AR0XIA_BROWSER_TOOLS || "/tmp/ar0xia-browser",
      "package.json",
    ),
  ),
  { chromium } = tools("playwright"),
  bin = tools("@sparticuz/chromium").default;
const verificationDir =
  process.env.M9_VERIFICATION_DIR || "docs/M9-verification";
fs.mkdirSync(verificationDir, { recursive: true });
(async () => {
  const b = await chromium.launch({
      executablePath: await bin.executablePath(),
      args: bin.args,
      headless: true,
    }),
    p = await b.newPage({ viewport: { width: 1280, height: 800 } }),
    errors = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  p.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await p.goto(
    process.env.M9_URL ||
      "http://127.0.0.1:5173/?backend=webgl2&preset=low&debug=0",
  );
  await require("./menu-test-entry.cjs").enterJourney(p);
  await p.waitForFunction(
    () => window.__AR0XIA_RUNTIME__?.app.state === "running",
    {},
    { timeout: 90000 },
  );
  await p.evaluate(async () => {
    const a = window.__AR0XIA_RUNTIME__.app;
    await a.pause();
    window._m9Combat = [];
    a.eventBus.on("combat:attack-started", (e) =>
      window._m9Combat.push({ type: "attack", ...e }),
    );
    a.eventBus.on("combat:damage-dealt", (e) =>
      window._m9Combat.push({ type: "damage", ...e }),
    );
    a.eventBus.on("combat:dodge-started", (e) =>
      window._m9Combat.push({ type: "dodge", ...e }),
    );
    a.livingWorld.clock.speed = 0;
    a.livingWorld.clock.setHour(12);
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
  const key = async (k, n = 1) => {
    await p.keyboard.down(k);
    await step(n);
    await p.keyboard.up(k);
    await step(1);
  };
  const tp = async (x, z) => {
    await p.evaluate(
      ([x, z]) => {
        const a = window.__AR0XIA_RUNTIME__.app;
        a.rpg.ports.teleport(x, z);
        a.thirdPersonCamera.setEnabled(true);
        a.thirdPersonCamera.snapToTarget(0, 0.22);
      },
      [x, z],
    );
    for (let i = 0; i < 15; i++) {
      await step(2);
      await p.waitForTimeout(15);
    }
  };
  const state = () =>
    p.evaluate(() => {
      const a = window.__AR0XIA_RUNTIME__.app;
      return {
        position: a.characterController.getTransformSnapshot(),
        movement: a.characterController.getStateSnapshot(),
        regions: a.regionalWorld.getDiagnostics(),
        combat: a.playerCombatSystem.getTelemetry(),
        enemies: a.regionalWorld.getHudSnapshots(),
        events: [...window._m9Combat],
        claimed: [...a.rpg.service.state.claimed],
      };
    });
  const report = { checks: {}, errors };
  for (const [name, x, z, k] of [
    ["northernPass", 24, -248, "w"],
    ["easternRoad", 248, -44, "d"],
  ]) {
    await tp(x, z);
    await key(k, 1000);
    report.checks[name] = await state();
    console.log(
      name,
      report.checks[name].position.currX,
      report.checks[name].position.currZ,
    );
    if (name === "northernPass" && report.checks[name].position.currZ >= -288)
      throw Error("Northern pass blocked");
    if (name === "easternRoad" && report.checks[name].position.currX <= 288)
      throw Error("Eastern road blocked");
  }
  // Accept through the real NPC dialogue, not direct quest mutation.
  await tp(-42, -428);
  let npc = await p.evaluate(() => {
    const a = window.__AR0XIA_RUNTIME__.app.livingWorld.actors.actors.find(
      (a) => a.def.id === "vesna",
    );
    return { x: a.record.x, z: a.record.z };
  });
  await tp(npc.x, npc.z + 1.5);
  await key("f");
  await p
    .getByRole("button", { name: "Who guards the bell court?", exact: true })
    .click();
  await p
    .getByRole("button", { name: "I will end its watch.", exact: true })
    .click();
  await tp(-40, -435);
  await step(1200);
  report.checks.dormancy = await p.evaluate(() => {
    const a = window.__AR0XIA_RUNTIME__.app;
    return a.regionalWorld
      .getEnemySystems()
      .flatMap((s) => s.instances)
      .map((e) => ({
        id: e.spawn.spawnId,
        y: e.currY,
        ground: a.environmentScene.heightfield.sampleHeight(e.currX, e.currZ),
        visible: e.rootGroup.visible,
      }));
  });
  if (report.checks.dormancy.some((e) => e.y < e.ground - 3))
    throw Error("Enemy fell through unloaded terrain");
  await tp(-20, -706.8);
  await step(250);
  await p.evaluate(() => {
    const a = window.__AR0XIA_RUNTIME__.app;
    const vp = a.rendererService.viewport;
    a.combatHud.update(
      1 / 60,
      a.rendererService.camera,
      vp.cssWidth,
      vp.cssHeight,
      a.playerCombatSystem.getTelemetry(),
      a.regionalWorld.getHudSnapshots(),
      null,
    );
    a.rendererService.renderFrame();
  });
  await p.screenshot({ path: `${verificationDir}/boss-encounter.png` });
  // Hold off attacks first: record actual readable boss patterns and use existing dodge input.
  for (let i = 0; i < 45; i++) {
    await p.evaluate(() => {
      const a = window.__AR0XIA_RUNTIME__.app,
        s = a.regionalWorld
          .getEnemySystems()
          .find((s) =>
            s.instances.some((e) => e.spawn.spawnId === "nacre-warden"),
          ),
        e = s?.instances.find((e) => e.spawn.spawnId === "nacre-warden");
      if (e)
        a.characterController.teleportTo(
          e.currX,
          a.environmentScene.heightfield.sampleHeight(e.currX, e.currZ + 3.1) +
            0.1,
          e.currZ + 3.1,
          Math.PI,
        );
    });
    await step(20);
    if (i % 5 === 0) await key("q");
  }
  report.checks.bossPatterns = await state();
  const bossId = report.checks.bossPatterns.enemies.find((e) =>
    e.displayName.includes("Flood Warden"),
  ).entityId;
  const patterns = new Set(
    report.checks.bossPatterns.events
      .filter((e) => e.type === "attack" && e.attackerEntityId === bossId)
      .map((e) => e.moveId),
  );
  if (patterns.size < 3) throw Error("Boss did not execute all three patterns");
  // Real keyboard heavy attacks. Navigation teleports isolate hit windows; health/stats/damage untouched.
  for (let i = 0; i < 32; i++) {
    const dead = await p.evaluate(() =>
      window.__AR0XIA_RUNTIME__.app.rpg.service.state.claimed.includes(
        "boss:nacre-warden",
      ),
    );
    if (dead) break;
    await p.evaluate(() => {
      const a = window.__AR0XIA_RUNTIME__.app,
        e = a.regionalWorld
          .getEnemySystems()
          .flatMap((s) => s.instances)
          .find((e) => e.spawn.spawnId === "nacre-warden");
      if (e)
        a.characterController.teleportTo(
          e.currX,
          a.environmentScene.heightfield.sampleHeight(e.currX, e.currZ + 1.8) +
            0.1,
          e.currZ + 1.8,
          Math.PI,
        );
    });
    await key("k");
    await step(58);
    if (i % 5 === 0) await key("q");
    if (i % 8 === 0)
      await p.evaluate(() => window.__AR0XIA_RUNTIME__.app.rpg.consume("dew"));
  }
  report.checks.bossDefeat = await state();
  report.checks.bossQuest = await p.evaluate(() =>
    window.__AR0XIA_RUNTIME__.app.rpg.service.quests.get("bell-warden"),
  );
  fs.writeFileSync(
    `${verificationDir}/combat-partial.json`,
    JSON.stringify(report, null, 2),
  );
  if (!report.checks.bossDefeat.claimed.includes("boss:nacre-warden"))
    throw Error("Real attacks did not defeat boss");
  await tp(20, 12);
  await tp(-20, -710);
  report.checks.bossReentry = await state();
  if (
    report.checks.bossReentry.enemies.some((e) =>
      e.displayName.includes("Flood Warden"),
    )
  )
    throw Error("Defeated boss respawned on reentry");
  // Coastal elite uses the same damage pipeline, but a different pattern/silhouette.
  await tp(672, -90);
  for (let i = 0; i < 28; i++) {
    const dead = await p.evaluate(() =>
      window.__AR0XIA_RUNTIME__.app.rpg.service.state.claimed.includes(
        "enemy:tide-elite",
      ),
    );
    if (dead) break;
    await p.evaluate(() => {
      const a = window.__AR0XIA_RUNTIME__.app,
        e = a.regionalWorld
          .getEnemySystems()
          .flatMap((s) => s.instances)
          .find((e) => e.spawn.spawnId === "tide-elite");
      if (e)
        a.characterController.teleportTo(
          e.currX,
          a.environmentScene.heightfield.sampleHeight(e.currX, e.currZ + 1.8) +
            0.1,
          e.currZ + 1.8,
          Math.PI,
        );
    });
    await key("k");
    await step(58);
  }
  report.checks.elite = await state();
  if (!report.checks.elite.claimed.includes("enemy:tide-elite"))
    throw Error("Elite was not defeated");
  await p.evaluate(async () => {
    const a = window.__AR0XIA_RUNTIME__.app;
    a.rpg.checkpoint();
    await a.rpg.persistence.flush();
  });
  await p.reload();
  await require("./menu-test-entry.cjs").enterJourney(p);
  await p.waitForFunction(
    () => window.__AR0XIA_RUNTIME__?.app.state === "running",
    {},
    { timeout: 90000 },
  );
  await p.evaluate(() => window.__AR0XIA_RUNTIME__.app.pause());
  await tp(-20, -710);
  report.checks.reload = await p.evaluate(() => {
    const a = window.__AR0XIA_RUNTIME__.app;
    return {
      bossClaimed: a.rpg.service.state.claimed.includes("boss:nacre-warden"),
      bossQuest: a.rpg.service.quests.get("bell-warden"),
      enemies: a.regionalWorld.getHudSnapshots(),
    };
  });
  if (
    !report.checks.reload.bossClaimed ||
    report.checks.reload.enemies.some((e) =>
      e.displayName.includes("Flood Warden"),
    )
  )
    throw Error("Boss save failed");
  await p.evaluate(() => {
    const a = window.__AR0XIA_RUNTIME__.app;
    window._m9Combat = [];
    a.eventBus.on("combat:attack-started", (e) =>
      window._m9Combat.push({ type: "attack", ...e }),
    );
    a.eventBus.on("combat:damage-dealt", (e) =>
      window._m9Combat.push({ type: "damage", ...e }),
    );
  });
  report.checks.archetypes = {};
  for (const [id, x, z] of [
    ["nacre-lancer", 45, -506],
    ["nacre-keeper", -82, -618],
    ["tide-skimmer", 496, -34],
  ]) {
    await tp(x, z + 2.4);
    await step(300);
    await key("q");
    await step(30);
    const sample = await state(),
      enemy = sample.enemies.find(
        (e) =>
          e.entityId &&
          e.displayName ===
            (id === "nacre-lancer"
              ? "Reed Lancer"
              : id === "nacre-keeper"
                ? "Cairn Keeper"
                : "Shore Skimmer"),
      );
    const attacks = sample.events.filter(
      (e) => e.type === "attack" && e.attackerEntityId === enemy?.entityId,
    );
    if (!attacks.length) throw Error("Archetype did not attack " + id);
    report.checks.archetypes[id] = { enemy, attacks, player: sample.combat };
  }
  if (errors.length) throw Error(errors.join("\n"));
  fs.writeFileSync(
    `${verificationDir}/combat.json`,
    JSON.stringify(report, null, 2),
  );
  await b.close();
  console.log(
    "M9 on-foot crossings, real boss/elite combat and boss persistence passed",
  );
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
