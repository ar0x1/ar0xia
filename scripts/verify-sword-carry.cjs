/** Clearance regression in character-local coordinates across full locomotion cycles. */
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
  process.env.SWORD_VERIFICATION_DIR || "docs/lowered-arm-verification";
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
    await p.evaluate(async () => {
      const a = window.__AR0XIA_RUNTIME__.app;
      a.livingWorld.clock.setHour(12);
      a.livingWorld.clock.speed = 0;
      await a.pause();
      a.rpg.ports.teleport(-24, 52);
      for (let i = 0; i < 45; i++) {
        a.inputManager.pollFrame();
        a.world.runPhase("preUpdate", 1 / 60, 0, i);
        a.world.runPhase("fixedUpdate", 1 / 60, 0, i);
        a.eventBus.flush();
        a.world.runPhase("postUpdate", 1 / 60, 1, i);
      }
      a.thirdPersonCamera.setEnabled(false);
    });
    r.cycles = await p.evaluate(() => {
      const a = window.__AR0XIA_RUNTIME__.app,
        rig = a.characterVisualRig,
        root = rig.rootGroup,
        tf = a.characterController.getTransformSnapshot(),
        grip = a.weaponAttachment.socketGroup,
        model = grip.children[0],
        v = a.rendererService.camera.position.clone(),
        tmp = v.clone(),
        result = [];
      for (const [state, speed] of [
        ["idle", 0],
        ["walk", 2.4],
        ["run", 5.8],
        ["sprint", 8.8],
        ["crouch-idle", 0],
        ["crouch-walk", 1.6],
      ]) {
        for (let i = 0; i < 45; i++)
          rig.syncTransformAndAnimation(
            tf.currX,
            tf.currY,
            tf.currZ,
            0,
            state,
            speed,
            true,
            1 / 60,
          );
        const sample = {
          state,
          frames: 120,
          minGripZ: Infinity,
          maxGripX: -Infinity,
          minBladeZ: Infinity,
          minCuttingBladeZ: Infinity,
          minElbowDrop: Infinity,
          maxShoulderElevationRad: 0,
          minElbowBendRad: Infinity,
          maxElbowBendRad: 0,
          maxBladeX: -Infinity,
          minBladeY: Infinity,
          maxGripError: 0,
          maxWristBendRad: 0,
          maxForearmRollRad: 0,
          maxMeasuredElbowTwistRad: 0,
          maxBladeVertical: 0,
          minForwardDot: 1,
          minPalmWidthDot: 1,
          maxPalmCenterError: 0,
          maxFingerPoseError: 0,
          fingerJoints: 0,
        };
        for (let frame = 0; frame < 120; frame++) {
          rig.syncTransformAndAnimation(
            tf.currX,
            tf.currY,
            tf.currZ,
            0,
            state,
            speed,
            true,
            1 / 60,
          );
          root.updateWorldMatrix(true, true);
          const inverse = root.matrixWorld.clone().invert(),
            m = model.matrixWorld.clone().premultiply(inverse);
          const pos = grip.getWorldPosition(v).applyMatrix4(inverse).clone();
          sample.minGripZ = Math.min(sample.minGripZ, pos.z);
          sample.maxGripX = Math.max(sample.maxGripX, pos.x);
          sample.maxForearmRollRad = Math.max(
            sample.maxForearmRollRad,
            rig.swordCarry.appliedForearmRollRad,
          );
          const hand = rig.findBoneByName("J_Bip_R_Hand");
          const lower = rig.findBoneByName("J_Bip_R_LowerArm");
          const palmMatrix = model.matrixWorld
            .clone()
            .premultiply(hand.matrixWorld.clone().invert());
          sample.minPalmWidthDot = Math.min(
            sample.minPalmWidthDot,
            tmp.set(0, 1, 0).transformDirection(palmMatrix).x,
          );
          sample.maxPalmCenterError = Math.max(
            sample.maxPalmCenterError,
            tmp
              .set(0, 0, 0)
              .applyMatrix4(palmMatrix)
              .distanceTo(v.set(0.008, 0.092, -0.025)),
          );
          sample.fingerJoints = rig.swordGrip.joints.length;
          for (const joint of rig.swordGrip.joints)
            sample.maxFingerPoseError = Math.max(
              sample.maxFingerPoseError,
              joint.bone.quaternion.angleTo(joint.target),
            );

          const upper = rig.findBoneByName("J_Bip_R_UpperArm");
          const shoulderP = upper
              .getWorldPosition(tmp.clone())
              .applyMatrix4(inverse),
            elbowP = lower.getWorldPosition(tmp.clone()).applyMatrix4(inverse),
            handP = hand.getWorldPosition(tmp.clone()).applyMatrix4(inverse),
            upperAxis = elbowP.clone().sub(shoulderP),
            lowerAxis = handP.clone().sub(elbowP);
          sample.minElbowDrop = Math.min(
            sample.minElbowDrop,
            shoulderP.y - elbowP.y,
          );
          sample.maxShoulderElevationRad = Math.max(
            sample.maxShoulderElevationRad,
            Math.acos(-upperAxis.y / upperAxis.length()),
          );
          const elbowBend = upperAxis.angleTo(lowerAxis);
          sample.minElbowBendRad = Math.min(sample.minElbowBendRad, elbowBend);
          sample.maxElbowBendRad = Math.max(sample.maxElbowBendRad, elbowBend);
          const bind = rig.swordCarry.bind[1];
          const delta = lower.quaternion
            .clone()
            .multiply(bind.clone().invert());
          const axis = hand.position.clone().applyQuaternion(bind).normalize();
          const projection = Math.abs(
            delta.x * axis.x + delta.y * axis.y + delta.z * axis.z,
          );
          sample.maxMeasuredElbowTwistRad = Math.max(
            sample.maxMeasuredElbowTwistRad,
            2 * Math.atan2(projection, Math.abs(delta.w)),
          );

          sample.maxWristBendRad = Math.max(
            sample.maxWristBendRad,
            hand.quaternion.angleTo(rig.swordCarry.bind[2]),
          );
          const modelGrip = tmp.set(0, 0, 0).applyMatrix4(m);
          sample.maxGripError = Math.max(
            sample.maxGripError,
            modelGrip.distanceTo(pos),
          );
          sample.maxBladeVertical = Math.max(
            sample.maxBladeVertical,
            Math.abs(v.set(0, 1, 0).transformDirection(m).y),
          );
          sample.minForwardDot = Math.min(
            sample.minForwardDot,
            v.set(0, 1, 0).transformDirection(m).z,
          );
          model.traverse((mesh) => {
            if (!mesh.isMesh) return;
            const modelInverse = model.matrixWorld.clone().invert(),
              matrix = mesh.matrixWorld.clone().premultiply(inverse),
              attr = mesh.geometry.attributes.position;
            for (let i = 0; i < attr.count; i += 3) {
              v.fromBufferAttribute(attr, i).applyMatrix4(matrix);
              // Pommel is behind the fist by design; classify the cutting blade
              // in model space rather than pulling the arm forward for its tail.
              tmp
                .fromBufferAttribute(attr, i)
                .applyMatrix4(mesh.matrixWorld)
                .applyMatrix4(modelInverse);
              if (tmp.y > 0.16)
                sample.minCuttingBladeZ = Math.min(
                  sample.minCuttingBladeZ,
                  v.z,
                );
              sample.minBladeZ = Math.min(sample.minBladeZ, v.z);
              sample.maxBladeX = Math.max(sample.maxBladeX, v.x);
              sample.minBladeY = Math.min(sample.minBladeY, v.y);
            }
          });
        }
        result.push(sample);
      }
      return result;
    });
    for (const s of r.cycles) {
      assert(
        s.minElbowDrop > 0.18,
        s.state + " elbow must sit below shoulder, not at shoulder height",
      );
      assert(
        s.maxShoulderElevationRad < 0.6,
        s.state + " shoulder must remain comfortably lowered",
      );
      assert(
        s.minElbowBendRad > 0.2 && s.maxElbowBendRad < 0.6,
        s.state + " elbow must have a modest bend",
      );
      assert(
        s.maxGripX < -0.24,
        s.state + " palm must remain outside right thigh",
      );
      assert(
        s.minCuttingBladeZ > 0.02,
        s.state +
          " cutting blade must remain forward of hips (pommel excluded)",
      );
      assert(
        s.maxBladeX < -0.08,
        s.state + " blade must not cross between the legs",
      );
      assert(s.minBladeY > 0.25, s.state + " blade must not drag along ground");
      assert(s.minForwardDot > 0.99);
      assert(
        s.minPalmWidthDot > 0.999,
        s.state + " hilt must cross palm width, not palm normal",
      );
      assert(
        s.maxPalmCenterError < 0.0001,
        s.state + " hilt must sit inside the curled fingers",
      );
      assert.equal(s.fingerJoints, 15);
      assert(
        s.maxFingerPoseError < 0.001,
        s.state + " fingers must retain fitted grip throughout mixer cycle",
      );
      assert(
        s.maxBladeVertical < 0.08,
        s.state + " sword should remain near-level",
      );
      assert(
        s.maxMeasuredElbowTwistRad < 0.01,
        s.state + " elbow must not axially twist",
      );
      assert(s.maxGripError < 1e-6);
      assert(s.maxForearmRollRad <= 1.2);
      assert(
        s.maxWristBendRad < 1e-5,
        s.state + " must preserve a neutral wrist",
      );
    }
    async function capture(state, speed, angle, name) {
      await p.evaluate(
        ({ state, speed, angle }) => {
          const a = window.__AR0XIA_RUNTIME__.app,
            tf = a.characterController.getTransformSnapshot(),
            rig = a.characterVisualRig;
          for (let i = 0; i < 45; i++)
            rig.syncTransformAndAnimation(
              tf.currX,
              tf.currY,
              tf.currZ,
              0,
              state,
              speed,
              true,
              1 / 60,
            );
          const c = a.rendererService.camera;
          c.position.set(
            tf.currX + (angle === "rear" ? -0.4 : -2.6),
            tf.currY + 1.55,
            tf.currZ + (angle === "rear" ? -3.2 : 1.3),
          );
          c.lookAt(tf.currX - 0.1, tf.currY + 0.95, tf.currZ + 0.25);
        },
        { state, speed, angle },
      );
      await p.screenshot({ path: path.join(out, name), timeout: 120000 });
    }
    await capture("idle", 0, "rear", "01-idle-rear.png");
    await capture("idle", 0, "side", "02-idle-side.png");
    await capture("walk", 2.4, "rear", "03-walk-rear.png");
    await capture("crouch-idle", 0, "rear", "04-crouch-rear.png");
    for (const [name, offset, hour] of [
      ["07-idle-front", [-0.1, 1.5, 2.5], 12],
      ["08-idle-profile", [-2.6, 1.45, 0], 12],
      ["09-idle-night-profile", [-2.6, 1.45, 0], 22],
    ]) {
      await p.evaluate(
        ({ offset, hour }) => {
          const a = window.__AR0XIA_RUNTIME__.app,
            tf = a.characterController.getTransformSnapshot(),
            rig = a.characterVisualRig;
          a.livingWorld.clock.setHour(hour);
          // Paused simulation does not apply lighting just from changing clock.
          a.livingWorld.updateMenuAtmosphere(0, tf.currX, tf.currY, tf.currZ);
          for (let i = 0; i < 60; i++)
            rig.syncTransformAndAnimation(
              tf.currX,
              tf.currY,
              tf.currZ,
              0,
              "idle",
              0,
              true,
              1 / 60,
            );
          const c = a.rendererService.camera;
          c.position.set(
            tf.currX + offset[0],
            tf.currY + offset[1],
            tf.currZ + offset[2],
          );
          c.lookAt(tf.currX - 0.1, tf.currY + 0.95, tf.currZ);
        },
        { offset, hour },
      );
      await p.screenshot({
        path: path.join(out, name + ".png"),
        timeout: 120000,
      });
    }
    await p.evaluate(() => {
      const a = window.__AR0XIA_RUNTIME__.app,
        tf = a.characterController.getTransformSnapshot();
      a.livingWorld.clock.setHour(12);
      a.livingWorld.updateMenuAtmosphere(0, tf.currX, tf.currY, tf.currZ);
    });
    // Close-up from both sides: wrist skin/cuff and hilt, not just blade direction.
    for (const [name, side] of [
      ["05-grip-closeup", -1],
      ["06-grip-other-side", 1],
    ]) {
      await p.evaluate((side) => {
        const a = window.__AR0XIA_RUNTIME__.app,
          rig = a.characterVisualRig,
          tf = a.characterController.getTransformSnapshot();
        for (let i = 0; i < 60; i++)
          rig.syncTransformAndAnimation(
            tf.currX,
            tf.currY,
            tf.currZ,
            0,
            "idle",
            0,
            true,
            1 / 60,
          );
        const c = a.rendererService.camera,
          center = a.weaponAttachment.socketGroup.getWorldPosition(
            c.position.clone(),
          );
        c.position
          .copy(center)
          .add(c.position.clone().set(side * 0.37, 0.12, 0.3));
        c.lookAt(center);
      }, side);
      await p.screenshot({
        path: path.join(out, name + ".png"),
        timeout: 120000,
      });
    }
    r.unarmed = await p.evaluate(() => {
      const a = window.__AR0XIA_RUNTIME__.app,
        rig = a.characterVisualRig,
        tf = a.characterController.getTransformSnapshot();
      rig.setSwordCarry(false);
      for (let i = 0; i < 90; i++)
        rig.syncTransformAndAnimation(
          tf.currX,
          tf.currY,
          tf.currZ,
          0,
          "idle",
          0,
          true,
          1 / 60,
        );
      return {
        weight: rig.swordGrip.weight,
        overridden: rig.swordGrip.overridden,
      };
    });
    assert(r.unarmed.weight < 0.001);
    assert.equal(r.unarmed.overridden, false);
    r.shutdown = await p.evaluate(async () => {
      const a = window.__AR0XIA_RUNTIME__.app;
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
