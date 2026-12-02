// Optional rendered production + genuine historical M6 save compatibility smoke.
const path = require("node:path"),
  { createRequire } = require("node:module"),
  fs = require("node:fs");
const tools = process.env.AR0XIA_BROWSER_TOOLS
  ? createRequire(path.join(process.env.AR0XIA_BROWSER_TOOLS, "package.json"))
  : require;
const { chromium } = tools("playwright");
const binary = process.env.AR0XIA_SERVERLESS_CHROMIUM
  ? tools("@sparticuz/chromium").default
  : null;
(async () => {
  const browser = await chromium.launch({
    executablePath: binary
      ? await binary.executablePath()
      : process.env.AR0XIA_CHROMIUM_EXECUTABLE,
    args: binary
      ? binary.args
      : ["--no-sandbox", "--enable-unsafe-swiftshader"],
    headless: true,
  });
  const page = await browser.newPage({
      viewport: { width: 1280, height: 800 },
    }),
    errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  const base = process.env.M7_PRODUCTION_URL || "http://127.0.0.1:4173";
  const legacy = JSON.parse(
    fs.readFileSync("docs/M6-verification/browser-results.json", "utf8"),
  ).checks.saved;
  await page.route("**/m7-legacy-fixture", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<!doctype html><title>Historical M6 save fixture</title>",
    }),
  );
  await page.goto(base + "/m7-legacy-fixture");
  await page.evaluate(async (snapshot) => {
    const json = JSON.stringify(snapshot);
    let hash = 2166136261;
    for (let i = 0; i < json.length; i++)
      hash = Math.imul(hash ^ json.charCodeAt(i), 16777619);
    await new Promise((resolve, reject) => {
      const r = indexedDB.open("ar0xia-world", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("checkpoints");
      r.onerror = () => reject(r.error);
      r.onsuccess = () => {
        const db = r.result,
          t = db.transaction("checkpoints", "readwrite");
        t.objectStore("checkpoints").put(
          { json, checksum: (hash >>> 0).toString(16) },
          "current",
        );
        t.oncomplete = () => {
          db.close();
          resolve();
        };
        t.onerror = () => reject(t.error);
      };
    });
  }, legacy);
  await page.goto(base + "/?backend=webgl2&preset=low&debug=0");
  await require("./menu-test-entry.cjs").enterJourney(page);
  await page.waitForFunction(
    () => window.__AR0XIA_RUNTIME__?.getSnapshot().lifecycleState === "running",
    {},
    { timeout: 90000 },
  );
  await page.evaluate(() => window.__AR0XIA_RUNTIME__.app.pause());
  const environment = await page.evaluate(() => {
    const a = window.__AR0XIA_RUNTIME__.app;
    return {
      snapshot: window.__AR0XIA_RUNTIME__.getSnapshot(),
      devBridge: typeof window.__AR0XIA_DEV__,
      devControls: document.querySelectorAll(".ar0-world-dev").length,
      legacyStatus: a.livingWorld.persistence.status,
      legacyActorIds: a.livingWorld.snapshot().actors.map((a) => a.id),
      rpgQuestCount: Object.keys(a.rpg.service.state.quests).length,
      rpgDatabaseStatus: a.rpg.persistence.status,
    };
  });
  if (
    environment.devBridge !== "undefined" ||
    environment.devControls !== 0 ||
    environment.legacyStatus !== "restored" ||
    legacy.actors.some((a) => !environment.legacyActorIds.includes(a.id)) ||
    [
      "vesna",
      "ilyan",
      "nen",
      "pella",
      "ruel",
      "cassi",
      "nacre-deer",
      "tide-finch",
    ].some((id) => !environment.legacyActorIds.includes(id)) ||
    environment.rpgQuestCount !== 0
  )
    throw Error("Production or M6 compatibility assertion failed");
  await page.keyboard.press("Escape");
  await page.getByRole("menuitem", { name: /Inventory/ }).click();
  const inventory = await page.locator(".rpg-content").innerText();
  if (!inventory.includes("Dawnleaf infusion"))
    throw Error("Production inventory unavailable");
  await page.goto(
    base + "/?scene=calibration&backend=webgl2&debug=0&preset=low",
  );
  await require("./menu-test-entry.cjs").enterJourney(page);
  await page.waitForFunction(
    () => window.__AR0XIA_RUNTIME__?.getSnapshot().lifecycleState === "running",
    {},
    { timeout: 90000 },
  );
  const calibration = await page.evaluate(() =>
    window.__AR0XIA_RUNTIME__.getSnapshot(),
  );
  if (errors.length) throw Error(errors.join("\n"));
  fs.writeFileSync(
    path.join(
      process.env.AR0XIA_VERIFICATION_DIR || "docs/M7-verification",
      "production-results.json",
    ),
    JSON.stringify(
      {
        errors,
        historicalFixture:
          "Unmodified saved snapshot from docs/M6-verification/browser-results.json",
        environment,
        inventory,
        calibration,
      },
      null,
      2,
    ),
  );
  console.log(
    JSON.stringify({
      errors,
      legacyStatus: environment.legacyStatus,
      legacyActors: environment.legacyActorIds.length,
      productionInventory: true,
      calibration: calibration.lifecycleState,
    }),
  );
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
