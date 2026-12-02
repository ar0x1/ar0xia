/** Real humanoid pose regression: player forward is +Z, not camera-forward -Z. */
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  { createRequire } = require("node:module");
const tools = createRequire(
  path.join(
    process.env.AR0XIA_BROWSER_TOOLS || "/tmp/ar0xia-browser",
    "package.json",
  ),
);
const out =
  process.env.SWORD_VERIFICATION_DIR || "docs/sword-alignment-verification";
fs.mkdirSync(out, { recursive: true });
(async () => {
  let browser;
  const r = {
    environment: "Chromium WebGL2 / SwiftShader",
    errors: [],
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
    await p.goto("http://127.0.0.1:4173/?backend=webgl2&preset=low&debug=0", {
      timeout: 120000,
    });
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
    const pose = () =>
      p.evaluate(() => {
        const a = window.__AR0XIA_RUNTIME__.app,
          socket = a.weaponAttachment.socketGroup,
          model = socket.children[0],
          tf = a.characterController.getTransformSnapshot(),
          v = a.rendererService.camera.position.clone();
        model.updateWorldMatrix(true, true);
        const direction = v
            .set(0, 1, 0)
            .transformDirection(model.matrixWorld)
            .clone(),
          grip = v.set(0, 0, 0).applyMatrix4(model.matrixWorld).clone(),
          palm = socket.getWorldPosition(v).clone();
        let meshes = 0,
          maps = 0;
        model.traverse((n) => {
          if (n.isMesh) {
            meshes++;
            if (n.material.map?.image?.width) maps++;
          }
        });
        const rig = a.characterVisualRig,
          hand = rig.findBoneByName("J_Bip_R_Hand");
        const handLocal = model.matrixWorld
          .clone()
          .premultiply(hand.matrixWorld.clone().invert());
        const palmWidthDot = v.set(0, 1, 0).transformDirection(handLocal).x;
        const fingerPoseError = Math.max(
          ...rig.swordGrip.joints.map((j) =>
            j.bone.quaternion.angleTo(j.target),
          ),
        );
        const upper = rig.findBoneByName("J_Bip_R_UpperArm"),
          lower = rig.findBoneByName("J_Bip_R_LowerArm");
        const arm = lower
          .getWorldPosition(v.clone())
          .sub(upper.getWorldPosition(v.clone()));
        return {
          elbowDrop: -arm.y,
          shoulderElevationRad: Math.acos(-arm.y / arm.length()),
          palmWidthDot,
          fingerPoseError,
          state: a.characterController.getStateSnapshot().state,
          clip: a.characterVisualRig.animationController.activeClipName,
          forwardDot:
            direction.x * Math.sin(tf.currYawRad) +
            direction.z * Math.cos(tf.currYawRad),
          direction: direction.toArray(),
          gripErrorM: grip.distanceTo(palm),
          meshes,
          maps,
          parent: socket.parent.name,
          model: model.name,
        };
      });
    r.idle = await pose();
    assert(
      r.idle.forwardDot > 0.5,
      "Blade must point in front of +Z-facing character in idle",
    );
    assert(r.idle.gripErrorM < 1e-6);
    assert.equal(r.idle.maps, 5);
    assert.equal(r.idle.parent, "HandR");
    await p.evaluate(() => {
      const a = window.__AR0XIA_RUNTIME__.app,
        tf = a.characterController.getTransformSnapshot(),
        c = a.rendererService.camera,
        yaw = tf.currYawRad;
      a.thirdPersonCamera.setEnabled(false);
      const fx = Math.sin(yaw),
        fz = Math.cos(yaw),
        rx = Math.cos(yaw),
        rz = -Math.sin(yaw);
      c.position.set(
        tf.currX - rx * 2.1 + fx * 2.2,
        tf.currY + 1.65,
        tf.currZ - rz * 2.1 + fz * 2.2,
      );
      c.lookAt(tf.currX + fx * 0.25, tf.currY + 0.9, tf.currZ + fz * 0.25);
    });
    await p.screenshot({
      path: path.join(out, "01-forward-idle.png"),
      timeout: 120000,
    });
    await p.evaluate(() => {
      window._swordAlignmentAttacks = [];
      window._swordAlignmentOff = window.__AR0XIA_RUNTIME__.app.eventBus.on(
        "combat:attack-started",
        (e) => {
          if (e.faction === "player")
            window._swordAlignmentAttacks.push(e.moveId);
        },
      );
    });
    await p.keyboard.down("j");
    await step(14);
    await p.keyboard.up("j");
    r.attack = await pose();
    assert(r.attack.gripErrorM < 1e-6);
    assert(r.attack.palmWidthDot > 0.999);
    assert(
      r.attack.fingerPoseError < 0.001,
      "actual attack retains the fitted finger grip",
    );
    assert.equal(r.attack.maps, 5);
    await p.screenshot({
      path: path.join(out, "02-forward-attack.png"),
      timeout: 120000,
    });
    await step(70);
    r.returnedIdle = await pose();
    assert(r.returnedIdle.forwardDot > 0.5);
    assert(r.returnedIdle.gripErrorM < 1e-6);
    r.attacks = await p.evaluate(() => window._swordAlignmentAttacks);
    assert(r.attacks.includes("sword-light-1"));
    // Exercise the real input/controller path too, not just manually sampled clips.
    r.keyboardLocomotion = [];
    await p.keyboard.down("w");
    await step(45);
    r.keyboardLocomotion.push(await pose());
    assert(["walk", "run", "sprint"].includes(r.keyboardLocomotion[0].state));
    await p.keyboard.down("c");
    await step(45);
    r.keyboardLocomotion.push(await pose());
    assert.equal(r.keyboardLocomotion[1].state, "crouch-walk");
    await p.keyboard.up("w");
    await p.keyboard.up("c");
    await step(45);
    for (const sample of r.keyboardLocomotion) {
      assert(sample.elbowDrop > 0.18);
      assert(sample.shoulderElevationRad < 0.6);
      assert(sample.palmWidthDot > 0.999);
      assert(sample.fingerPoseError < 0.001);
    }
    r.shutdown = await p.evaluate(async () => {
      const a = window.__AR0XIA_RUNTIME__.app;
      window._swordAlignmentOff();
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
