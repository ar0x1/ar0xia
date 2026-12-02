/* Offline import tool. Requires local Playwright + Chromium (not a game dependency).
 * See docs/rendering-optimization-verification/README.md for source/reproduction.
 */
const fs = require("node:fs"),
  path = require("node:path"),
  http = require("node:http");
const { createHash } = require("node:crypto");
const { createRequire } = require("node:module");
const tools = createRequire(
  path.join(
    process.env.AR0XIA_BROWSER_TOOLS || "/tmp/ar0xia-browser",
    "package.json",
  ),
);
(async () => {
  const root = process.cwd();
  const input = fs.readFileSync("assets/source/dark-night-samurai/source.fbx");
  const sourceHash = createHash("sha256").update(input).digest("hex");
  const server = http.createServer((req, res) => {
    if (req.url === "/output.glb" && req.method === "POST") {
      const chunks = [];
      req.on("data", (c) => chunks.push(c));
      req.on("end", () => {
        fs.writeFileSync(
          "public/assets/models/dark-night-samurai.glb",
          Buffer.concat(chunks),
        );
        res.end("ok");
      });
      return;
    }
    const name = path.resolve(
      root,
      "." + decodeURIComponent(req.url.split("?")[0]),
    );
    if (!name.startsWith(root + path.sep)) {
      res.writeHead(403);
      res.end();
      return;
    }
    if (req.url === "/import.html") {
      res.setHeader("Content-Type", "text/html");
      res.end(
        '<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script>',
      );
      return;
    }
    if (
      ![
        "/node_modules/three/",
        "/assets/source/dark-night-samurai/",
        "/scripts/asset-tools/",
        "/.cache/samurai-import/",
      ].some((prefix) => req.url.startsWith(prefix))
    ) {
      res.writeHead(403);
      res.end();
      return;
    }
    fs.readFile(name, (e, b) => {
      if (e) {
        res.writeHead(404);
        res.end();
        return;
      }
      res.setHeader(
        "Content-Type",
        /\.(js|mjs)$/.test(name)
          ? "text/javascript"
          : name.endsWith(".png")
            ? "image/png"
            : "application/octet-stream",
      );
      res.end(b);
    });
  });
  await new Promise((r) => server.listen(0, "0.0.0.0", r));
  let browser;
  try {
    const bin = tools("@sparticuz/chromium").default;
    browser = await tools("playwright").chromium.launch({
      executablePath: await bin.executablePath(),
      args: bin.args,
      headless: true,
    });
    const page = await browser.newPage();
    page.on("console", (m) => console.log(m.type(), m.text()));
    page.on("pageerror", console.error);
    await page.goto(`http://127.0.0.1:${server.address().port}/import.html`);
    const report = await page.evaluate(async () => {
      const { convertSamurai } =
        await import("/scripts/asset-tools/convert-samurai.mjs");
      return convertSamurai();
    });

    const runtime = fs.readFileSync(
      "public/assets/models/dark-night-samurai.glb",
    );
    fs.writeFileSync(
      "public/assets/models/dark-night-samurai.source.json",
      JSON.stringify(
        {
          sourceUrl:
            "https://github.com/ar0x1/ar0x-assets/blob/main/3D%20models/Dark%2Bnight%2Bsamurai-fbx.fbx",
          sourceGitBlob: "0ef926893662476ff3e27e68725fcfb945774c31",
          sourceFile: "assets/source/dark-night-samurai/source.fbx",
          sourceSha256: sourceHash,
          runtimeFile: "public/assets/models/dark-night-samurai.glb",
          runtimeBytes: runtime.length,
          runtimeSha256: createHash("sha256").update(runtime).digest("hex"),
          conversion: report,
          modifications:
            "User-selected sword only; retain all five embedded albedo textures, normalize to 1.12m, origin at grip y=44 source units, consolidate surfaces by material. No source vertex colors on top of painted maps. Runtime model fit rotates +Y to socket +Z; normalized socket rotation maps that to palm +X, across the fingers rather than through the palm. Sword origin remains at the hilt; avatar-specific HandR transforms determine its final palm fit. A local distributed finger curl and opposed thumb replace overcurled retargeted fingers; carry keeps a neutral wrist. Source model grip origin unchanged.",
          license:
            "User-selected asset; distribution rights not independently verified. Confirm before public/commercial release.",
        },
        null,
        2,
      ) + "\n",
    );
    console.log(report);
  } finally {
    await browser?.close();
    await new Promise((r) => server.close(r));
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
