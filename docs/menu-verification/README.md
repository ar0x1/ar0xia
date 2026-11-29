# Menu verification evidence

Actual rendered DOM/world screenshots and raw browser JSON, collected from isolated Chromium WebGL2 SwiftShader profiles. **Not hardware, WebGPU, mobile or physical-controller certification.**

## Files

- `browser-results.json`: keyboard-only tour, persisted settings, pause/render/clock/input assertions, 100 keyboard open/close cycles, resource counts and teardown.
- `data-results.json`: actual rebind/conflict/reset, ten-second graphics rollback, checkpoint/backup, downloaded export, imported JSON file, new journey and destructive confirmation tests.
- `release-results.json`: final strict checks and exact gzip sizes from source commit `8f72098`.
- `layout-results.json`: 720p/ultrawide/4K/portrait DOM bounds, OS reduced motion, simulated Gamepad API glyph fixture, conservative three-palette contrast calculations.
- `00-ready-gate.png`, `16-title-final-720.png`: final title/gate composition.
- `01`–`14` PNGs: fresh title, six settings tabs, codex, credits, saves, pause, restored title and portrait. Screenshot animations are disabled to make captures deterministic; running UI retains its configured motion.
- `15-accessibility-150.png`: actual 150% scale/high contrast at 960×600; the content area scrolls rather than implying every control fits at once.
- `regression/production-results.json`: original M6 checkpoint/actor identities, production inventory and calibration.
- `regression/m7-story/`: actual completed Mira story, inventory/equipment/map/settings/reload/pause results and screenshots. SwiftShader warnings are retained.
- `regression/browser.json` and area/map/weather PNGs: regional stories/activities/map/weather/save/eight unload cycles/cleanup.
- `regression/combat.json`, `boss-encounter.png`: real boundary movement, boss/elite and all three ordinary archetype attacks.

The final menu screenshots reflect source commit `8f72098`. Footers identify the source commit at build time, not an asserted release tag. Regression screenshots can show the earlier tested working build; gameplay assertions are kept in their raw JSON.

## Run

```sh
npm ci
npm run build
npm run preview -- --strictPort
# In another terminal:
npm install --prefix /tmp/ar0xia-browser --no-audit --no-fund playwright @sparticuz/chromium
AR0XIA_BROWSER_TOOLS=/tmp/ar0xia-browser node scripts/verify-menu-browser.cjs
AR0XIA_BROWSER_TOOLS=/tmp/ar0xia-browser node scripts/verify-menu-data.cjs
AR0XIA_BROWSER_TOOLS=/tmp/ar0xia-browser node scripts/verify-menu-layout.cjs
```

Override `MENU_URL` and `MENU_VERIFICATION_DIR` as needed. On a Linux host missing NSS/NSPR, this sandbox extracted the **already installed** Chromium package's AL2023 library archive (no extra runtime dependency or downloaded system package):

```sh
mkdir -p /tmp/al2023
node -e 'const fs=require("node:fs"),z=require("node:zlib");fs.writeFileSync("/tmp/al2023.tar",z.brotliDecompressSync(fs.readFileSync("/tmp/ar0xia-browser/node_modules/@sparticuz/chromium/bin/al2023.tar.br")))'
tar xf /tmp/al2023.tar -C /tmp/al2023
# Prefix browser commands with LD_LIBRARY_PATH=/tmp/al2023/lib
```

Regression commands used against the production preview:

```sh
AR0XIA_BROWSER_TOOLS=/tmp/ar0xia-browser AR0XIA_SERVERLESS_CHROMIUM=1 \
M7_PRODUCTION_URL=http://127.0.0.1:4173 \
AR0XIA_VERIFICATION_DIR=docs/menu-verification/regression \
LD_LIBRARY_PATH=/tmp/al2023/lib node scripts/verify-m7-production.cjs

AR0XIA_BROWSER_TOOLS=/tmp/ar0xia-browser AR0XIA_SERVERLESS_CHROMIUM=1 \
M7_VIEWPORT_WIDTH=960 M7_VIEWPORT_HEIGHT=600 M7_SOFTWARE_SCALE=0.65 \
M7_PREVIEW_URL='http://127.0.0.1:4173/?backend=webgl2&preset=low&debug=0' \
AR0XIA_VERIFICATION_DIR=docs/menu-verification/regression/m7-story \
LD_LIBRARY_PATH=/tmp/al2023/lib node scripts/verify-m7-browser.cjs

M9_URL='http://127.0.0.1:4173/?backend=webgl2&preset=low&debug=0' \
M9_VERIFICATION_DIR=docs/menu-verification/regression \
LD_LIBRARY_PATH=/tmp/al2023/lib node scripts/verify-m9-browser.cjs

M9_URL='http://127.0.0.1:4173/?backend=webgl2&preset=low&debug=0' \
M9_VERIFICATION_DIR=docs/menu-verification/regression \
LD_LIBRARY_PATH=/tmp/al2023/lib node scripts/verify-m9-combat.cjs
```

Large screenshots and synchronous shader work can be slow in SwiftShader. The initial full-size M7 tour timed out on a 15s reload limit; the final smaller fixture/90s-navigation run passed. Do not convert these software timing samples into target-PC FPS claims.
