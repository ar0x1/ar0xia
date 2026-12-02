/* Offline import tool. Requires local Playwright + Chromium (not a game dependency).
 * See docs/kawaii-verification/README.md for pinned source download/reproduction.
 */
const fs = require("node:fs"),
  path = require("node:path"),
  http = require("node:http");
const { execFileSync } = require("node:child_process");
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
  const provenanceFile = "public/assets/models/kawaii.source.json";
  const originalProvenance = JSON.parse(
    fs.readFileSync(provenanceFile, "utf8"),
  );
  for (const input of originalProvenance.inputs) {
    if (
      createHash("sha256")
        .update(fs.readFileSync(input.localFile))
        .digest("hex") !== input.sha256
    )
      throw Error("Source input hash mismatch: " + input.localFile);
  }
  const cache = ".cache/kawaii-import";
  fs.mkdirSync(cache, { recursive: true });
  const animationFile = path.join(cache, "quaternius.glb");
  if (!fs.existsSync(animationFile)) {
    fs.writeFileSync(
      animationFile,
      execFileSync(
        "gh",
        [
          "api",
          "repos/opencodepers/FPS/contents/game-ready/quaternius_mannequin.glb?ref=1ce9abfb8d44463e3ce70b8577839e001aaa9ddb",
          "-H",
          "Accept: application/vnd.github.raw+json",
        ],
        { maxBuffer: 8 * 1024 * 1024 },
      ),
    );
  }
  if (
    createHash("sha256")
      .update(fs.readFileSync(animationFile))
      .digest("hex") !==
    "edaea2b693bee711d48de108326cb199ff02ec2b28e26d7561c81a45a9ce9499"
  )
    throw Error("Animation source hash mismatch");
  const server = http.createServer((req, res) => {
    if (req.url === "/output.glb" && req.method === "POST") {
      const chunks = [];
      req.on("data", (c) => chunks.push(c));
      req.on("end", () => {
        fs.writeFileSync(
          "public/assets/models/kawaii.glb",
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
        "/assets/source/kawaii/",
        "/scripts/asset-tools/",
        "/.cache/kawaii-import/",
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
    const { report } = await page.evaluate(async () => {
      const { convertKawaii } =
        await import("/scripts/asset-tools/convert-kawaii.mjs");
      return convertKawaii();
    });

    fs.writeFileSync(
      ".cache/kawaii-import/conversion.json",
      JSON.stringify(report, null, 2) + "\n",
    );
    const provenanceFile = "public/assets/models/kawaii.source.json";
    const provenance = JSON.parse(fs.readFileSync(provenanceFile, "utf8"));
    const runtime = fs.readFileSync("public/assets/models/kawaii.glb");
    provenance.runtime.bytes = runtime.length;
    provenance.runtime.sha256 = createHash("sha256")
      .update(runtime)
      .digest("hex");
    provenance.conversion = report;
    fs.writeFileSync(
      provenanceFile,
      JSON.stringify(provenance, null, 2) + "\n",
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
