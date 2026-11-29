/* Real textured Sasha rendering, input locomotion, combat and teardown checks. */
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
const out = process.env.SASHA_VERIFICATION_DIR || "docs/sasha-verification";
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
      if (/(azure-dragon-katana|sasha)\.glb/.test(response.url()))
        r.requests.push({ url: response.url(), status: response.status() });
    });
    await page.goto(
      process.env.SASHA_URL ||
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
    r.character = await page.evaluate(() => {
      const a = window.__AR0XIA_RUNTIME__.app,
        rig = a.characterVisualRig;
      let meshes = 0;
      const maps = {};
      rig.modelContainer.traverse((n) => {
        if (n.isSkinnedMesh && n.name.startsWith("Sasha_")) {
          meshes++;
          for (const m of [n.material].flat())
            if (m.map) {
              const canvas = document.createElement("canvas");
              canvas.width = 64;
              canvas.height = 64;
              const ctx = canvas.getContext("2d");
              ctx.drawImage(m.map.image, 0, 0, 64, 64);
              const p = ctx.getImageData(0, 0, 64, 64).data,
                colors = new Set();
              for (let i = 0; i < p.length; i += 4)
                colors.add(`${p[i]},${p[i + 1]},${p[i + 2]},${p[i + 3]}`);
              maps[m.name] = {
                width: m.map.image.width,
                height: m.map.image.height,
                alphaTest: m.alphaTest,
                uniqueSampleColors: colors.size,
              };
            }
        }
      });
      return {
        fallback: rig.isUsingFallbackPrototype,
        bones: rig.skeletonBoneCount,
        meshes,
        maps,
        clips: rig.animationController.getResolvedClipMap(),
        gaitSpeeds:
          rig.modelContainer.getObjectByName("Sasha").userData
            .locomotionReferenceMps,
      };
    });
    assert.equal(r.character.fallback, false);
    assert.equal(r.character.meshes, 4);
    assert.equal(r.character.bones, 140);
    for (const name of ["Body", "Face", "Jacket"]) {
      assert.equal(r.character.maps[name].width, 2048);
      assert(r.character.maps[name].uniqueSampleColors > 50);
    }
    assert(
      r.character.gaitSpeeds.walk > 0.5 &&
        r.character.gaitSpeeds.sprint > r.character.gaitSpeeds.run,
    );
    for (const state of [
      "idle",
      "walk",
      "run",
      "sprint",
      "jump",
      "fall",
      "land",
      "dodge",
    ])
      assert(r.character.clips[state]);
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
      path: path.join(out, "01-sasha-equipped.png"),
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
    await page.evaluate(() => {
      const a = window.__AR0XIA_RUNTIME__.app,
        g = a.characterVisualRig.rootGroup,
        c = a.rendererService.camera;
      c.position.copy(g.localToWorld(g.position.clone().set(0.35, 1.5, 1.25)));
      c.lookAt(g.position.clone().add(g.position.clone().set(0, 1.3, 0)));
    });
    await page.screenshot({
      path: path.join(out, "06-sasha-face-detail.png"),
      animations: "disabled",
      timeout: 90000,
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
    await page.evaluate(() => {
      const a = window.__AR0XIA_RUNTIME__.app,
        g = a.characterVisualRig.rootGroup,
        c = a.rendererService.camera;
      c.position.copy(g.localToWorld(g.position.clone().set(0.8, 1.35, 2.8)));
      c.lookAt(g.position.clone().add(g.position.clone().set(0, 0.95, 0)));
    });
    await page.screenshot({
      path: path.join(out, "03-sasha-textures.png"),
      animations: "disabled",
      timeout: 90000,
    });
    await page.keyboard.down("j");
    await step(14);
    await page.keyboard.up("j");
    await page.screenshot({
      path: path.join(out, "02-sasha-light-attack.png"),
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
    await step(75);
    r.overrideReturn = await page.evaluate(() => {
      const anim =
        window.__AR0XIA_RUNTIME__.app.characterVisualRig.animationController;
      return {
        active: anim.activeClipName,
        weights: anim.mixer._actions
          .filter((a) => /Attack/.test(a.getClip().name))
          .map((a) => ({
            name: a.getClip().name,
            weight: a.isScheduled() ? a.getEffectiveWeight() : 0,
            scheduled: a.isScheduled(),
          })),
      };
    });
    assert.equal(r.overrideReturn.active, "Idle");
    assert(r.overrideReturn.weights.every((a) => a.weight === 0));
    const recenter = () =>
      page.evaluate(() => {
        const a = window.__AR0XIA_RUNTIME__.app,
          p = a.characterController.getTransformSnapshot(),
          c = a.rendererService.camera;
        c.position.set(p.currX + 1.8, p.currY + 1.4, p.currZ + 3);
        c.lookAt(p.currX, p.currY + 0.9, p.currZ);
      });
    const record = (label) =>
      page.evaluate((label) => {
        const a = window.__AR0XIA_RUNTIME__.app,
          anim = a.characterVisualRig.animationController,
          p = a.characterController.getTransformSnapshot();
        return {
          label,
          state: anim.currentState,
          clip: anim.activeClipName,
          x: p.currX,
          y: p.currY,
          z: p.currZ,
        };
      }, label);
    r.movement = [];
    await page.keyboard.down("z");
    await page.keyboard.down("w");
    await step(30);
    r.movement.push(await record("walk"));
    await page.keyboard.up("z");
    await step(30);
    r.movement.push(await record("run"));
    await page.keyboard.down("Shift");
    await step(30);
    r.movement.push(await record("sprint"));
    await recenter();
    await page.screenshot({
      path: path.join(out, "04-sasha-sprint.png"),
      animations: "disabled",
      timeout: 90000,
    });
    await page.keyboard.up("Shift");
    await page.keyboard.down("Space");
    await step(9);
    r.movement.push(await record("jump"));
    await page.keyboard.up("Space");
    await page.keyboard.up("w");
    await recenter();
    await page.screenshot({
      path: path.join(out, "05-sasha-jump.png"),
      animations: "disabled",
      timeout: 90000,
    });
    await step(25);
    r.movement.push(await record("airborne"));
    await step(90);
    r.movement.push(await record("grounded"));
    for (const [label, clip] of [
      ["walk", "Walk"],
      ["run", "Run"],
      ["sprint", "Sprint"],
      ["grounded", "Idle"],
    ])
      assert.equal(r.movement.find((m) => m.label === label).clip, clip);
    assert(
      ["JumpStart", "Airborne"].includes(
        r.movement.find((m) => m.label === "jump").clip,
      ),
    );
    await page.keyboard.down("q");
    await step(10);
    r.dodge = await record("dodge");
    await page.keyboard.up("q");
    assert.equal(r.dodge.clip, "Dodge");
    await step(80);
    // Exercise every imported pose without changing gameplay timing or physics.
    r.poses = await page.evaluate(() => {
      const rig = window.__AR0XIA_RUNTIME__.app.characterVisualRig,
        anim = rig.animationController,
        result = [];
      const root = rig.modelContainer.children[0],
        mesh = root.getObjectByName("Sasha_Body"),
        v = mesh.position.clone();
      for (const name of [
        "Idle",
        "Walk",
        "Run",
        "Sprint",
        "JumpStart",
        "Airborne",
        "Land",
        "Dodge",
        "Attack1",
        "Attack2",
        "Attack3",
        "HeavyAttack",
        "HitReact",
        "Defeat",
      ]) {
        anim.mixer.stopAllAction();
        const action = anim.mixer._actions.find(
          (a) => a.getClip().name === name,
        );
        action.reset().play();
        let lo = Infinity,
          hi = -Infinity,
          nonfinite = 0;
        for (let f = 0; f < 12; f++) {
          action.time = (action.getClip().duration * f) / 12;
          anim.mixer.update(0);
          root.updateMatrixWorld(true);
          mesh.skeleton.update();
          for (
            let i = 0;
            i < mesh.geometry.attributes.position.count;
            i += 24
          ) {
            mesh.getVertexPosition(i, v);
            if (!Number.isFinite(v.lengthSq())) nonfinite++;
            lo = Math.min(lo, v.y);
            hi = Math.max(hi, v.y);
          }
        }
        result.push({ name, minY: lo, maxY: hi, nonfinite });
        action.stop();
      }
      anim.mixer.stopAllAction();
      anim.transitionTo("idle");
      return result;
    });
    assert(
      r.poses.every(
        (p) =>
          p.nonfinite === 0 &&
          p.maxY < 3.5 &&
          p.minY > (["JumpStart", "Airborne"].includes(p.name) ? -0.15 : -0.08),
      ),
    );
    r.checks.push(
      "All three embedded textures decoded with nonblank sampled color pixels; 4 character surfaces / 140 bones",
      "Real keyboard walk/run/sprint/jump/dodge and light/heavy attacks select the imported animation clips",
      "Completed attacks fade to zero weight and return to Idle; all sampled skinned poses remain finite",
    );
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
