/* Real GLB/render/socket and keyboard attack check in an isolated profile. */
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
const out = process.env.KATANA_VERIFICATION_DIR || "docs/katana-verification";
fs.mkdirSync(out, { recursive: true });
(async () => {
  let browser;
  const r = {
    environment: "Chromium WebGL2 / SwiftShader; not a hardware benchmark",
    errors: [],
    checks: [],
    requests: [],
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
      viewport: { width: 1280, height: 720 },
    });
    page.on("pageerror", (e) => r.errors.push(String(e)));
    page.on("console", (m) => {
      if (m.type() === "error") r.errors.push(m.text());
    });
    page.on("response", (response) => {
      if (/azure-dragon-katana\.glb/.test(response.url()))
        r.requests.push({ url: response.url(), status: response.status() });
    });
    await page.goto(
      process.env.KATANA_URL ||
        "http://127.0.0.1:4173/?backend=webgl2&preset=low&debug=0",
      { timeout: 90000 },
    );
    await require("./menu-test-entry.cjs").enterJourney(page);
    await page.evaluate(() => {
      const a = window.__AR0XIA_RUNTIME__.app;
      a.livingWorld.clock.setHour(12);
      a.livingWorld.clock.speed = 0;
      a.rpg.ports.teleport(-24, 52);
      a.thirdPersonCamera.snapToTarget(0.8, 0.2);
    });
    r.visual = await page.evaluate(() => {
      const a = window.__AR0XIA_RUNTIME__.app,
        attachment = a.weaponAttachment;
      const model = attachment.socketGroup.children[0],
        materials = new Set();
      let meshes = 0;
      model.traverse((n) => {
        if (n.isMesh) {
          meshes++;
          materials.add(n.material.name);
        }
      });
      return {
        model: model.name,
        socket: attachment.socketGroup.parent.name,
        meshes,
        materials: [...materials],
        fallback: !!attachment.socketGroup.getObjectByName(
          "ProceduralFallbackWeaponBlade",
        ),
        scale: model.scale.x,
        weaponName: a.playerCombatSystem.getTelemetry().equippedWeaponName,
      };
    });
    assert.equal(r.visual.socket, "HandR");
    assert.equal(r.visual.model, "EquippedWeapon_wpn:azure-dragon-katana");
    assert.equal(r.visual.meshes, 147);
    assert.equal(r.visual.materials.length, 11);
    assert.equal(r.visual.fallback, false);
    assert.equal(r.visual.weaponName, "Azure Dragon Katana");
    assert(r.requests.some((x) => x.status === 200));
    await page.waitForFunction(
      () =>
        window.__AR0XIA_RUNTIME__.app.environmentScene.lightingSystem
          .directionalSunLight.intensity > 1,
    );
    r.hud = await page.locator(".ar0-player-vitality-meta").evaluate((e) => {
      const name = e.querySelector(".ar0-player-weapon-tag"),
        hp = e.querySelector(".ar0-player-dodge-row");
      return {
        label: name.textContent,
        gap:
          hp.getBoundingClientRect().left - name.getBoundingClientRect().right,
      };
    });
    assert.equal(r.hud.label, "Azure Dragon Katana");
    assert(r.hud.gap >= 0);
    await page.screenshot({
      path: path.join(out, "01-katana-equipped.png"),
      animations: "disabled",
      timeout: 90000,
    });
    // Fixed scene camera is a verification fixture only, not a gameplay camera change.
    await page.evaluate(async () => {
      const a = window.__AR0XIA_RUNTIME__.app;
      await a.pause();
      a.thirdPersonCamera.setEnabled(false);
      const p = a.characterController.getTransformSnapshot(),
        c = a.rendererService.camera;
      c.position.set(p.currX + 1.4, p.currY + 1.4, p.currZ + 2.2);
      c.lookAt(p.currX, p.currY + 1.1, p.currZ);
      window._katanaAttacks = [];
      window._katanaOff = a.eventBus.on("combat:attack-started", (e) => {
        if (e.faction === "player") window._katanaAttacks.push(e.moveId);
      });
    });
    const step = async (n) =>
      page.evaluate((n) => {
        const a = window.__AR0XIA_RUNTIME__.app;
        for (let i = 0; i < n; i++) {
          a.inputManager.pollFrame();
          a.world.runPhase("preUpdate", 1 / 60, 0, i);
          a.world.runPhase("fixedUpdate", 1 / 60, 0, i);
          a.eventBus.flush();
          a.world.runPhase("postUpdate", 1 / 60, 1, i);
        }
      }, n);
    await page.keyboard.down("j");
    await step(14);
    await page.keyboard.up("j");
    await page.screenshot({
      path: path.join(out, "02-katana-light-attack.png"),
      animations: "disabled",
      timeout: 90000,
    });
    await step(70);
    await page.keyboard.down("k");
    await step(22);
    await page.keyboard.up("k");
    r.attacks = await page.evaluate(() => window._katanaAttacks);
    assert(r.attacks.includes("sword-light-1"));
    assert(r.attacks.includes("sword-heavy-cleave"));
    r.visibility = await page.evaluate(() => {
      const a = window.__AR0XIA_RUNTIME__.app;
      a.rpg.service.inventory.unequip("weapon");
      a.eventBus.flush();
      const unequipped = a.weaponAttachment.socketGroup.visible;
      a.rpg.service.inventory.equip("blade");
      a.eventBus.flush();
      return {
        unequipped,
        reequipped: a.weaponAttachment.socketGroup.visible,
        parent: a.weaponAttachment.socketGroup.parent.name,
        name: a.playerCombatSystem.getTelemetry().equippedWeaponName,
      };
    });
    assert.equal(r.visibility.unequipped, false);
    assert.equal(r.visibility.reequipped, true);
    assert.equal(r.visibility.parent, "HandR");
    r.checks.push(
      "Vendored GLB loads locally with HTTP 200; no procedural fallback",
      "Katana mounted to HandR with all 147 source meshes and 11 original PBR materials",
      "Real J/K keyboard light/heavy attacks use the unchanged sword move IDs",
      "Unequip/re-equip preserves the katana attachment and updates visibility",
    );
    r.shutdown = await page.evaluate(async () => {
      const a = window.__AR0XIA_RUNTIME__.app;
      window._katanaOff();
      delete window._katanaOff;
      await a.shutdown();
      return {
        assets: a.assetManager.getDiagnostics().residentCount,
        entities: a.world.entityCount,
      };
    });
    assert.equal(r.shutdown.assets, 0);
    assert.equal(r.shutdown.entities, 0);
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
