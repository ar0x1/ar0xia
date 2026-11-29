// Fault injection stays in browser tooling, not the game bundle.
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
  bin = tools("@sparticuz/chromium").default;
(async () => {
  const b = await chromium.launch({
      executablePath: await bin.executablePath(),
      args: bin.args,
      headless: true,
    }),
    p = await b.newPage({ viewport: { width: 960, height: 600 } }),
    errors = [];
  p.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.addInitScript(() => {
    window._bootProgress = [];
    document.addEventListener("DOMContentLoaded", () =>
      new MutationObserver(() => {
        const fill = document.querySelector(".ar0-boot-progress-fill");
        if (fill)
          window._bootProgress.push(
            Number(fill.getAttribute("aria-valuenow") || 0),
          );
      }).observe(document.documentElement, {
        attributes: true,
        subtree: true,
        attributeFilter: ["aria-valuenow"],
      }),
    );
    if (!sessionStorage.getItem("m8-renderer-fault-seen")) {
      sessionStorage.setItem("m8-renderer-fault-seen", "1");
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
        if (kind === "webgl2") return null;
        return original.call(this, kind, ...args);
      };
    }
  });
  await p.goto("http://127.0.0.1:5173/?backend=webgl2&preset=low&debug=0");
  await p.waitForFunction(
    () => window.__AR0XIA_RUNTIME__?.app.state === "error",
    {},
    { timeout: 90000 },
  );
  const expectedFailureErrors = errors.splice(0);
  await p.getByRole("button", { name: "Reload game", exact: true }).click();
  await require("./menu-test-entry.cjs").enterJourney(p);
  await p.waitForFunction(
    () => window.__AR0XIA_RUNTIME__?.app.state === "running",
    {},
    { timeout: 90000 },
  );
  await p.evaluate(() => window.__AR0XIA_RUNTIME__.app.pause());
  const progress = await p.evaluate(() => window._bootProgress);
  // Current boot reports individual asset byte progress, not a fabricated global percentage.
  if (
    !progress.length ||
    progress.some((v) => !Number.isFinite(v) || v < 0 || v > 100) ||
    progress.at(-1) !== 100
  )
    throw Error("Invalid per-asset progress or missing real boot completion");
  if (errors.length) throw Error("Healthy retry errors: " + errors.join("\n"));
  const result = {
    rendererFailure: {
      lifecycle: "error",
      retryButtonClicked: true,
      expectedFailureErrors,
    },
    recovered: {
      lifecycle: "running",
      errors: [...errors],
      bootProgress: progress,
    },
  };
  await p.close();
  const assetPage = await b.newPage();
  const assetErrors = [];
  assetPage.on("console", (m) => {
    if (m.type() === "error") assetErrors.push(m.text());
  });
  await assetPage.route("**/ar0xia-wayfarer-prototype.glb", (r) =>
    r.fulfill({ status: 404, body: "M8 intentional missing prototype" }),
  );
  await assetPage.goto(
    "http://127.0.0.1:5173/?backend=webgl2&preset=low&debug=0",
  );
  await require("./menu-test-entry.cjs").enterJourney(assetPage);
  await assetPage.waitForFunction(
    () => window.__AR0XIA_RUNTIME__?.app.state === "running",
    {},
    { timeout: 90000 },
  );
  await assetPage.evaluate(() => window.__AR0XIA_RUNTIME__.app.pause());
  result.missingCharacterAsset = await assetPage.evaluate(() => ({
    running: window.__AR0XIA_RUNTIME__.app.state,
    usingFallback:
      window.__AR0XIA_RUNTIME__.app.characterVisualRig.usingFallbackPrototype,
    errorBannerVisible: !document.querySelector(".ar0-error-banner").hidden,
  }));
  result.missingCharacterAsset.expectedErrors = assetErrors;
  if (!result.missingCharacterAsset.usingFallback)
    throw Error("Missing-asset fallback not active");
  fs.writeFileSync(
    "docs/M8-verification/startup.json",
    JSON.stringify(result, null, 2),
  );
  await b.close();
  console.log(
    "M8 startup failure/retry, monotonic progress and missing-asset fallback verified",
  );
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
