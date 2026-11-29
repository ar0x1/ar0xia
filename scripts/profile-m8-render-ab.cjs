// Paired software completed-render experiment, same scene/materials/camera. No hardware GPU claim.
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
    args: bin.args,
    headless: true,
  });
  const page = await browser.newPage({ viewport: { width: 960, height: 600 } }),
    errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto("http://127.0.0.1:5173/?backend=webgl2&preset=low&debug=0");
  await require("./menu-test-entry.cjs").enterJourney(page);
  await page.waitForFunction(
    () => window.__AR0XIA_RUNTIME__?.app.state === "running",
    {},
    { timeout: 90000 },
  );
  await page.evaluate(() => window.__AR0XIA_RUNTIME__.app.pause());
  const fixtures = [];
  for (const preset of ["low", "high"]) {
    const fixture = await page.evaluate(async (preset) => {
      const a = window.__AR0XIA_RUNTIME__.app;
      a.setGraphicsPreset(preset);
      a.livingWorld.clock.setHour(12);
      window.__AR0XIA_DEV__.teleport(12, 20);
      a.thirdPersonCamera.setEnabled(false);
      for (let i = 0; i < 60; i++) {
        a.inputManager.pollFrame();
        a.world.runPhase("fixedUpdate", 1 / 60, 0, i);
        a.eventBus.flush();
        a.world.runPhase("postUpdate", 1 / 60, 1, i);
      }
      const y = a.environmentScene.heightfield.sampleHeight(12, 20),
        c = a.rendererService.camera;
      c.position.set(18, y + 4, 29);
      c.lookAt(12, y + 1, 10);
      c.updateMatrixWorld();
      const v = a.environmentScene.vegetationSystem,
        m = v.grassMesh,
        b = v.grassBuffer,
        gl = a.rendererService.rawRenderer.backend.getContext(),
        rows = [];
      for (const mode of ["full-prefix", "compact", "compact", "full-prefix"]) {
        if (mode === "full-prefix") {
          m.instanceMatrix.array.set(b.matrices);
          if (m.instanceColor) m.instanceColor.array.set(b.colors);
          m.count = v.requestedGrassCount;
          m.instanceMatrix.needsUpdate = true;
          if (m.instanceColor) m.instanceColor.needsUpdate = true;
          m.computeBoundingSphere();
        } else {
          b.lastX = Infinity;
          v.updateFocus(c.position.x, c.position.z);
        }
        for (let warm = 0; warm < 3; warm++) {
          a.rendererService.renderFrame();
          gl.finish();
        }
        const samples = [];
        for (let i = 0; i < 8; i++) {
          const t = performance.now();
          a.rendererService.renderFrame();
          gl.finish();
          samples.push(performance.now() - t);
        }
        rows.push({
          mode,
          instances: m.count,
          triangles: a.rendererService.getDiagnostics().triangles,
          drawCalls: a.rendererService.getDiagnostics().drawCalls,
          meanCompletedRenderMs:
            samples.reduce((a, b) => a + b, 0) / samples.length,
          samplesMs: samples,
        });
      }
      return { preset, rows, cpuSourceCacheBytes: b.sourceBytes };
    }, preset);
    fixtures.push(fixture);
    console.log(
      preset,
      fixture.rows.map((r) => ({
        mode: r.mode,
        tri: r.triangles,
        ms: r.meanCompletedRenderMs,
      })),
    );
  }
  fs.writeFileSync(
    "docs/M8-verification/render-ab.json",
    JSON.stringify(
      {
        scope:
          "Warm ABBA software render + gl.finish completion; same paused scene, canonical fade, no simulation, no hardware GPU timer/FPS assertion",
        fixtures,
        errors,
      },
      null,
      2,
    ),
  );
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
