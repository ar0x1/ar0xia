/** Frozen camera render-cost fixture, not gameplay/hardware FPS.
 * Captured before at 7511b8d; the same fixture runs against the optimized build. */
const fs = require("node:fs"),
  { createRequire } = require("node:module"),
  tools = createRequire(
    require("node:path").join(
      process.env.AR0XIA_BROWSER_TOOLS || "/tmp/ar0xia-browser",
      "package.json",
    ),
  );
(async () => {
  const bin = tools("@sparticuz/chromium").default,
    b = await tools("playwright").chromium.launch({
      executablePath: await bin.executablePath(),
      args: bin.args,
      headless: true,
    });
  try {
    const p = await b.newPage({ viewport: { width: 960, height: 540 } });
    await p.goto(
      process.env.RENDERING_URL ||
        "http://127.0.0.1:4173/?backend=webgl2&preset=low&debug=0",
    );
    await require("./menu-test-entry.cjs").enterJourney(p);
    await p.evaluate(async () => {
      const a = window.__AR0XIA_RUNTIME__.app;
      a.livingWorld.clock.setHour(12);
      a.livingWorld.clock.speed = 0;
      await a.pause();
      a.rpg.ports.teleport(-24, 52);
      a.thirdPersonCamera.snapToTarget(0.8, 0.2);
    });
    const r = await p.evaluate(async () => {
      const a = window.__AR0XIA_RUNTIME__.app;
      for (let i = 0; i < 20; i++) await new Promise(requestAnimationFrame);
      const intervals = [];
      let t = performance.now();
      for (let i = 0; i < 30; i++) {
        await new Promise(requestAnimationFrame);
        let now = performance.now();
        intervals.push(now - t);
        t = now;
      }
      const meshes = [];
      a.rendererService.scene.traverse((n) => {
        if (n.isMesh) {
          const c = n.isInstancedMesh ? n.count : 1;
          meshes.push({
            name: n.name,
            triangles:
              ((n.geometry.index?.count ??
                n.geometry.attributes.position.count) /
                3) *
              c,
            count: c,
            draws: Array.isArray(n.material) ? n.material.length : 1,
          });
        }
      });
      return {
        renderer: a.rendererService.getDiagnostics(),
        intervals,
        largest: meshes.sort((a, b) => b.triangles - a.triangles).slice(0, 15),
        weapon: a.weaponAttachment.equippedWeapon.displayName,
      };
    });
    fs.mkdirSync("docs/rendering-optimization-verification", {
      recursive: true,
    });
    fs.writeFileSync(
      "docs/rendering-optimization-verification/" +
        (process.env.PERF_NAME || "after") +
        ".json",
      JSON.stringify(r, null, 2),
    );
    console.log(JSON.stringify(r, null, 2));
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
