# Menu upgrade — complete changed-file inventory

Compared with branch base `ca14a521eb2b25497320c9c2c6dc822cba9e0b01`. Source, tests, scripts and documentation are listed individually below; every generated evidence file is also named. Build outputs, node_modules and optional browser tooling are not committed.

## Source, configuration, scripts and documentation

| File | Purpose |
| --- | --- |
| `CHANGELOG.md` | Record the interface upgrade separately from historical M9 delivery. |
| `README.md` | Document current interface, controls, evidence links and prototype limits. |
| `docs/architecture/M7-rpg-and-interface.md` | Append the current interface integration note; retain historical architecture. |
| `docs/architecture/M9-connected-regions.md` | Append current interface integration; preserve regional content/streaming design. |
| `docs/architecture/menu-and-settings.md` | Menu ownership, contracts, persistence boundaries, input lifecycle, settings application and explicit gaps. |
| `docs/known-issues.md` | Record interface production, persistence, input and measurement gates. |
| `docs/menu-changed-files.md` | This complete per-file inventory. |
| `docs/menu-completion-report.md` | Functional delivery, screenshots, measured results, reproduced tests and remaining production gates. |
| `docs/menu-verification/README.md` | Evidence index, exact browser/regression commands and optional Chromium library setup. |
| `docs/menu-verification/browser-results.json` | Raw keyboard/100-cycle/menu lifecycle results. |
| `docs/menu-verification/data-results.json` | Raw destructive-data and binding/rollback results. |
| `docs/menu-verification/layout-results.json` | Raw responsive/reduced-motion/gamepad-fixture/contrast checks. |
| `docs/menu-verification/release-results.json` | Final strict checks, source commit and exact compressed asset sizes. |
| `package-lock.json` | Lock the dev-only type declarations. |
| `package.json` | Add build-config Node type declarations as a dev-only dependency; runtime dependencies unchanged. |
| `scripts/menu-test-entry.cjs` | Shared real title-gate/Settings UI navigation for historical gameplay harnesses; no autoplay bypass. |
| `scripts/profile-m8-render-ab.cjs` | Enter real title before the historical render fixture. |
| `scripts/profile-m8.cjs` | Enter real title before gameplay fixture profiling; old measurements are not relabelled. |
| `scripts/profile-m9.cjs` | Enter real title before gameplay profiling; new boot wall time includes automated gate entry. |
| `scripts/verify-m6-browser.cjs` | Enter the real title gate on initial load/reload; original living-world checks retained. |
| `scripts/verify-m7-browser.cjs` | Adapt existing menu selectors/entry and optional smaller software fixture; preserve story/combat/reward assertions. |
| `scripts/verify-m7-production.cjs` | Enter actual title gate and new Pause Inventory action; retain original historical-save/calibration assertions. |
| `scripts/verify-m8-stability.cjs` | Adapt title/settings selectors and preference UI to current menus; retain underlying stability assertions. |
| `scripts/verify-m8-startup.cjs` | Enter real title after retry; validate current per-asset byte progress instead of obsolete weighted global progress. |
| `scripts/verify-m9-browser.cjs` | Enter title on initial/reload/pending-source fixture; configurable output directory preserves historical evidence. |
| `scripts/verify-m9-combat.cjs` | Enter title on boot/reload; configurable evidence destination; combat assertions unchanged. |
| `scripts/verify-menu-browser.cjs` | Actual keyboard-only tour, persistent settings, pause/input assertions, 100 cycles and shutdown. |
| `scripts/verify-menu-data.cjs` | Actual rebinding/rollback/save/backup/export/import/delete/new-journey/wipe tests in an isolated profile. |
| `scripts/verify-menu-layout.cjs` | Responsive bounds, reduced-motion, simulated gamepad glyphs and palette contrast evidence. |
| `src/audio/CombatAudioService.ts` | Minimal master/category gain, early gesture unlock and ended-node cleanup. |
| `src/audio/RpgFeedbackAudio.ts` | Minimal gain and capture-phase gesture unlock for existing procedural feedback. |
| `src/audio/WorldAmbientAudio.ts` | Gesture unlock before menu capture consumes navigation; retain existing ambience synthesis. |
| `src/core/EngineApp.ts` | Wire instance-owned menu ports, presentation-only Title, live settings, legacy-panel routing and safe reload/reset lifecycle. |
| `src/core/EngineEvents.ts` | Add typed menu/settings events. |
| `src/core/FixedStepLoop.ts` | Separate frozen simulation/ticks from live rendering; optional idle hook and scheduler FPS cap. |
| `src/core/input/InputActions.ts` | Expose held lock-on state and optional configurable-adapter binding hook. |
| `src/core/input/InputManager.ts` | Forward typed bindings through the centralized adapter registry. |
| `src/core/input/KeyboardMouseAdapter.ts` | Respect menu/form ownership; live invert-Y/hold-walk; held lock-on; suppress global FOV during UI. |
| `src/gameplay/rpg/RpgPersistence.ts` | Add a default-enabled saving gate so Title cannot manufacture or overwrite gameplay checkpoints. |
| `src/main.ts` | Load/migrate authoritative settings before engine config/bootstrap, preserving URL fixture overrides. |
| `src/rendering/RendererService.ts` | Permit the actual resolution override up to 125%. |
| `src/ui/RpgInterface.ts` | Keep existing RPG panels; add optional semantic navigation routing/current-page readout. |
| `src/ui/UIShell.ts` | Keep real boot/error lifecycle; report per-asset bytes honestly and rotate lore tips. |
| `src/ui/menu/Keybindings.ts` | Pure conflict detection and explicit swap resolver. |
| `src/ui/menu/MenuAudio.ts` | Bounded gesture-unlocked original procedural interface bus and cleanup. |
| `src/ui/menu/MenuBackdrop.ts` | Existing-camera vista/orbit/fade-through/dolly adapter; static Low/reduced-motion path. |
| `src/ui/menu/MenuController.ts` | Pure finite state machine with exported legal edges and typed events. |
| `src/ui/menu/MenuTypes.ts` | Narrow screen/context/engine-port contracts. |
| `src/ui/menu/SaveRepository.ts` | Validated current/backup tools, matching metadata/thumbnail sidecar, safe imports and pure save-card formatting. |
| `src/ui/menu/SettingsStore.ts` | Versioned typed defaults/validation/v1 migration, subscriptions and debounced existing-backend persistence. |
| `src/ui/menu/components/Button.ts` | Semantic vanilla DOM button and typed element factory. |
| `src/ui/menu/components/Dropdown.ts` | Labelled native select. |
| `src/ui/menu/components/KeybindRow.ts` | Real key/mouse capture, swap/cancel and conflict-safe reset. |
| `src/ui/menu/components/Modal.ts` | Trapped cancellable dialog and focus restoration. |
| `src/ui/menu/components/SaveCard.ts` | Honest metadata card and cancellable Blob thumbnail reader. |
| `src/ui/menu/components/Slider.ts` | Native range with labels, formatted values and aria-valuetext. |
| `src/ui/menu/components/Tabs.ts` | ARIA tabs, roving selection and keyboard tab navigation. |
| `src/ui/menu/components/Toggle.ts` | Labelled native switch/checkbox. |
| `src/ui/menu/components/Tooltip.ts` | Native/advisory accessible description. |
| `src/ui/menu/index.ts` | Instance-owned screen loading, input/focus/gamepad, rollback, save presentation, diagnostics and disposal. |
| `src/ui/menu/menu.css` | Original responsive gold/nacre theme, scrims, safe font stack, motion and quality/accessibility fallbacks. |
| `src/ui/menu/screens/CodexScreen.ts` | Real attunements/defeat/boss records; explicit missing-art/resident-history Prototype. |
| `src/ui/menu/screens/CreditsScreen.ts` | Original attribution, dependency notes, reduced-motion credits and held skip. |
| `src/ui/menu/screens/PauseScreen.ts` | Compact real-world pause hub, tracker and safe save/quit. |
| `src/ui/menu/screens/SavesScreen.ts` | Current/backup browser and actual JSON download/file import/delete. |
| `src/ui/menu/screens/SettingsScreen.ts` | Six tabbed preference families, binding controls and data operations. |
| `src/ui/menu/screens/TitleScreen.ts` | Original SVG wordmark, title actions, save card and story composition. |
| `src/world/living/LivingWorldEngine.ts` | Add presentation-only clock/weather/ambience adapter and coordinator save gate; no behavior/quest/physics rewrite. |
| `tests/menu.test.ts` | 207-total-suite contribution: store/migration/storage, FSM edges, binding resolver, formatter/import, simulation pause and title persistence gate. |
| `vite.config.ts` | Inject source build hash with a safe no-git fallback; keep existing preview/build conventions. |

## Every additional evidence artifact

| File | Purpose |
| --- | --- |
| `docs/menu-verification/00-ready-gate.png` | Actual rendered browser screenshot; not generated promotional art. |
| `docs/menu-verification/01-title-fresh.png` | Actual rendered browser screenshot; not generated promotional art. |
| `docs/menu-verification/02-settings-graphics.png` | Actual rendered browser screenshot; not generated promotional art. |
| `docs/menu-verification/03-settings-audio.png` | Actual rendered browser screenshot; not generated promotional art. |
| `docs/menu-verification/04-settings-controls.png` | Actual rendered browser screenshot; not generated promotional art. |
| `docs/menu-verification/05-settings-gameplay.png` | Actual rendered browser screenshot; not generated promotional art. |
| `docs/menu-verification/06-settings-accessibility.png` | Actual rendered browser screenshot; not generated promotional art. |
| `docs/menu-verification/07-settings-data.png` | Actual rendered browser screenshot; not generated promotional art. |
| `docs/menu-verification/08-codex.png` | Actual rendered browser screenshot; not generated promotional art. |
| `docs/menu-verification/09-credits.png` | Actual rendered browser screenshot; not generated promotional art. |
| `docs/menu-verification/10-saves-empty.png` | Actual rendered browser screenshot; not generated promotional art. |
| `docs/menu-verification/11-pause.png` | Actual rendered browser screenshot; not generated promotional art. |
| `docs/menu-verification/12-saves-checkpoint.png` | Actual rendered browser screenshot; not generated promotional art. |
| `docs/menu-verification/13-title-checkpoint.png` | Actual rendered browser screenshot; not generated promotional art. |
| `docs/menu-verification/14-portrait-preparation.png` | Actual rendered browser screenshot; not generated promotional art. |
| `docs/menu-verification/15-accessibility-150.png` | Actual rendered browser screenshot; not generated promotional art. |
| `docs/menu-verification/16-title-final-720.png` | Actual rendered browser screenshot; not generated promotional art. |
| `docs/menu-verification/regression/archive.png` | Actual rendered browser screenshot; not generated promotional art. |
| `docs/menu-verification/regression/bell.png` | Actual rendered browser screenshot; not generated promotional art. |
| `docs/menu-verification/regression/boss-encounter.png` | Actual rendered browser screenshot; not generated promotional art. |
| `docs/menu-verification/regression/browser.json` | Raw successful gameplay regression output, preserving errors/warnings and assertions. |
| `docs/menu-verification/regression/coastal-night-rain.png` | Actual rendered browser screenshot; not generated promotional art. |
| `docs/menu-verification/regression/combat.json` | Raw successful gameplay regression output, preserving errors/warnings and assertions. |
| `docs/menu-verification/regression/driftglass.png` | Actual rendered browser screenshot; not generated promotional art. |
| `docs/menu-verification/regression/hushroot.png` | Actual rendered browser screenshot; not generated promotional art. |
| `docs/menu-verification/regression/loomrest.png` | Actual rendered browser screenshot; not generated promotional art. |
| `docs/menu-verification/regression/m7-story/01-world-journal-hud.png` | Actual rendered browser screenshot; not generated promotional art. |
| `docs/menu-verification/regression/m7-story/02-mira-dialogue.png` | Actual rendered browser screenshot; not generated promotional art. |
| `docs/menu-verification/regression/m7-story/03-real-combat-reward.png` | Actual rendered browser screenshot; not generated promotional art. |
| `docs/menu-verification/regression/m7-story/04-artifact-recovered.png` | Actual rendered browser screenshot; not generated promotional art. |
| `docs/menu-verification/regression/m7-story/05-return-to-mira.png` | Actual rendered browser screenshot; not generated promotional art. |
| `docs/menu-verification/regression/m7-story/06-story-conclusion.png` | Actual rendered browser screenshot; not generated promotional art. |
| `docs/menu-verification/regression/m7-story/07-equipment.png` | Actual rendered browser screenshot; not generated promotional art. |
| `docs/menu-verification/regression/m7-story/08-character.png` | Actual rendered browser screenshot; not generated promotional art. |
| `docs/menu-verification/regression/m7-story/09-inventory.png` | Actual rendered browser screenshot; not generated promotional art. |
| `docs/menu-verification/regression/m7-story/10-journal-history.png` | Actual rendered browser screenshot; not generated promotional art. |
| `docs/menu-verification/regression/m7-story/11-regional-map.png` | Actual rendered browser screenshot; not generated promotional art. |
| `docs/menu-verification/regression/m7-story/12-settings.png` | Actual rendered browser screenshot; not generated promotional art. |
| `docs/menu-verification/regression/m7-story/13-reloaded-journey.png` | Actual rendered browser screenshot; not generated promotional art. |
| `docs/menu-verification/regression/m7-story/14-main-menu.png` | Actual rendered browser screenshot; not generated promotional art. |
| `docs/menu-verification/regression/m7-story/browser-results.json` | Raw successful gameplay regression output, preserving errors/warnings and assertions. |
| `docs/menu-verification/regression/meridian.png` | Actual rendered browser screenshot; not generated promotional art. |
| `docs/menu-verification/regression/production-results.json` | Raw successful gameplay regression output, preserving errors/warnings and assertions. |
| `docs/menu-verification/regression/world-map.png` | Actual rendered browser screenshot; not generated promotional art. |


## Navigation-fix follow-up artifacts

The later requested cleanup revises `src/ui/menu/index.ts`, `src/ui/menu/screens/TitleScreen.ts`, `src/ui/menu/menu.css` and `scripts/verify-menu-layout.cjs`; current presentation/loading details supersede the initial descriptions above. Added:

- `scripts/verify-menu-navigation.cjs`: real click/reload/blocked-download regression for Settings, Codex/Gallery, Credits and core navigation.
- `docs/menu-verification/navigation-fix/README.md`: follow-up verification and reproduction notes.
- `docs/menu-verification/navigation-fix/results.json`: raw navigation results.
- `docs/menu-verification/navigation-fix/title-clean.png`
- `docs/menu-verification/navigation-fix/settings-working.png`
- `docs/menu-verification/navigation-fix/codex-working.png`
- `docs/menu-verification/navigation-fix/credits-working.png`
- `docs/menu-verification/navigation-fix/layout/layout-results.json`
- `docs/menu-verification/navigation-fix/layout/00-ready-gate.png`
- `docs/menu-verification/navigation-fix/layout/16-title-final-720.png`


## Direct-to-menu follow-up artifacts

The later removal of the ready screen updates `src/ui/menu/index.ts`, `src/ui/menu/menu.css`, lifecycle comments in `src/core/EngineApp.ts`, and title entry in `scripts/menu-test-entry.cjs`, `scripts/verify-menu-browser.cjs`, `scripts/verify-menu-data.cjs`, `scripts/verify-menu-layout.cjs` and `scripts/verify-menu-navigation.cjs`. README, changelog, architecture and handoff now identify the automatic Boot → Title flow. Added evidence:

- `docs/menu-verification/direct-title/README.md`
- `docs/menu-verification/direct-title/results.json`
- `docs/menu-verification/direct-title/title-clean.png`
- `docs/menu-verification/direct-title/settings-working.png`
- `docs/menu-verification/direct-title/codex-working.png`
- `docs/menu-verification/direct-title/credits-working.png`
