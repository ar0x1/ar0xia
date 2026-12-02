/* Production-browser rendering/input/streaming check in an isolated profile. */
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
  process.env.SCENERY_VERIFICATION_DIR || "docs/scenery-crouch-verification";
fs.mkdirSync(out, { recursive: true });
(async () => {
  let browser;
  const r = {
    environment: "Chromium WebGL2 / SwiftShader, not a hardware benchmark",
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
    const page = await browser.newPage({
      viewport: { width: 1280, height: 720 },
    });
    page.on("pageerror", (e) => r.errors.push(String(e)));
    page.on("console", (m) => {
      if (m.type() === "error") r.errors.push(m.text());
    });
    page.on("response", (response) => {
      if (/(scenery-kit|kawaii)\.glb/.test(response.url()))
        r.requests.push({ url: response.url(), status: response.status() });
    });
    await page.goto(
      process.env.SCENERY_URL ||
        "http://127.0.0.1:4173/?backend=webgl2&preset=low&debug=0",
      { timeout: 120000 },
    );
    await require("./menu-test-entry.cjs").enterJourney(page);
    await page.evaluate(async () => {
      const a = window.__AR0XIA_RUNTIME__.app;
      a.livingWorld.clock.setHour(12);
      a.livingWorld.clock.speed = 0;
      await a.pause();
      a.thirdPersonCamera.setEnabled(false);
    });
    const step = (n) =>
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
    const teleport = async (x, z, close = false) => {
      await page.evaluate(
        ({ x, z }) => window.__AR0XIA_RUNTIME__.app.rpg.ports.teleport(x, z),
        { x, z },
      );
      await step(30);
      await page.evaluate((close) => {
        const a = window.__AR0XIA_RUNTIME__.app,
          p = a.characterController.getTransformSnapshot(),
          c = a.rendererService.camera;
        c.position.set(
          p.currX + (close ? 2 : 16),
          p.currY + (close ? 1.25 : 9),
          p.currZ + (close ? 3 : 25),
        );
        c.lookAt(p.currX, p.currY + (close ? 0.8 : 2), p.currZ);
      }, close);
    };
    const capture = (name) =>
      page.screenshot({
        path: path.join(out, name),
        animations: "disabled",
        timeout: 120000,
      });
    await teleport(-116, 84);
    await capture("01-whisperwood-forest.png");
    r.scenery = await page.evaluate(() => {
      const a = window.__AR0XIA_RUNTIME__.app,
        variants = {},
        biomes = {},
        forbidden = [];
      let trees = 0,
        other = 0,
        rootErrors = 0;
      a.rendererService.scene.traverse((n) => {
        if (
          [
            "InstancedTreeTrunks",
            "InstancedTreeCanopies",
            "M4_RegionMultiSpeciesFlora",
            "InstancedStylizedRocks",
            "RegionalMeadowGrass",
          ].includes(n.name)
        )
          forbidden.push(n.name);
        if (n.isInstancedMesh && n.name.startsWith("ImportedScenery_")) {
          variants[n.name] = (variants[n.name] || 0) + n.count;
          for (const p of n.userData.placements) {
            biomes[p.biome] = (biomes[p.biome] || 0) + 1;
            if (
              p.y >
              a.environmentScene.heightfield.sampleHeight(p.x, p.z) + 0.001
            )
              rootErrors++;
          }
          if (n.userData.kind === "tree") trees += n.count;
          else other += n.count;
        }
      });
      return {
        variants,
        biomes,
        forbidden,
        trees,
        other,
        rootErrors,
        ford: !!a.rendererService.scene.getObjectByName("ImportedFordStones"),
      };
    });
    assert.deepEqual(r.scenery.forbidden, []);
    assert(r.scenery.trees > 0);
    assert(r.scenery.other > 0);
    assert.equal(r.scenery.rootErrors, 0);
    assert(r.scenery.ford);
    await teleport(-24, 52, true);
    await capture("02-kawaii-standing.png");
    await page.keyboard.down("c");
    await step(18);
    r.crouch = await page.evaluate(() => {
      const a = window.__AR0XIA_RUNTIME__.app,
        s = a.characterController.getStateSnapshot();
      return {
        state: s.state,
        crouched: s.crouched,
        clip: a.characterVisualRig.animationController.activeClipName,
        height:
          a.characterPhysics.halfHeight * 2 + a.characterPhysics.radius * 2,
        walkToggle: a.inputManager.state.walkModifierActive,
      };
    });
    assert.equal(r.crouch.state, "crouch-idle");
    assert.equal(r.crouch.clip, "CrouchIdle");
    assert.equal(r.crouch.crouched, true);
    assert.equal(r.crouch.walkToggle, false);
    assert(Math.abs(r.crouch.height - 1.2) < 0.001);
    await capture("03-kawaii-crouching.png");
    await page.keyboard.down("w");
    await page.keyboard.down("Shift");
    await step(25);
    r.moving = await page.evaluate(() => {
      const a = window.__AR0XIA_RUNTIME__.app,
        s = a.characterController.getStateSnapshot();
      return {
        state: s.state,
        speed: s.planarSpeedMps,
        clip: a.characterVisualRig.animationController.activeClipName,
      };
    });
    assert.equal(r.moving.state, "crouch-walk");
    assert.equal(r.moving.clip, "CrouchWalk");
    assert(r.moving.speed <= 1.61);
    await page.keyboard.up("Shift");
    await page.keyboard.up("w");
    await page.keyboard.up("c");
    await step(35);
    r.standing = await page.evaluate(() => {
      const a = window.__AR0XIA_RUNTIME__.app;
      return {
        crouched: a.characterController.getStateSnapshot().crouched,
        clip: a.characterVisualRig.animationController.activeClipName,
        height:
          a.characterPhysics.halfHeight * 2 + a.characterPhysics.radius * 2,
      };
    });
    assert.equal(r.standing.crouched, false);
    assert.equal(r.standing.clip, "Idle");
    assert(Math.abs(r.standing.height - 1.72) < 0.001);
    // Actual ceiling guard: add a temporary test roof, hold C beneath it, then release.
    r.headroom = await page.evaluate(() => {
      const a = window.__AR0XIA_RUNTIME__.app,
        p = a.characterController.getTransformSnapshot(),
        b = a.characterPhysics;
      const roof = a.physicsWorld.addStaticBox(
        p.currX,
        p.currY + 1.45,
        p.currZ,
        2,
        0.1,
        2,
      );
      a.physicsWorld.stepManual(1 / 60);
      const lowered = b.setCrouched(true),
        blocked = b.setCrouched(false);
      a.physicsWorld.removeStaticCollider(roof);
      a.physicsWorld.stepManual(1 / 60);
      const restored = b.setCrouched(false);
      return { lowered, blocked, restored };
    });
    assert.deepEqual(r.headroom, {
      lowered: true,
      blocked: true,
      restored: false,
    });
    r.regions = [];
    for (const [name, x, z] of [
      ["nacre", -100, -460],
      ["tidemark", 480, 40],
    ]) {
      await teleport(x, z);
      await capture(
        name === "nacre" ? "04-nacre-highlands.png" : "05-tidemark-coast.png",
      );
      r.regions.push(
        await page.evaluate((name) => {
          const a = window.__AR0XIA_RUNTIME__.app,
            variants = new Set();
          let cells = 0;
          a.rendererService.scene.traverse((n) => {
            if (
              n.name === "ImportedBiomeScenery" &&
              n.userData.bounds?.[0] !== -288
            )
              cells++;
            if (n.isInstancedMesh && n.name.startsWith("ImportedScenery_"))
              for (const p of n.userData.placements)
                if (
                  (name === "nacre" && p.biome === "nacre-highlands") ||
                  (name === "tidemark" && p.biome === "tidemark-coast")
                )
                  variants.add(p.variant);
          });
          return {
            name,
            cells,
            variants: [...variants],
            stream: a.regionalWorld.getDiagnostics?.() ?? null,
          };
        }, name),
      );
    }
    assert(
      r.regions.find((x) => x.name === "nacre").variants.includes("coniferA"),
    );
    assert(
      r.regions.find((x) => x.name === "tidemark").variants.includes("coastal"),
    );
    await teleport(-24, 52);
    r.quality = await page.evaluate(() => {
      const a = window.__AR0XIA_RUNTIME__.app,
        root = a.environmentScene.sceneryRoot,
        kit = a.environmentScene.sceneryKit;
      const counts = () => {
        let trees = 0,
          details = 0;
        root.traverse((n) => {
          if (n.isInstancedMesh && n.name.startsWith("ImportedScenery_")) {
            if (n.userData.kind === "tree") trees += n.count;
            else if (n.userData.kind !== "rock") details += n.count;
          }
        });
        return { trees, details };
      };
      kit.applyQuality(root, "ultra");
      kit.updateFocus(-24, 52);
      const ultra = counts();
      kit.applyQuality(root, "low");
      kit.updateFocus(-24, 52);
      return { ultra, low: counts() };
    });
    assert(r.quality.low.trees > 0);
    assert(r.quality.ultra.trees >= r.quality.low.trees);
    assert(r.quality.low.details < r.quality.ultra.details);
    r.shutdown = await page.evaluate(async () => {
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
