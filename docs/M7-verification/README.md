# M7 verification evidence

## Reproduce

```bash
npm run typecheck
npm test
npm run build
npm run dev       # separate process; port 5173, 0.0.0.0
npm run preview   # separate process; port 4173, 0.0.0.0
```

Browser tooling is **optional and outside project dependencies**. Install Playwright and a compatible Chromium in a separate tooling directory. The scripts accept:

- `AR0XIA_BROWSER_TOOLS`: external directory with package.json and Playwright.
- `AR0XIA_CHROMIUM_EXECUTABLE`: system Chromium path, or `AR0XIA_SERVERLESS_CHROMIUM=1` for external `@sparticuz/chromium`.
- `M7_PREVIEW_URL`: defaults to `http://127.0.0.1:5173/?backend=webgl2&preset=low&debug=0`.
- `M7_PRODUCTION_URL`: defaults to `http://127.0.0.1:4173`.

```bash
AR0XIA_BROWSER_TOOLS=/tmp/ar0xia-browser AR0XIA_SERVERLESS_CHROMIUM=1 \
LD_LIBRARY_PATH=/tmp/al2023/lib node scripts/verify-m7-browser.cjs

AR0XIA_BROWSER_TOOLS=/tmp/ar0xia-browser AR0XIA_SERVERLESS_CHROMIUM=1 \
LD_LIBRARY_PATH=/tmp/al2023/lib node scripts/verify-m7-production.cjs
```

The LD path is specific to this sandbox's extracted Chromium runtime, not a game requirement. Both scripts use a fresh browser context and produce JSON evidence here. Run rendered scripts serially on software rendering; do not contend with builds/other browser processes.

## Scope and integrity

The main run is actual Chromium/WebGL2/SwiftShader, Low preset, 1440×900. To keep software rendering tractable it pauses RAF, drives the **real** input adapter, Rapier/ECS fixed/post phases and event bus, and renders at capture points. Navigation uses the existing developer teleport. The combat fixture also repositions the player near a real sentinel between attack attempts; it is not a test of a human's navigation, aiming or difficulty. **No objective, inventory, XP, enemy health, damage result or reward flag is assigned by the verifier.** F and K go through the keyboard adapter, damage through real hit detection/health, choices through visible DOM buttons. All 24 living visuals are allowed to load near the story fixture.

A separate segment resumes the real running loop, opens Escape, holds W while paused, returns to the main menu and continues. The saved and reloaded RPG state objects are compared exactly. Reinspection of the terminal and a post-completion Mira conversation then assert unchanged XP.

`production-results.json` additionally seeds a fresh browser's real `ar0xia-world` IndexedDB with the **unmodified historical M6 saved snapshot** from `docs/M6-verification/browser-results.json`. M7 restores all 24 identities, reports the M6 store restored, and starts a fresh independent RPG state. Production Inventory and the original M1 calibration boot are checked. M6 developer bridge/panel are absent in production.

## Recorded result

- Strict TypeScript check: pass.
- Vitest: **22 suites, 73 tests**, including all 58 pre-M7 tests and 15 new RPG tests.
- Production build: pass, 94 transformed modules.
- Main rendered run: **zero captured page/console errors**. Four SwiftShader `outsideRenderPass queueSerial` performance warnings retained in JSON.
- Production historical-save/inventory/calibration run: **zero captured page/console errors**.
- Genuine heavy-hit damage: **54 before → 88 after progression/equipment**; incoming construct hit **22 → 19**. This is the authored fixture, not every move/element matchup.
- Infusion: **97 → 187 HP**, one owned infusion consumed.
- Main, well, atlas and evening-circle surveys completed; snapshot restored with **530 XP**, all four histories, choices, items, equipment and discoveries. Main story rewards are one-time.
- Equipped fixture: level 3, **343 max HP / 46 attack / 13 defense**. Level persists through XP derivation.
- Actual paused loop: exact unchanged X/Z; resume returns to running/gameplay. Manual-phase UI-context probe also shows no W movement beyond numerical collision settling and no player attack from J.
- 600-sample microprobe of **only RPG adapter + unchanged HUD**: see JSON for exact measured values. Latest run mean ≈0.0043ms, max ≈0.30ms; p95 quantizes to 0 at the browser clock's coarse resolution. This is *not* evidence of zero-cost frames, hardware FPS, GPU time, full-engine frame budget, worst-case menu rebuild cost or leak-free long sessions.

## Screenshot index

00: rendered M6 baseline before implementation. 01: world/tracked HUD. 02: real Mira interaction. 03: real combat salvage. 04: terminal/artifact. 05: return conversation. 06: conclusion. 07: equipment. 08: actual world-backed character view. 09: inventory. 10: journal/history. 11: real regional map/waypoint. 12: settings. 13: reload. 14: main menu.

These are actual game renders, not image-generated mockups. Prototype geometry and Low-preset software rendering are visible. Character portrait shares the paused world, so nearby residents/background geometry can appear; it is not an isolated dressing-room render.

## Human/device work not claimed

No hardware WebGPU acceptance, mobile redesign/device matrix, screen-reader certification, human-speed unaided end-to-end traversal, long-duration soak or subjective approval of synthesized audio. New feedback cues were wired/exercised, not judged as final foley/voice production.
