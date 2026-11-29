# Waterline Archive — main menu, pause and settings handoff

**Status:** functional menu implementation delivered and browser-tested on the existing M9 game. **Not a claim that every requested AAA-production feature or hardware budget is complete.** See the explicit gaps below. No stretch goals or new content phase started.

> **Latest follow-up:** the user subsequently requested a simpler title and reported failed dynamic screen downloads. The title overlays/footer hints described below were removed, and Settings/Codex/Credits now ship with the main menu bundle instead of lazy chunks. The sections below retain the initial handoff measurements; [current screenshots and verification](menu-verification/navigation-fix/README.md) supersede those presentation/loading details.

> **Direct-to-menu follow-up:** the ready/press-any-key screen has also been removed at user request. Loading now opens Title automatically; audio unlocks on ordinary menu interaction. [Current verification](menu-verification/direct-title/README.md).

## 1. What was built

- Original gold/nacre/teal title presentation over the **actual rendered world**, custom inline SVG wordmark/ring, original procedural chimes, safe system typography, grain/motes/scrims and reduced-motion/Low fallbacks.
- Real boot labels/per-asset byte progress (unknown-size work is not given a fake percentage), rotating lore tips, first-gesture title gate and WebAudio unlock.
- Continue, New Journey confirmation/keep-backup option, two-checkpoint browser, Settings, Codex/Gallery, Credits and GitHub support link. Version comes from package.json; build hash is injected at build time with a non-git fallback.
- Compact Pause hub: Resume, existing Inventory/Quests/Character/Equipment/Map, Settings, Save Now, Load/Saves and Quit to Title, with real region/clock/weather/quest text.
- Six Settings tabs and real persisted graphics/audio/input/gameplay/accessibility/data preferences. Ten-second quality/resolution rollback; next-launch WebGL2 override.
- Real checkpoint thumbnail Blob, validated import/export, selected-slot deletion, backup restoration and typed journey reset. New Journey reloads fresh runtime state while optionally preserving the old checkpoint.
- Single-instance menu FSM, typed events, lazy Settings/Codex/Credits, keyboard/focus isolation, Gamepad API menu path, disposal and regression coverage.

No combat rules, physics implementation, terrain generation or gameplay save schema was rewritten. Added **zero runtime dependencies**. `@types/node` is the only new dev dependency, for typed build-time git hash injection.

## 2. Screens and screenshots

| Screen | Evidence / behavior |
| --- | --- |
| Ready gate | [00](menu-verification/00-ready-gate.png): real world loaded, gesture gate; boot byte progress precedes it |
| Title | [Final 720p](menu-verification/16-title-final-720.png), [fresh](menu-verification/01-title-fresh.png): left navigation, original logo, right story card, no fabricated checkpoint |
| Graphics | [02](menu-verification/02-settings-graphics.png): real renderer readout, quality/resolution/FOV/cap; content scrolls internally |
| Audio | [03](menu-verification/03-settings-audio.png): real mute/gains; missing music labelled Prototype |
| Controls | [04](menu-verification/04-settings-controls.png): all configurable gameplay actions, rebind/swap/cancel/reset |
| Gameplay | [05](menu-verification/05-settings-gameplay.png): actual day length, damage numbers and hint visibility; unavailable combat-camera options explained |
| Accessibility | [06](menu-verification/06-settings-accessibility.png), [150% at 960×600](menu-verification/15-accessibility-150.png): scrolling, contrast/motion/font/scale controls |
| Data | [07](menu-verification/07-settings-data.png): export/import, estimated origin usage and typed reset |
| Codex | [08](menu-verification/08-codex.png): real attunements, reward-ledger defeat records and boss flag; per-archetype locked/unlocked field records come from the existing defeat ledger |
| Credits | [09](menu-verification/09-credits.png): original attribution/dependency notes, moving credits or static reduced-motion text, hold skip |
| Saves | [empty](menu-verification/10-saves-empty.png), [checkpoint](menu-verification/12-saves-checkpoint.png): current/backup, captured-world thumbnail, portable JSON |
| Pause | [11](menu-verification/11-pause.png): complete hub and tracked quest visible, gameplay clock frozen |
| Return/portrait | [13](menu-verification/13-title-checkpoint.png), [390px preparation](menu-verification/14-portrait-preparation.png); not mobile certification |

Screenshots are actual software-rendered game/UI captures, not generated promotional mockups. The final title/gate/tab captures reflect source commit `8f72098`, including the scrim refinements and per-archetype Codex field records.

## 3. Verification actually run

### Release checks

```sh
npm run typecheck
npm run test
npm run build
```

All passed: **25 suites / 207 tests**, final recorded run **21.03s**; build **130 modules / 4.66s**. Unit coverage includes settings defaults/invalid input/v1 migration/round-trip/storage denial/debounce/subscription removal, key conflict/swap, every legal and illegal FSM pair, 100 FSM cycles, formatter/import validation, title-save suppression and simulation-only pause.

### Browser checks

- `verify-menu-browser.cjs`: keyboard-only full screen/tab tour; real quality → Medium, resolution → 95%, mute; reload with URL overrides removed; exact preference restoration. Actual Space/W input suppression, modal Escape closes only one layer, Inventory returns to Pause. Title ticks frozen but clock/render live; Pause ticks and clock frozen but render live. **100 actual keyboard pause/resume cycles** and final disposal. **Passed, errors []**.
- `verify-menu-data.cjs`: real key capture, conflict Swap/Cancel/reset, 150%/high-contrast/reduced-motion view, actual ten-second timeout rollback, current+backup saves, thumbnail, real downloaded JSON, backup load/reload/position, New Journey preserving backup, file-input JSON import, backup deletion and wrong/correct typed wipe confirmation. **Passed, errors []**.
- `verify-menu-layout.cjs`: 1280×720, 2560×1080, 3840×2160 and 390×844 DOM overflow checks; OS reduced-motion; simulated Gamepad API glyph change; palette contrast calculations. **Passed, errors []**. Layout is not hardware FPS or physical-controller testing.
- Historical production regression: unmodified M6 save restored all **32 actors including the original 24 identities**, inventory usable, calibration running. **Passed, errors []**.
- Original Mira story gameplay: completed real dialogue/combat/terminal/return/reward, equipment/stats, reload/reward idempotence and actual pause/resume. **Passed, errors []**; four recorded SwiftShader render-pass queue warnings. A first 1440×900/15s-navigation run timed out on reload after the story; the final isolated 960×600/65%-resolution fixture with a 90s navigation limit passed. This is not concealed as a zero-failure first attempt.
- M9 content/combat regressions: both regional stories and requests, map, weather, checkpoints/reload, eight unload cycles, pending-load teardown; genuine on-foot region crossings, boss/elite fight/defeat/persistence and three archetype attacks. **Passed**. Actual gameplay results remain in the evidence directory.

Old gameplay harnesses now enter through the actual title gate via `scripts/menu-test-entry.cjs`; no autoplay bypass or test-only quest completion was added. Earlier startup progress assertions were adapted to per-asset byte progress, which can legitimately reset between assets.

## 4. Measured timings and payload

**Chromium / WebGL2 / SwiftShader software browser only. Not a mid-range-laptop, GPU, WebGPU or mobile benchmark.**

From the retained keyboard-cycle run:

| Measurement | Result |
| --- | --- |
| Pause open DOM construction maximum | **7.4ms** across the exercised sequence |
| Any screen open maximum (includes lazy-load/storage waits) | **90.5ms** |
| Open CSS entrance duration | **160ms**, no delay; hidden immediately on close |
| Menu update sample window | 256 ring entries, many below clock resolution |
| Menu update p95 / maximum | **0.10ms / 4.70ms** |
| Listener baseline → after 100 cycles | **42 → 42** |
| DOM nodes baseline → after cycles | **313 → 313** |
| Menu roots | **1 → 1**, then 0 after shutdown |
| Teardown | **0 EventBus listeners / 0 menu roots / 0 ECS entities** |
| Example real thumbnail | **5,309 bytes** in keyboard run; separate data run 5,014 bytes |

The update timer covers MenuSystem's synchronous callback, **not the whole world render, CSS compositing, audio graph, storage or screenshot work**. The observed maximum exceeds 1.5ms; the requested hard total-frame-cost/no-dropped-frame guarantee is **not established**. Stable counts over 100 cycles are useful lifecycle evidence, not proof of zero retained heap or an hours-long soak.

Final build before documentation: app **417.19kB / 130.47kB gzip**, CSS **39.52 / 9.63**, lazy Codex **1.80 / 0.98**, Credits **1.28 / 0.77**, Settings **8.18 / 3.72**. Compared with retained M9 app/CSS baselines (116.09 + 5.36kB gzip), total app+CSS+all new lazy chunks increase by approximately **24.1kB gzip**, under the requested ~35kB envelope. Three/Rapier vendor payloads did not grow. Profile source maps are not shipped in a normal production build.

## 5. Real versus prototype / remaining gates

1. **Backdrop:** real existing world, nine vistas, existing time/weather, orbit and masked **single-camera fade-through**. Not a true two-image cross-dissolve. Fourteen presentation seconds can exceed fourteen wall seconds on slow software rendering. Low/reduced-motion stays static.
2. **Music:** gain preference retained, no shipped soundtrack. Procedural UI/combat/world/RPG audio is real. The five requested separate environmental-category audio controls were not implemented; master/SFX/ambience/mute controls do not substitute for them. No listening-quality certification.
3. **Codex:** real landmark/defeat/boss records. Earlier saves have **no residents-met ledger or unlockable artwork**; those sections explicitly say Prototype. No invented residents or gallery images.
4. **Combat camera:** no camera shake exists to disable, and automatic target acquisition was not added to combat. Settings explains this; manual lock-on and existing targeting remain unchanged.
5. **Performance/accessibility:** no hard 1.5ms certification; target GPU/browser/4K hardware testing, screen-reader audit, every-text-state WCAG audit, physical controller testing and long soak remain open. Custom Tab traversal currently visits all focusable items rather than limiting Tab to the active roving item; strict composite-widget keyboard conformance remains open. Three worst-case palette/scrim checks passed ≥4.5:1, not a full WCAG compliance claim.
6. **Persistence:** existing gameplay/world databases remain separately transactional. A crash between RPG/world/metadata writes can leave a mismatched older world/omitted thumbnail. Legacy playtime cannot be reconstructed. Explicit checkpoint load/import resets the runtime via reload; it is not a seamless in-place load.
7. **Input/device scope:** canonical menu/debug keys remain reserved. UI scale styles new menu typography; existing RPG content panels keep their historical pixel-based layout. Mobile remains responsive preparation, not full touch gameplay.
8. **Production art:** the underlying M9 world/rigs/animations remain the documented original prototypes. This UI feature does not turn the world into final commercial artwork.

These are intentionally documented rather than treating all aspirational requirements as shipped. Stretch goals were not started.

## 6. Run and reproduce

```sh
npm ci
npm run typecheck
npm run test
npm run build
npm run preview -- --strictPort
# Open the port-4173 live preview. Loading opens the main menu automatically.
```

Browser scripts use optional tooling **outside the project runtime**, consistent with prior verifiers:

```sh
npm install --prefix /tmp/ar0xia-browser --no-audit --no-fund playwright @sparticuz/chromium
AR0XIA_BROWSER_TOOLS=/tmp/ar0xia-browser node scripts/verify-menu-browser.cjs
AR0XIA_BROWSER_TOOLS=/tmp/ar0xia-browser node scripts/verify-menu-data.cjs
AR0XIA_BROWSER_TOOLS=/tmp/ar0xia-browser node scripts/verify-menu-layout.cjs
```

Set `MENU_URL` to override the default `http://127.0.0.1:4173/?backend=webgl2&preset=low&debug=0`. This sandbox needed the AL2023 libraries bundled with Chromium and `LD_LIBRARY_PATH=/tmp/al2023/lib`; extraction instructions and regression commands are in the [evidence README](menu-verification/README.md). Destructive tests use fresh isolated browser profiles, **not your live browser saves**.

## 7. Changed files and next polish

[Complete per-file inventory](menu-changed-files.md) includes every added/changed source, test, script, document and evidence artifact. [Architecture](architecture/menu-and-settings.md) describes each extension point and persistence boundary.

Recommended next polish, **not started**: target-laptop/GPU/physical-controller/a11y audit; profile/cap worst-case menu callbacks; art-directed true cross-dissolve within a measured budget; authored licensed/original music/gallery assets; deliberate persistent resident-meeting journal; broader browser/long-soak testing. No multiplayer/monetization/new engine or new world-content phase was introduced.
