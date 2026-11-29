/* Real rendered flower / compact quest HUD regression; isolated browser profile. */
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
  process.env.FLORA_VERIFICATION_DIR || "docs/flowers-tracker-verification";
fs.mkdirSync(out, { recursive: true });
(async () => {
  let browser;
  const r = {
    environment: "Chromium WebGL2 / SwiftShader; not a hardware benchmark",
    errors: [],
    checks: [],
    layouts: [],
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
    await page.goto(
      process.env.FLORA_URL ||
        "http://127.0.0.1:4173/?backend=webgl2&preset=low&debug=0",
      { timeout: 90000 },
    );
    await require("./menu-test-entry.cjs").enterJourney(page);
    await page.evaluate(() => {
      const a = window.__AR0XIA_RUNTIME__.app;
      a.livingWorld.clock.setHour(12);
      a.livingWorld.clock.speed = 0;
      a.livingWorld.weather.select("clear");
      a.livingWorld.weather.step(180);
      a.rpg.ports.teleport(-20, 36);
      a.thirdPersonCamera.snapToTarget(0, 0.24);
    });
    await page.waitForSelector(".rpg-tracker-summary");
    for (const [width, height] of [
      [960, 600],
      [1280, 720],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height });
      const layout = await page.locator(".rpg-tracker").evaluate((e) => {
        const rect = e.getBoundingClientRect(),
          objective = e.querySelector(".rpg-tracker-objective");
        return {
          viewport: innerWidth,
          width: rect.width,
          height: rect.height,
          right: rect.right,
          scrollWidth: document.documentElement.scrollWidth,
          objectiveWhiteSpace: getComputedStyle(objective).whiteSpace,
          text: e.innerText,
        };
      });
      assert(
        layout.height <= 56,
        "quest tracker should stay within two compact lines",
      );
      assert(layout.width <= 280);
      assert(layout.right <= width);
      assert(layout.scrollWidth <= width);
      assert.equal(layout.objectiveWhiteSpace, "nowrap");
      assert(!layout.text.includes("WAYFARER JOURNAL"));
      assert(!layout.text.includes("Survey route"));
      r.layouts.push(layout);
    }
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.screenshot({
      path: path.join(out, "01-compact-quest-meadow.png"),
      animations: "disabled",
      timeout: 90000,
    });
    await page.locator(".rpg-tracker-summary").click();
    await page.waitForSelector(".rpg-modal:not([hidden])");
    assert.equal(
      await page.locator(".rpg-modal .rpg-detail h2").innerText(),
      "A Signal Beneath the Chimes",
    );
    assert((await page.locator(".rpg-modal .rpg-objective").count()) > 0);
    await page.keyboard.press("Escape");
    await page.waitForSelector(".rpg-modal[hidden]", { state: "attached" });
    // Genuine map click creates a waypoint; clearing it must keep the compact HUD.
    await page.keyboard.press("y");
    await page.waitForSelector(".rpg-map");
    await page.locator(".rpg-map").click({ position: { x: 100, y: 80 } });
    await page.keyboard.press("Escape");
    await page.waitForSelector(".rpg-modal[hidden]", { state: "attached" });
    await page
      .getByRole("button", { name: "Clear waypoint", exact: true })
      .click();
    assert.equal(await page.locator(".rpg-tracker-clear").isVisible(), false);
    r.checks.push(
      "Two-line tracker <=280px wide / <=56px tall at desktop and portrait sizes; no banner/Survey route clutter",
      "Clicking compact tracker opens full correct quest details and all objectives",
      "Real map waypoint set/clear remains functional",
    );
    r.flowers = await page.evaluate(() => {
      const a = window.__AR0XIA_RUNTIME__.app,
        mesh = a.rendererService.scene.getObjectByName("InstancedWildflowers");
      const roots = mesh.geometry.getAttribute("flowerRoot"),
        petals = mesh.geometry.getAttribute("flowerPetal"),
        positions = mesh.geometry.getAttribute("position"),
        matrices = mesh.instanceMatrix.array;
      let maxRootError = 0,
        baseVertices = 0,
        petalVertices = 0;
      for (let i = 0; i < roots.count; i++)
        for (let n = 0; n < 3; n++)
          maxRootError = Math.max(
            maxRootError,
            Math.abs(roots.array[i * 3 + n] - matrices[i * 16 + 12 + n]),
          );
      for (let i = 0; i < petals.count; i++) {
        if (!petals.getX(i) && Math.abs(positions.getY(i)) < 1e-6)
          baseVertices++;
        if (petals.getX(i)) petalVertices++;
      }
      return {
        count: mesh.count,
        maxRootError,
        baseVertices,
        petalVertices,
        instancedRoots: roots.isInstancedBufferAttribute,
      };
    });
    assert(r.flowers.count > 0);
    assert.equal(r.flowers.maxRootError, 0);
    assert.equal(r.flowers.instancedRoots, true);
    assert(r.flowers.baseVertices > 0);
    assert(r.flowers.petalVertices > 0);
    // Authored forest flower patch at night, matching the reported conditions.
    await page.evaluate(() => {
      const a = window.__AR0XIA_RUNTIME__.app;
      a.livingWorld.clock.setHour(21);
      a.rpg.ports.teleport(-130, 105);
      a.thirdPersonCamera.snapToTarget(0.5, 0.25);
    });
    await page.waitForFunction(
      () =>
        window.__AR0XIA_RUNTIME__.app.environmentScene.lightingSystem
          .directionalSunLight.intensity === 0,
    );
    await page.screenshot({
      path: path.join(out, "02-rooted-forest-flowers.png"),
      animations: "disabled",
      timeout: 90000,
    });
    // Real quality switch changes the flower instance prefix, not root positions.
    await page.keyboard.press("Escape");
    await page.waitForSelector(".menu-pause");
    await page.getByRole("menuitem", { name: /Settings/ }).click();
    await page.waitForSelector(".menu-settings");
    await page.getByLabel("Quality preset").selectOption("medium");
    await page.locator(".menu-dialog .primary").click();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await page.waitForSelector(".rpg-tracker-summary");
    r.mediumFlowers = await page.evaluate(() => {
      const mesh =
        window.__AR0XIA_RUNTIME__.app.rendererService.scene.getObjectByName(
          "InstancedWildflowers",
        );
      const roots = mesh.geometry.getAttribute("flowerRoot");
      let maxError = 0;
      for (let i = 0; i < mesh.count; i++)
        for (let n = 0; n < 3; n++)
          maxError = Math.max(
            maxError,
            Math.abs(
              roots.array[i * 3 + n] -
                mesh.instanceMatrix.array[i * 16 + 12 + n],
            ),
          );
      return { count: mesh.count, maxError };
    });
    assert(r.mediumFlowers.count > r.flowers.count);
    assert.equal(r.mediumFlowers.maxError, 0);
    r.checks.push(
      "Flower shader compiles/renders without errors; all per-instance roots match terrain translations",
      "Visible rooted stems and distinct petal shading replace disconnected floating heads",
      "Low-to-Medium quality change retains matching flower roots",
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
