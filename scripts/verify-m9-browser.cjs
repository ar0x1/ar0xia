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
  const browser = await chromium.launch({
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
    }),
    errors = [],
    warnings = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
    if (m.type() === "warning") warnings.push(m.text());
  });
  await page.goto(
    process.env.M9_URL ||
      "http://127.0.0.1:5173/?backend=webgl2&preset=low&debug=0",
  );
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
    a.livingWorld.clock.setHour(11);
  });
  const step = (n) =>
    page.evaluate((n) => {
      const a = window.__AR0XIA_RUNTIME__.app;
      for (let i = 0; i < n; i++) {
        a.inputManager.pollFrame();
        a.world.runPhase("preUpdate", 1 / 60, 0, i);
        a.world.runPhase("fixedUpdate", 1 / 60, 0, i);
        a.eventBus.flush();
        a.world.runPhase("postUpdate", 1 / 60, 1, i);
      }
      a.rpgInterface.updateHud();
    }, n);
  const key = async (k, n = 1) => {
    await page.keyboard.down(k);
    await step(n);
    await page.keyboard.up(k);
    await step(1);
  };
  const tp = async (x, z) => {
    await page.evaluate(
      ([x, z]) => {
        const a = window.__AR0XIA_RUNTIME__.app;
        a.rpg.ports.teleport(x, z);
      },
      [x, z],
    );
    for (let i = 0; i < 15; i++) {
      await step(3);
      await page.waitForTimeout(20);
    }
  };
  const snap = () =>
    page.evaluate(() => {
      const a = window.__AR0XIA_RUNTIME__.app;
      return {
        regions: a.regionalWorld.getDiagnostics(),
        assets: a.assetManager.getDiagnostics(),
        physics: a.physicsWorld.colliderCount,
        player: a.characterController.getTransformSnapshot(),
        living: a.livingWorld.getDiagnostics(),
        renderer: a.rendererService.getDiagnostics(),
        heap: performance.memory?.usedJSHeapSize ?? null,
        listeners: a.eventBus.listenerCount(),
        quests: structuredClone(a.rpg.service.state.quests),
        discoveries: [...a.rpg.service.state.discoveries],
      };
    });
  const capture = async (name, x, z, tx, tz, elevation = 15) => {
    await page.evaluate(
      ([x, z, tx, tz, elevation]) => {
        const a = window.__AR0XIA_RUNTIME__.app,
          c = a.rendererService.camera;
        a.thirdPersonCamera.setEnabled(false);
        const y = a.environmentScene.heightfield.sampleHeight(x, z);
        c.position.set(x, y + elevation, z);
        c.lookAt(
          tx,
          a.environmentScene.heightfield.sampleHeight(tx, tz) + 5,
          tz,
        );
        c.updateMatrixWorld();
        a.environmentScene.updateVegetationFocus(x, z);
        a.rendererService.renderFrame();
      },
      [x, z, tx, tz, elevation],
    );
    await page.screenshot({
      path: `${verificationDir}/${name}.png`,
      timeout: 90000,
    });
  };
  const report = {
    environment:
      "Headless Chromium SwiftShader WebGL2; NOT hardware certification",
    checks: {},
    errors,
    warnings,
  };
  report.checks.basin = await snap();
  for (const [name, x, z, cx, cz, tx, tz] of [
    ["loomrest", -40, -435, -5, -395, -40, -440],
    ["bell", -48, -650, -12, -608, -48, -655],
    ["driftglass", 440, 28, 470, 66, 440, 22],
    ["meridian", 650, -44, 600, 8, 650, -44],
    ["hushroot", -118, -586, -100, -562, -118, -586],
    ["archive", 566, 112, 584, 135, 566, 112],
  ]) {
    console.log("location", name);
    await tp(x, z);
    await capture(name, cx, cz, tx, tz);
    report.checks[name] = await snap();
  }
  fs.writeFileSync(
    `${verificationDir}/browser-partial.json`,
    JSON.stringify(report, null, 2),
  );
  // Dialogue is reached by actual F, objectives by actual F at world locations.
  for (const [npc, quest, side, locations] of [
    [
      "vesna",
      "rain-names",
      "dry-pages",
      [
        [-46, -435],
        [48, -542],
        [-48, -650],
        [-118, -586],
      ],
    ],
    [
      "ilyan",
      "quiet-shore",
      "grounded",
      [
        [510, -80],
        [566, 112],
        [650, -44],
      ],
    ],
  ]) {
    let p = await page.evaluate((id) => {
      const a = window.__AR0XIA_RUNTIME__.app,
        d = a.livingWorld.actors.actors.find((x) => x.def.id === id);
      return { x: d.record.x, z: d.record.z };
    }, npc);
    await tp(p.x, p.z + 1.5);
    await key("f");
    const dialogue = await page.evaluate(
      () => window.__AR0XIA_RUNTIME__.app.rpg.service.dialogue.current,
    );
    if (dialogue?.id !== npc)
      throw Error(
        "F did not open regional dialogue: " +
          npc +
          " " +
          JSON.stringify(dialogue),
      );
    await page
      .getByRole("button", {
        name:
          npc === "vesna"
            ? "I will trace the warning."
            : "Let us recover the station’s last record.",
        exact: true,
      })
      .click();
    await key("f");
    await page
      .getByRole("button", {
        name:
          npc === "vesna"
            ? "I can search Hushroot for your dry pages."
            : "I will steady the lamps first.",
        exact: true,
      })
      .click();
    for (const [x, z] of locations) {
      await tp(x, z + 1);
      await key("f");
    }
    p = await page.evaluate((id) => {
      const d = window.__AR0XIA_RUNTIME__.app.livingWorld.actors.actors.find(
        (x) => x.def.id === id,
      );
      return { x: d.record.x, z: d.record.z };
    }, npc);
    await tp(p.x, p.z + 1.5);
    await key("f");
    await page
      .getByRole("button", {
        name:
          npc === "vesna"
            ? "Here is the bell’s account."
            : "Here is the shore’s account.",
        exact: true,
      })
      .click();
    await key("f");
    await page
      .getByRole("button", {
        name:
          npc === "vesna"
            ? "I found the dry case."
            : "The grounding key is reset.",
        exact: true,
      })
      .click();
    report.checks[quest] = await page.evaluate(
      ([q, s]) => {
        const a = window.__AR0XIA_RUNTIME__.app;
        return {
          story: a.rpg.service.quests.get(q),
          side: a.rpg.service.quests.get(s),
          xp: a.rpg.service.state.xp,
        };
      },
      [quest, side],
    );
    fs.writeFileSync(
      `${verificationDir}/browser-partial.json`,
      JSON.stringify(report, null, 2),
    );
    console.log(quest, JSON.stringify(report.checks[quest]));
    report.checks[quest].mechanism = await page.evaluate((npc) => {
      const a = window.__AR0XIA_RUNTIME__.app;
      const found = [];
      a.rendererService.scene.traverse((n) => {
        if (n.name.startsWith(npc === "vesna" ? "channel:" : "key:"))
          found.push({
            name: n.name,
            visible: n.visible,
            rotation: n.rotation.y,
          });
      });
      return {
        found,
        notes: a.rpg.service.state.inventory.filter(
          (i) => i.id === "nacre-case" || i.id === "tide-record",
        ),
      };
    }, npc);
    if (
      !report.checks[quest].mechanism.found.length ||
      report.checks[quest].mechanism.found.some((n) =>
        npc === "vesna"
          ? !n.visible
          : Math.abs(n.rotation - Math.PI / 2) > 0.01,
      )
    )
      throw Error("Mechanism did not change the rendered world");
    if (
      report.checks[quest].story.status !== "completed" ||
      report.checks[quest].side.status !== "completed"
    )
      throw Error("Quest incomplete " + quest);
  }
  // One central weather engine, with actual regional haze/wind/ambient mix effects.
  report.checks.atmosphere = [];
  for (const [x, z] of [
    [20, 12],
    [-40, -435],
    [440, 28],
  ]) {
    await tp(x, z);
    await step(20);
    report.checks.atmosphere.push(
      await page.evaluate(() => {
        const a = window.__AR0XIA_RUNTIME__.app;
        return {
          region: a.regionalWorld.getDiagnostics().activeRegion,
          haze: a.environmentScene.lightingSystem.uHazeDensity.value,
          wind: a.regionalWorld.wind.value,
          audio: a.livingWorld.ambience.weights,
        };
      }),
    );
  }
  await page.evaluate(() => {
    const a = window.__AR0XIA_RUNTIME__.app;
    a.livingWorld.clock.setHour(22);
    a.livingWorld.selectWeather("rain");
  });
  await step(1200);
  await capture("coastal-night-cloudy", 464, 62, 440, 28, 10);
  report.checks.storm = await page.evaluate(() => {
    const a = window.__AR0XIA_RUNTIME__.app;
    return {
      target: a.livingWorld.weather.target,
      rain: a.livingWorld.weather.current.rain,
      hour: a.livingWorld.clock.hour,
    };
  });
  if (report.checks.storm.rain !== 0 || report.checks.storm.target !== "cloudy")
    throw Error("Legacy rain request must normalize to dry cloudy weather");
  await page.evaluate(() => {
    const a = window.__AR0XIA_RUNTIME__.app;
    a.livingWorld.clock.setHour(12);
    a.livingWorld.selectWeather("clear");
  });
  await step(1200);
  await page.keyboard.press("y");
  await page
    .getByRole("button", { name: "Entire waterline", exact: true })
    .click();
  await page.screenshot({ path: `${verificationDir}/world-map.png` });
  report.checks.map = await page.locator(".rpg-map").getAttribute("viewBox");
  await page.keyboard.press("Escape");
  await page.evaluate(async () => {
    const a = window.__AR0XIA_RUNTIME__.app;
    a.rpg.checkpoint();
    await a.rpg.persistence.flush();
    await a.livingWorld.save();
  });
  report.checks.beforeReload = await snap();
  await page.reload();
  await require("./menu-test-entry.cjs").enterJourney(page);
  await page.waitForFunction(
    () => window.__AR0XIA_RUNTIME__?.app.state === "running",
    {},
    { timeout: 90000 },
  );
  await page.evaluate(() => window.__AR0XIA_RUNTIME__.app.pause());
  report.checks.afterReload = await snap();
  if (
    report.checks.afterReload.quests["quiet-shore"]?.status !== "completed" ||
    report.checks.afterReload.player.currX < 288
  )
    throw Error("Regional reload lost state");
  for (let i = 0; i < 8; i++) {
    await tp(-40, -435);
    await tp(650, -44);
    await tp(20, 12);
    await step(780);
    await page.evaluate(() => {
      window.gc?.();
      window.__AR0XIA_RUNTIME__.app.rendererService.renderFrame();
    });
    await page.waitForTimeout(30);
    report.checks["cycle" + i] = await snap();
  }
  const cycles = Object.entries(report.checks)
    .filter(([k]) => /^cycle/.test(k))
    .map(([, v]) => v);
  if (
    new Set(cycles.map((c) => c.assets.residentCount)).size !== 1 ||
    cycles.some((c) => c.regions.tiles !== 0 || c.regions.encounters !== 0)
  )
    throw Error("Region resources did not return to baseline");
  if (errors.length) throw Error(errors.join("\n"));
  report.checks.teardown = await page.evaluate(() => {
    const a = window.__AR0XIA_RUNTIME__.app;
    a.shutdown();
    return {
      assets: a.assetManager.getDiagnostics(),
      entities: a.world.entityCount,
    };
  });
  const cancelling = await browser.newPage();
  cancelling.on("pageerror", (e) => errors.push(String(e)));
  cancelling.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await cancelling.goto(
    process.env.M9_URL ||
      "http://127.0.0.1:5173/?backend=webgl2&preset=low&debug=0",
  );
  await require("./menu-test-entry.cjs").enterJourney(cancelling);
  await cancelling.waitForFunction(
    () => window.__AR0XIA_RUNTIME__?.app.state === "running",
    {},
    { timeout: 90000 },
  );
  await cancelling.evaluate(() => {
    const a = window.__AR0XIA_RUNTIME__.app;
    a.pause();
    a.rpg.ports.teleport(-40, -435);
    a.shutdown();
  });
  await cancelling.waitForTimeout(150);
  report.checks.pendingShutdown = await cancelling.evaluate(() =>
    window.__AR0XIA_RUNTIME__.app.assetManager.getDiagnostics(),
  );
  if (report.checks.pendingShutdown.residentCount !== 0 || errors.length)
    throw Error(
      "Shutdown during pending region source load failed " + errors.join(";"),
    );
  fs.writeFileSync(
    `${verificationDir}/browser.json`,
    JSON.stringify(report, null, 2),
  );
  await browser.close();
  console.log("M9 browser content/regression passed");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
