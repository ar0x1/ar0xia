# M6 — Actual Verification Evidence

Date: 2026-11-28 · version 0.6.0

## Automated verification

Executed successfully after implementation:

```sh
npm run typecheck
npm test
npm run build
```

- **21 suites / 58 tests passed**: all 47 prior M1–M5 tests plus 11 M6 tests.
- Strict TypeScript: zero errors.
- Production build: 82 transformed modules; successful code-split output.
- Focused command: `npx vitest run tests/world/living`.

M6 unit coverage: configurable clock/day wrap/sunrise/sunset/night, gradual weather/hold/wetness, schedules/interruption recovery/shelter/social location, two wildlife behavior types/drinking/fear/night rest, daily events/completion, chunk IDs/tier/memory rules, checksum/version/bounds/current+backup restore/storage failure, and distance/weather/time ambience intent.

M6 integration coverage: full original GLB loading and real multi-bone wildlife/civilian animation clips, collision-aware resident movement, F interaction, rendered-rain buffer intent, night sunlight, checkpoint restore, living resources/capsules unloading and re-entry with state preserved, bounded A* around obstacles/water rejection, 24-actor CPU fixture and zero tracked-asset residents/accounted bytes after disposal.

## Actual browser runs

Used externally installed Playwright 1.65.1 + serverless Chromium 158 from npm, with SwiftShader WebGL2. These are **verification tooling only**, not added game dependencies. The sandbox lacked Chromium system NSS/NSPR libraries; the packages' bundled runtime libraries were extracted outside the repository and supplied via `LD_LIBRARY_PATH`. This enabled actual shader compilation, rasterization, keyboard input, WebAudio graph creation and IndexedDB reload checks.

The first M5 baseline ran the real rAF loop and captured no errors (`00-m5-baseline.png`). M6 verification boots the real app, pauses automatic rAF, drives actual fixed/postUpdate phases deterministically, then renders the actual Three.js scene for screenshots. This avoids waiting minutes for software rasterization between simulation ticks. It is **not** a fabricated mock rendering or a hardware frame-rate benchmark. Developer camera placement is used for the focused settlement/animal screenshots.

`browser-results.json` contains actual captured values and `production-results.json` contains production smoke results.

| Requirement | Evidence / outcome |
| --- | --- |
| Clock progression and smooth sunrise/sunset | Unit test clock steps/curves; centralized live clock in browser |
| Night light and settlement lighting | `03-hamlet-night.png`; sunlight intensity zero; emissive windows/lamps visibly brighter |
| Resident navigation and routines | Integration movement/collision tests; browser residents reach outdoor night rest points, Sena remains working |
| NPC interaction | Actual F key produces Mira greeting; `02-npc-greeting.png` |
| Wildlife behavior | `06-moonhart-habitat.png` shows bank gathering/drinking; `07-skyfinch-flock.png` shows airborne animated birds |
| Disturbance | Browser moves near herd and attacks; eight animals captured in fleeing state |
| Weather transitions/rain/fog | `04-heavy-rain.png` (1,928 active rain vertices), `05-fog.png`; numeric transition tests |
| Environment reactions | Rendered fog/night, wind/wetness/water uniforms, routine/weather and wildlife behavior tests |
| Ambient audio | Real gesture-unlocked AudioContext `running`, ten voices and ten tracked PCM buffer handles; weather/time weights captured. Not a listening-quality approval |
| Functional events | Browser evening circle and morning herd active records; daily completion/recurrence unit tests |
| Streaming/unloading | Browser **24 loaded living visuals → 0 → 24**, capsules released, state retained; integration confirms tracked memory drops |
| Save/reload | Real IndexedDB checkpoint and reload produce **exactly equal saved/restored snapshots** |
| Player movement | Real W input changes world position; captured before/after transforms |
| Combat | Real J starts `attack-windup`; all prior M5 damage/combo/AI tests pass |
| M4 region / M1 calibration | Existing geography regression tests; production calibration and living environment both reach `running` |
| Console health | **Zero captured page errors or console errors** in completed M6 and production runs |
| Production developer gating | New `.ar0-world-dev` panel count zero and `__AR0XIA_DEV__` undefined |
| Build | Production build succeeds |

### Browser warnings and one tooling retry

The completed development browser run captured four **SwiftShader/OpenGL driver performance warnings** (`outsideRenderPass queueSerial`), recorded verbatim in JSON. These are not game script/shader errors. An earlier run also identified the removed Three.js PCFSoftShadowMap warning, which was fixed with PCFShadowMap. One screenshot attempt timed out while CPU tests/build/another software browser ran concurrently; verification was rerun serially with a longer screenshot timeout and completed successfully. These failures were not counted as passing runs.

## Measured CPU and memory

### Full game-world CPU probe (browser)

From `browser-results.json` → `checks.highCpu`:

- High preset; player + five combat enemies + **24 living visuals actually loaded**, no pending model loads.
- Five living actors full tier and nineteen simplified at the hamlet location. This validates intended simulation throttling; not a worst-case crowd with all actors collocated/full-rate.
- 180 warmup steps, **600 fixed+postUpdate samples**.
- **Mean 0.905ms, p95 1.50ms, max 9.20ms**.
- **910 Rapier colliders**, 89 tracked asset residents, 4,371,087 accounted bytes in this fixture.

Excluded from sampled timing: rendering, GPU work, app-level DOM/combat-HUD updates, and audio hardware processing. The checkpoint reload preceding the CPU probe had not unlocked a new AudioContext, so its memory count excludes decoded procedural PCM; the earlier interaction run separately verifies the running audio graph. These figures are not FPS, GPU frame time, total browser memory or a guarantee on another device. Tracked bytes are asset estimates, not measured VRAM.

### Node/Vitest world fixture

A separate real High world with all 24 living visuals and no player/combat enemies: 600 fixed/postUpdate samples. Representative final isolated run: **0.540ms mean / 0.776ms p95 / 1.446ms max**, 904 colliders, 71 tracked residents / 3,768,975 accounted bytes. Test prints `M6_WORLD_CPU`; host contention changes numbers. This fixture asserts mean <8ms as a coarse regression guard. Both integration scenarios assert zero tracked residents/accounted bytes after cleanup.

## Reproduce rendered verification

Start the development server (`npm run dev`) in one terminal. The script intentionally requires a development build because it uses development-only simulation/inspection controls. Install optional browser tools **outside** the repo if desired:

```sh
npm install --prefix /tmp/ar0xia-browser playwright@1.65.1
# With ordinary network access, install a browser using that tool installation:
/tmp/ar0xia-browser/node_modules/.bin/playwright install chromium
AR0XIA_BROWSER_TOOLS=/tmp/ar0xia-browser node scripts/verify-m6-browser.cjs
```

Alternatively set `AR0XIA_CHROMIUM_EXECUTABLE` to an installed compatible Chromium. `M6_PREVIEW_URL` overrides the default local development URL. The script writes screenshots/results under this directory and exits nonzero on asserted failures. In the sandbox the successful command used external serverless Chromium:

```sh
AR0XIA_BROWSER_TOOLS=/tmp/ar0xia-browser \
AR0XIA_SERVERLESS_CHROMIUM=1 LD_LIBRARY_PATH=/tmp/al2023/lib \
node scripts/verify-m6-browser.cjs
```

No browser packages, extracted binaries or node_modules are checked into the repository. To verify production manually, run `npm run build && npm run preview`, open port 4173 with `?backend=webgl2&preset=low&debug=0`, and check both normal environment and `?scene=calibration`.

## Screenshot index

- [M5 baseline](00-m5-baseline.png)
- [Daytime hamlet](01-hamlet-day.png)
- [NPC greeting](02-npc-greeting.png)
- [Nighttime hamlet](03-hamlet-night.png)
- [Heavy rain](04-heavy-rain.png)
- [Fog](05-fog.png)
- [Moonhart gathering/drinking](06-moonhart-habitat.png)
- [Skyfinch flock](07-skyfinch-flock.png)

## Remaining acceptance work

Hardware GPU/WebGPU parity, real render/frame/GPU budgets on target PCs/mobile, subjective sound quality, production art/animation quality, complicated navigation cases, rain roof/water occlusion and full terrain/static-region streaming remain open. The functioning M6 living-content foundation does not claim those future production features are complete.
