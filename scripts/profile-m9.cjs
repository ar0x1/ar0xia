// Optional Playwright; same fixture before/after. Not an advertised hardware benchmark.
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
  binary = tools("@sparticuz/chromium").default;
(async () => {
  const browser = await chromium.launch({
    executablePath: await binary.executablePath(),
    args: [...binary.args, "--enable-precise-memory-info"],
    headless: true,
  });
  const page = await browser.newPage({ viewport: { width: 960, height: 600 } }),
    errors = [],
    warnings = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
    if (m.type() === "warning") warnings.push(m.text());
  });
  const start = Date.now();
  await page.goto(
    process.env.M9_URL ||
      "http://127.0.0.1:5173/?backend=webgl2&preset=low&debug=0",
  );
  await require("./menu-test-entry.cjs").enterJourney(page);
  await page.waitForFunction(
    () => window.__AR0XIA_RUNTIME__?.getSnapshot().lifecycleState === "running",
    {},
    { timeout: 90000 },
  );
  const bootWallMs = Date.now() - start;
  await page.evaluate(async () => {
    const a = window.__AR0XIA_RUNTIME__.app;
    await a.pause();
    a.livingWorld.clock.speed = 0;
    a.livingWorld.clock.setHour(12);
  });
  const result = {
    label: process.env.M9_LABEL || "expanded",
    environment:
      "headless Chromium / SwiftShader WebGL2 / 960x600 CSS / DPR 1; NOT client GPU hardware",
    bootWallMs,
    fixtures: [],
  };
  for (const preset of ["low", "high"])
    for (const [name, x, z] of [
      ["hamlet", 74, 102],
      ["grassland", 12, 20],
      ["loomrest", -40, -435],
      ["bell", -48, -650],
      ["driftglass", 440, 28],
      ["meridian", 650, -44],
    ]) {
      console.log("fixture", preset, name);
      await page.evaluate(
        async ({ preset, x, z }) => {
          const a = window.__AR0XIA_RUNTIME__.app;
          a.setGraphicsPreset(preset);
          window.__AR0XIA_DEV__.teleport(x, z);
          a.thirdPersonCamera.setEnabled(false);
          const y = a.environmentScene.heightfield.sampleHeight(x, z),
            c = a.rendererService.camera;
          c.position.set(x + 6, y + 4, z + 9);
          c.lookAt(x, y + 1, z - 10);
          c.updateMatrixWorld();
          for (let i = 0; i < 120; i++) {
            a.inputManager.pollFrame();
            a.world.runPhase("fixedUpdate", 1 / 60, 0, i);
            a.eventBus.flush();
            a.world.runPhase("postUpdate", 1 / 60, 1, i);
          }
          a.rendererService.renderFrame();
        },
        { preset, x, z },
      );
      await page.waitForTimeout(300);
      const data = await page.evaluate(async () => {
        const a = window.__AR0XIA_RUNTIME__.app;
        const totals = {},
          originals = [];
        for (const phase of [
          "preUpdate",
          "fixedUpdate",
          "postUpdate",
          "render",
        ])
          for (const sys of a.world.systemsByPhase[phase]) {
            const original = sys.execute;
            originals.push([sys, original]);
            sys.execute = function (...args) {
              const t = performance.now();
              const out = original.apply(this, args);
              const entry =
                totals[sys.id] || (totals[sys.id] = { ms: 0, calls: 0 });
              entry.ms += performance.now() - t;
              entry.calls++;
              return out;
            };
          }
        const renders = [];
        const originalRender = a.rendererService.renderFrame;
        a.rendererService.renderFrame = function () {
          const t = performance.now();
          originalRender.call(this);
          renders.push(performance.now() - t);
        };
        await a.resume();
        const stamps = await new Promise((resolve) => {
          const stamps = [];
          const tick = (t) => {
            stamps.push(t);
            if (stamps.length === 25) resolve(stamps);
            else requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        });
        await a.pause();
        for (const [sys, fn] of originals) sys.execute = fn;
        a.rendererService.renderFrame = originalRender;
        const delta = stamps.slice(1).map((t, i) => t - stamps[i]),
          mean = delta.reduce((a, b) => a + b, 0) / delta.length;
        delta.sort((a, b) => a - b);
        let objects = 0,
          meshes = 0,
          skinned = 0,
          geometryBytes = 0,
          textureBytes = 0;
        const geometries = new Set(),
          textures = new Set();
        a.rendererService.scene.traverse((o) => {
          objects++;
          if (o.isMesh) {
            meshes++;
            if (o.isSkinnedMesh) skinned++;
            if (!geometries.has(o.geometry)) {
              geometries.add(o.geometry);
              for (const attr of Object.values(o.geometry.attributes))
                geometryBytes += attr.array?.byteLength || 0;
              geometryBytes += o.geometry.index?.array.byteLength || 0;
            }
            for (const mat of Array.isArray(o.material)
              ? o.material
              : [o.material])
              for (const v of Object.values(mat)) {
                if (v?.isTexture && !textures.has(v)) {
                  textures.add(v);
                  const image = v.image;
                  if (image?.data) textureBytes += image.data.byteLength;
                }
              }
          }
        });
        return {
          frames: delta.length,
          averageFps: 1000 / mean,
          meanFrameMs: mean,
          p95FrameMs: delta[Math.floor(delta.length * 0.95)],
          renderSubmissionMeanMs:
            renders.reduce((a, b) => a + b, 0) / renders.length,
          systems: totals,
          renderer: {
            ...a.rendererService.getDiagnostics(),
            viewport: { ...a.rendererService.viewport },
          },
          regions: a.regionalWorld.getDiagnostics(),
          physicsColliders: a.physicsWorld.colliderCount,
          objects,
          meshes,
          skinnedMeshes: skinned,
          geometryAttributeBytes: geometryBytes,
          cpuTextureDataBytes: textureBytes,
          heap: performance.memory
            ? {
                used: performance.memory.usedJSHeapSize,
                total: performance.memory.totalJSHeapSize,
              }
            : null,
          assets: a.assetManager.getDiagnostics(),
          living: a.livingWorld.getDiagnostics(),
          activeMixers:
            1 +
            a.enemySystem.instances.filter((e) => e.animCtrl).length +
            a.regionalWorld
              .getEnemySystems()
              .reduce(
                (n, s) =>
                  n +
                  s.instances.filter((e) => e.animCtrl && e.rootGroup.visible)
                    .length,
                0,
              ) +
            a.livingWorld.actors.actors.filter(
              (e) => e.visual && e.tier !== "inactive",
            ).length,
          resourceTiming: performance
            .getEntriesByType("resource")
            .filter((e) => /glb|wasm/.test(e.name))
            .map((e) => ({
              name: e.name.split("/").pop(),
              durationMs: e.duration,
              transferSize: e.transferSize,
            })),
          gpuTime:
            "unavailable: no timestamp query instrumentation; render submission is not GPU time",
        };
      });
      result.fixtures.push({ preset, name, ...data });
      await page.evaluate(() =>
        window.__AR0XIA_RUNTIME__.app.rendererService.renderFrame(),
      );
      await page.screenshot({
        path: `docs/M9-verification/${result.label}-${preset}-${name}.png`,
        timeout: 90000,
      });
    }
  result.errors = errors;
  result.warnings = warnings;
  fs.writeFileSync(
    `docs/M9-verification/${result.label}.json`,
    JSON.stringify(result, null, 2),
  );
  console.log(
    JSON.stringify(
      result.fixtures.map((f) => ({
        preset: f.preset,
        name: f.name,
        fps: f.averageFps,
        draw: f.renderer.drawCalls,
        triangles: f.renderer.triangles,
        geometryBytes: f.geometryAttributeBytes,
        systems: f.systems,
      })),
    ),
  );
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
