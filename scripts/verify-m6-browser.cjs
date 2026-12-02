// Optional tooling, not runtime dependencies. See docs/M6-verification/README.md.
const path = require('node:path');
const { createRequire } = require('node:module');
const toolRequire = process.env.AR0XIA_BROWSER_TOOLS
  ? createRequire(path.join(process.env.AR0XIA_BROWSER_TOOLS, 'package.json'))
  : require;
const { chromium } = toolRequire('playwright');
const binary = process.env.AR0XIA_SERVERLESS_CHROMIUM
  ? toolRequire('@sparticuz/chromium').default
  : null;
const fs = require('node:fs');
const root = path.join(process.cwd(), 'docs/M6-verification');
fs.mkdirSync(root, { recursive: true });
(async () => {
  const browser = await chromium.launch({
    executablePath: binary
      ? await binary.executablePath()
      : process.env.AR0XIA_CHROMIUM_EXECUTABLE,
    args: binary
      ? binary.args
      : ['--no-sandbox', '--enable-unsafe-swiftshader'],
    headless: true,
  });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  const errors = [],
    warnings = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
    if (m.type() === 'warning') warnings.push(m.text());
  });
  await page.goto(
    process.env.M6_PREVIEW_URL ||
      'http://127.0.0.1:5173/?backend=webgl2&debug=0&preset=low',
  );
  await require("./menu-test-entry.cjs").enterJourney(page);
  await page.waitForFunction(
    () =>
      window.__AR0XIA_DEV__ &&
      window.__AR0XIA_RUNTIME__.getSnapshot().lifecycleState === 'running',
    {},
    { timeout: 60000 },
  );
  await page.evaluate(async () => {
    await window.__AR0XIA_RUNTIME__.app.pause();
    window.__AR0XIA_DEV__.living.clock.speed = 0;
  });
  // Run real fixed/post world phases without expensive software rasterization between ticks.
  const step = async (n) =>
    page.evaluate((n) => {
      const app = window.__AR0XIA_RUNTIME__.app;
      for (let i = 0; i < n; i++) {
        app.inputManager.pollFrame();
        app.world.runPhase('fixedUpdate', 1 / 60, 0, i);
        app.eventBus.flush();
        app.world.runPhase('postUpdate', 1 / 60, 1, i);
        app.livingHud?.update(1 / 60, true);
      }
      app.rendererService.renderFrame();
    }, n);
  const view = async (pos, target) =>
    page.evaluate(
      ({ pos, target }) => {
        const app = window.__AR0XIA_RUNTIME__.app;
        app.thirdPersonCamera.setEnabled(false);
        const camera = app.rendererService.camera;
        camera.position.set(...pos);
        camera.lookAt(...target);
        camera.updateMatrixWorld();
      },
      { pos, target },
    );
  const capture = async (name) => {
    await page.evaluate(() =>
      window.__AR0XIA_RUNTIME__.app.rendererService.renderFrame(),
    );
    await page.screenshot({ path: `${root}/${name}.png`, timeout: 90000 });
  };
  const report = {
    revision: 'M6 final pass',
    backend: 'headless Chromium / SwiftShader WebGL2 / Low; not hardware FPS',
    checks: {},
  };
  await page.evaluate(() => {
    window.__AR0XIA_DEV__.teleport(72, 103);
    window.__AR0XIA_DEV__.living.clock.setHour(12);
  });
  for (let i = 0; i < 20; i++) {
    await step(2);
    await page.waitForTimeout(30);
  }
  await step(300);
  report.checks.hamlet = await page.evaluate(() =>
    window.__AR0XIA_DEV__.living.getDiagnostics(),
  );
  await view([66, 8, 113], [74, 4.3, 101]);
  await capture('01-hamlet-day');
  // Actual keyboard-driven greeting (game input adapter + event bus + DOM).
  await page.evaluate(() => {
    const d = window.__AR0XIA_DEV__,
      a = d.living.actors.actors.find((a) => a.def.id === 'mira').record;
    d.teleport(a.x + 1, a.z);
  });
  await step(1);
  await page.keyboard.down('f');
  await step(1);
  await page.keyboard.up('f');
  await step(1);
  report.checks.greeting = await page
    .locator('.ar0-npc-greeting')
    .textContent();
  await view([68, 6, 108], [72, 4.3, 102]);
  await capture('02-npc-greeting');
  // Player movement and combat remain real gameplay systems.
  const before = await page.evaluate(() => window.__AR0XIA_DEV__.player());
  await page.keyboard.down('w');
  await step(30);
  await page.keyboard.up('w');
  report.checks.playerMovement = {
    before,
    after: await page.evaluate(() => window.__AR0XIA_DEV__.player()),
  };
  await page.keyboard.down('j');
  await step(1);
  await page.keyboard.up('j');
  report.checks.attack = await page.evaluate(() =>
    window.__AR0XIA_DEV__.combat(),
  );
  await step(65);
  // Night settlement lighting and routine change.
  await page.evaluate(() => {
    const d = window.__AR0XIA_DEV__;
    d.teleport(72, 103);
    d.living.clock.setHour(0);
  });
  await step(1800);
  report.checks.night = await page.evaluate(() => ({
    state: window.__AR0XIA_DEV__.living.getDiagnostics(),
    sun: window.__AR0XIA_RUNTIME__.app.environmentScene.lightingSystem
      .directionalSunLight.intensity,
  }));
  await view([66, 8, 113], [74, 4.3, 101]);
  await capture('03-hamlet-night');
  await page.evaluate(() => {
    const d = window.__AR0XIA_DEV__;
    d.living.clock.setHour(17.5);
    d.living.selectWeather('clear');
  });
  await step(60);
  report.checks.eveningEvents = await page.evaluate(
    () => window.__AR0XIA_DEV__.living.events.records,
  );
  // Legacy storm requests must remain dry after the user-requested rain removal.
  await page.evaluate(() => {
    const d = window.__AR0XIA_DEV__;
    d.living.clock.setHour(12);
    d.living.selectWeather('heavy-rain');
  });
  await step(2400);
  report.checks.rain = await page.evaluate(() => ({
    state: window.__AR0XIA_DEV__.living.getDiagnostics(),
    visible: window.__AR0XIA_DEV__.living.precipitation.rain.visible,
    vertices:
      window.__AR0XIA_DEV__.living.precipitation.rain.geometry.drawRange.count,
    audio: window.__AR0XIA_DEV__.living.ambience.weights,
  }));
  await capture('04-dry-cloudy-weather');
  await page.evaluate(() => window.__AR0XIA_DEV__.living.selectWeather('fog'));
  await step(2400);
  await capture('05-fog');
  // Wildlife encounter and disturbance.
  await page.evaluate(() => {
    const d = window.__AR0XIA_DEV__;
    d.living.selectWeather('clear');
    d.living.clock.setHour(8);
    d.teleport(-30, 55);
  });
  await step(3600);
  report.checks.wildlife = await page.evaluate(() =>
    window.__AR0XIA_DEV__.living.getDiagnostics(),
  );
  await view([-17, 5.5, 74], [-8.5, 2.3, 65.5]);
  await capture('06-moonhart-habitat');
  await page.evaluate(() => {
    const d = window.__AR0XIA_DEV__;
    const deer = d.living.actors.actors.find(
      (a) => a.def.kind === 'deer',
    ).record;
    d.teleport(deer.x - 3, deer.z);
  });
  await step(12);
  await page.keyboard.down('j');
  await step(1);
  await page.keyboard.up('j');
  await step(1);
  report.checks.disturbed = await page.evaluate(() =>
    window.__AR0XIA_DEV__.living
      .getDiagnostics()
      .actors.filter((a) => a.state === 'fleeing' || a.state === 'reacting'),
  );
  report.checks.audioGraph = await page.evaluate(() => ({
    state: window.__AR0XIA_DEV__.living.ambience.ctx?.state,
    voices: window.__AR0XIA_DEV__.living.ambience.voices.size,
    bufferHandles: window.__AR0XIA_DEV__.living.ambience.buffers.length,
  }));
  await page.evaluate(() => window.__AR0XIA_DEV__.teleport(35, 27));
  await step(120);
  await view([28, 7, 32], [39, 4, 24]);
  await capture('07-skyfinch-flock');
  // Unload all living visuals and capsules, then re-enter.
  await page.evaluate(() => window.__AR0XIA_DEV__.teleport(-265, -265));
  await step(900);
  report.checks.unloaded = await page.evaluate(() =>
    window.__AR0XIA_DEV__.living.getDiagnostics(),
  );
  await page.evaluate(() => window.__AR0XIA_DEV__.teleport(72, 103));
  for (let i = 0; i < 20; i++) {
    await step(2);
    await page.waitForTimeout(30);
  }
  report.checks.reentered = await page.evaluate(() =>
    window.__AR0XIA_DEV__.living.getDiagnostics(),
  );
  // Save, reload same browser origin (real IndexedDB), then verify restored clock/weather/entities.
  await page.evaluate(async () => {
    const d = window.__AR0XIA_DEV__;
    d.living.clock.setHour(15.25);
    await d.living.save();
  });
  report.checks.saved = await page.evaluate(() =>
    window.__AR0XIA_DEV__.living.snapshot(),
  );
  await page.reload();
  await require("./menu-test-entry.cjs").enterJourney(page);
  await page.waitForFunction(
    () =>
      window.__AR0XIA_DEV__ &&
      window.__AR0XIA_RUNTIME__.getSnapshot().lifecycleState === 'running',
    {},
    { timeout: 60000 },
  );
  await page.evaluate(async () => {
    await window.__AR0XIA_RUNTIME__.app.pause();
  });
  report.checks.restored = await page.evaluate(() => ({
    save: window.__AR0XIA_DEV__.living.persistence.status,
    snapshot: window.__AR0XIA_DEV__.living.snapshot(),
  }));
  // High-preset CPU simulation probe: real game systems incl. player, combat enemies and living actors.
  await page.evaluate(() => {
    window.__AR0XIA_RUNTIME__.app.setGraphicsPreset('high');
    window.__AR0XIA_DEV__.teleport(72, 103);
  });
  for (let i = 0; i < 20; i++) {
    await step(2);
    await page.waitForTimeout(30);
  }
  const cpu = await page.evaluate(() => {
    const app = window.__AR0XIA_RUNTIME__.app,
      times = [];
    for (let i = 0; i < 180; i++) {
      app.world.runPhase('fixedUpdate', 1 / 60, 0, i);
      app.eventBus.flush();
      app.world.runPhase('postUpdate', 1 / 60, 1, i);
    }
    for (let i = 0; i < 600; i++) {
      const t = performance.now();
      app.world.runPhase('fixedUpdate', 1 / 60, 0, i);
      app.eventBus.flush();
      app.world.runPhase('postUpdate', 1 / 60, 1, i);
      times.push(performance.now() - t);
    }
    const mean = times.reduce((a, b) => a + b, 0) / times.length;
    times.sort((a, b) => a - b);
    return {
      scope:
        'High preset real browser world, player, 5 combat enemies, 24 living actors; fixed+postUpdate only, no render inside sample',
      samples: 600,
      meanMs: mean,
      p95Ms: times[570],
      maxMs: times[599],
      living: window.__AR0XIA_DEV__.living.getDiagnostics(),
      runtime: app.getRuntimeInspectionSnapshot(),
    };
  });
  report.checks.highCpu = cpu;
  report.errors = errors;
  report.warnings = warnings;
  fs.writeFileSync(
    `${root}/browser-results.json`,
    JSON.stringify(report, null, 2),
  );
  console.log(
    JSON.stringify(
      {
        errors,
        warnings,
        loaded: report.checks.hamlet.loadedVisuals,
        greeting: report.checks.greeting,
        rainVertices: report.checks.rain.vertices,
        unloaded: report.checks.unloaded.loadedVisuals,
        reentered: report.checks.reentered.loadedVisuals,
        restored: report.checks.restored.save,
      },
      null,
      2,
    ),
  );
  if (
    cpu.living.loadedVisuals !== 24 ||
    errors.length ||
    report.checks.hamlet.loadedVisuals !== 24 ||
    !report.checks.greeting.includes('Mira') ||
    report.checks.rain.visible ||
    report.checks.rain.vertices !== 0 ||
    report.checks.rain.audio.rain !== 0 ||
    report.checks.unloaded.loadedVisuals !== 0 ||
    report.checks.reentered.loadedVisuals !== 24 ||
    report.checks.restored.save !== 'restored' ||
    !report.checks.disturbed.length
  )
    throw Error('M6 browser assertion failed; inspect browser-results.json');
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
