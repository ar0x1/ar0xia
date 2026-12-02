/** Production browser: real texture decode, grip/attacks, LOD streaming and cleanup.
 * Uses software WebGL2 here; never a hardware/mobile/FPS certification. */
const fs = require("node:fs"),
  assert = require("node:assert/strict"),
  path = require("node:path"),
  { createRequire } = require("node:module");
const tools = createRequire(
  path.join(
    process.env.AR0XIA_BROWSER_TOOLS || "/tmp/ar0xia-browser",
    "package.json",
  ),
);
const out = "docs/rendering-optimization-verification";
fs.mkdirSync(out, { recursive: true });
(async () => {
  let browser;
  const r = {
    environment: "Chromium WebGL2 / SwiftShader; not hardware FPS",
    errors: [],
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
    const p = await browser.newPage({ viewport: { width: 1100, height: 700 } });
    p.on("pageerror", (e) => r.errors.push(String(e)));
    p.on("console", (m) => {
      if (m.type() === "error") r.errors.push(m.text());
    });
    p.on("response", (res) => {
      if (
        /(dark-night-samurai|scenery-kit|azure-dragon-katana)\.glb/.test(
          res.url(),
        )
      )
        r.requests.push({ url: res.url(), status: res.status() });
    });
    await p.goto(
      process.env.RENDERING_URL ||
        "http://127.0.0.1:4173/?backend=webgl2&preset=low&debug=0",
      { timeout: 120000 },
    );
    await require("./menu-test-entry.cjs").enterJourney(p);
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
    await p.evaluate(async () => {
      const a = window.__AR0XIA_RUNTIME__.app;
      a.livingWorld.clock.setHour(12);
      a.livingWorld.clock.speed = 0;
      await a.pause();
      a.rpg.ports.teleport(-24, 52);
    });
    await step(45);
    await p.evaluate(() => {
      const a = window.__AR0XIA_RUNTIME__.app,
        p = a.characterController.getTransformSnapshot(),
        c = a.rendererService.camera;
      a.thirdPersonCamera.setEnabled(false);
      c.position.set(p.currX + 1.4, p.currY + 1.5, p.currZ + 2.5);
      c.lookAt(p.currX, p.currY + 1.1, p.currZ);
    });
    await p.screenshot({
      path: path.join(out, "01-samurai-grip.png"),
      timeout: 120000,
    });
    r.weapon = await p.evaluate(() => {
      const a = window.__AR0XIA_RUNTIME__.app,
        socket = a.weaponAttachment.socketGroup,
        model = socket.children[0],
        maps = [];
      let other = 0;
      model.traverse((n) => {
        if (n.isMesh) {
          const mats = Array.isArray(n.material) ? n.material : [n.material];
          for (const m of mats)
            maps.push({
              name: n.name,
              mapped: !!m.map,
              width: m.map?.image?.width,
              height: m.map?.image?.height,
              uri: m.map?.image?.src ?? null,
            });
        }
      });
      a.rendererService.scene.traverse((n) => {
        if (n.name.includes("EquippedWeapon_") && n !== model) other++;
      });
      return {
        name: model.name,
        parent: socket.parent.name,
        maps,
        other,
        fallback: !!model.getObjectByName("ProceduralFallbackWeaponBlade"),
        label: a.playerCombatSystem.getTelemetry().equippedWeaponName,
      };
    });
    assert.equal(r.weapon.name, "EquippedWeapon_wpn:dark-night-samurai");
    assert.equal(r.weapon.parent, "HandR");
    assert.equal(r.weapon.other, 0);
    assert.equal(r.weapon.fallback, false);
    assert.equal(r.weapon.maps.length, 5);
    assert(
      r.weapon.maps.every(
        (m) => m.mapped && m.width === 512 && m.height === 512,
      ),
    );
    assert.equal(r.weapon.label, "Dark Night Samurai");
    assert(!r.requests.some((x) => x.url.includes("azure")));
    await p.evaluate(() => {
      const a = window.__AR0XIA_RUNTIME__.app,
        s = a.weaponAttachment.socketGroup,
        c = a.rendererService.camera,
        center = c.position.clone().set(0, 0, 0.38).applyMatrix4(s.matrixWorld);
      c.position.copy(center).add(c.position.clone().set(0.85, 0.28, 1.1));
      c.lookAt(center);
    });
    await p.screenshot({
      path: path.join(out, "03-samurai-texture-detail.png"),
      timeout: 120000,
    });
    await p.evaluate(() => {
      const a = window.__AR0XIA_RUNTIME__.app;
      window._renderAttackIds = [];
      window._renderAttackOff = a.eventBus.on("combat:attack-started", (e) => {
        if (e.faction === "player") window._renderAttackIds.push(e.moveId);
      });
    });
    await p.keyboard.down("j");
    await step(14);
    await p.keyboard.up("j");
    await p.screenshot({
      path: path.join(out, "04-samurai-attack.png"),
      timeout: 120000,
    });
    await step(70);
    await p.keyboard.down("k");
    await step(22);
    await p.keyboard.up("k");
    r.attacks = await p.evaluate(() => window._renderAttackIds);
    assert(r.attacks.includes("sword-light-1"));
    assert(r.attacks.includes("sword-heavy-cleave"));
    await step(70);
    r.tree = await p.evaluate(() => {
      const a = window.__AR0XIA_RUNTIME__.app;
      let chosen = null,
        material = null;
      a.environmentScene.sceneryRoot.traverse((n) => {
        if (n.name === "ImportedScenery_broadleafA") {
          chosen = [...n.userData.placements].sort(
            (a, b) =>
              Math.hypot(a.x + 116, a.z - 84) - Math.hypot(b.x + 116, b.z - 84),
          )[0];
          material = n.material;
        }
      });
      const c = a.rendererService.camera;
      c.position.set(chosen.x + 7, chosen.y + 5, chosen.z + 11);
      c.lookAt(chosen.x, chosen.y + 4, chosen.z);
      return {
        placement: chosen,
        map: !!material.map,
        size: [material.map?.image?.width, material.map?.image?.height],
        emissive: material.emissive.getHex(),
        vertexColors: material.vertexColors,
      };
    });
    assert(r.tree.map);
    assert.deepEqual(r.tree.size, [192, 64]);
    assert.equal(r.tree.emissive, 0);
    assert(r.tree.vertexColors);
    await p.screenshot({
      path: path.join(out, "02-textured-trees.png"),
      timeout: 120000,
    });
    r.streaming = [];
    for (const [x, z] of [
      [-100, -460],
      [480, 40],
      [-24, 52],
    ]) {
      await p.evaluate(
        ({ x, z }) => window.__AR0XIA_RUNTIME__.app.rpg.ports.teleport(x, z),
        { x, z },
      );
      await step(30);
      r.streaming.push(
        await p.evaluate(() => {
          const a = window.__AR0XIA_RUNTIME__.app,
            p = a.characterController.getTransformSnapshot();
          a.environmentScene.sceneryKit.updateFocus(p.currX, p.currZ);
          return a.regionalWorld.getDiagnostics();
        }),
      );
    }
    assert(r.streaming.every((s) => s.errors.length === 0));
    assert(r.streaming[1].released > 0);
    r.lod = await p.evaluate(() => {
      const a = window.__AR0XIA_RUNTIME__.app,
        kit = a.environmentScene.sceneryKit,
        root = a.environmentScene.sceneryRoot;
      const count = () => {
        let trees = 0,
          details = 0,
          triangles = 0;
        root.traverse((n) => {
          if (n.isInstancedMesh && n.name.startsWith("ImportedScenery_")) {
            if (n.userData.kind === "tree") trees += n.count;
            else details += n.count;
            triangles += (n.count * n.geometry.index.count) / 3;
          }
        });
        return { trees, details, triangles };
      };
      kit.applyQuality(root, "low");
      kit.updateFocus(-24, 52);
      const low = count();
      kit.applyQuality(root, "ultra");
      kit.updateFocus(-24, 52);
      const ultra = count();
      kit.updateFocus(10000, 10000);
      const empty = count();
      kit.applyQuality(root, "low");
      kit.updateFocus(-24, 52);
      return { low, ultra, empty };
    });
    assert(r.lod.low.triangles < 100000);
    assert(r.lod.ultra.details > r.lod.low.details);
    assert.equal(r.lod.empty.triangles, 0);
    r.shutdown = await p.evaluate(async () => {
      const a = window.__AR0XIA_RUNTIME__.app;
      window._renderAttackOff();
      await a.shutdown();
      return {
        assets: a.assetManager.getDiagnostics().residentCount,
        entities: a.world.entityCount,
      };
    });
    assert.deepEqual(r.shutdown, { assets: 0, entities: 0 });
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
