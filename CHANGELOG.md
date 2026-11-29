# AR0XIA — Development Changelog

## Unreleased — textured Sasha playable avatar

- Replace the playable Wayfarer visual with the user-selected Sasha FBX, converted offline to a self-contained GLB with all three uploaded color textures and a normalized right-hand katana socket. Preserve source files/hashes and record separate model/texture rights uncertainty.
- Repair duplicate FBX bone chains, normalize/index/merge 14 source surfaces into 4, and bake 17 Quaternius CC0 animation clips/aliases onto the actual rig, including movement, jumps, rolls and sword attacks. The four sword aliases are timing variants of one source motion; combat/physics/save data are unchanged.
- Smooth gait phase/rate transitions and loop endpoints; crossfade cleared attack/reaction overrides out so their clamped poses no longer compete with locomotion. Use bounded target-stride speed scaling.
- Pass typecheck, 28 suites / 222 tests, production build, actual decoded-texture checks, keyboard movement/combat/equip and cleanup checks. [Sources, caveats and actual screenshots](docs/sasha-verification/README.md).

## Unreleased — Azure Dragon Katana visual

- Import the user-supplied Azure Dragon Katana GLB from ar0x1/ar0x-assets, preserving exact bytes and original PBR materials. Fit its upper grip/orientation/scale to the existing HandR socket.
- Use the katana visual for the playable sword; rename the starter display label while keeping item IDs, stats, attacks/hitboxes and save compatibility unchanged. Preserve existing fallback and protect against pending-load teardown leaks.
- Record source/hash/rights uncertainty and add source credit; keep the longer HUD name clear of HP/dodge controls.
- Verify typecheck, 27 suites / 216 tests, production build and actual rendered keyboard attacks/equip/disposal. [Evidence and screenshots](docs/katana-verification/README.md).

## Unreleased — grounded flowers and compact quest tracker

- Fix flower distance fade moving instance translations away from the terrain. Fade around per-instance roots and add visible rooted, non-emissive green stems instead of disconnected blossom heads.
- Replace the large quest HUD with a two-line compact title/objective and inline bearing/distance. Clicking opens full journal details; long objectives no longer enlarge the overlay, and waypoint clearing remains available.
- Verify 26 suites / 212 tests, production build, flower rendering/quality changes, quest journal/waypoint interactions and 49px-high desktop/portrait tracker layouts. [Evidence](docs/flowers-tracker-verification/README.md).

## Unreleased — startup health and world visibility fixes

- Start fresh/restored journeys at full final RPG max health, rather than retaining the base combat body’s 120 HP after max HP increases to 240+. In-session stat changes still do not heal.
- Remove rain from automatic weather, legacy restored storms, presentation and ambience. Keep legacy IDs compatible with existing save validators; normalize them to dry cloudy weather.
- Fix instanced grass distance-fade scaling its ground translation; preserve roots through compaction and anchor regional cone-grass bottoms to their random height.
- Reduce base/weather haze and valley mist, with a hard haze-density cap.
- Verify 26 suites / 211 tests, production build and focused browser startup/reload/damage/weather/grass checks. [Evidence and screenshots](docs/world-presentation-verification/README.md).

## Unreleased — direct-to-menu loading

- Remove the ready/press-any-key screen: completing loading now opens the main menu automatically. Normal menu interaction still unlocks audio without blocking navigation.
- Preserve session-resume handling and storage warnings; update browser harnesses to enter through the direct title flow.
- Verify fresh load and reload with no input before Title, all six Settings tabs, Codex/Credits, Saves, New Journey and Pause Settings. Typecheck, 25 suites / 207 tests and production build pass. [Evidence](docs/menu-verification/direct-title/README.md).

## Unreleased — menu cleanup and navigation fix

- Remove the title checkpoint card, right-side story/location labels, top archive/live-world strip and footer build/prototype/navigation hints at user request. Keep the main logo/actions and Support link; checkpoint data remains available under Load / Saves.
- Bundle Settings, Codex/Gallery and Credits with the menu entry instead of fetching separate hashed screen modules, eliminating the reported dynamic-import failure when opening these screens after preview rebuilds. Reload once to replace an already-open older build.
- Verify all six Settings tabs, Codex/Gallery, Credits, reload, Saves, New Journey and Pause Settings with separate screen downloads deliberately blocked. Strict checks: 25 suites / 207 tests; responsive/reduced-motion checks pass. [Latest evidence](docs/menu-verification/navigation-fix/README.md).

## Unreleased — Waterline Archive menus

- Add original live-world title/gesture gate, compact pause hub, six-tab persistent Settings, checkpoint browser/thumbnail/export/import/delete/keep-backup flow, field Codex and credits.
- Preserve RPG content panels, gameplay schemas and canonical keys; separate simulation pause from rendering, with Title-only clock/weather presentation.
- Add typed menu FSM/events, v1→v2 settings migration, conflict-aware gameplay rebinding, graphics rollback, accessible focus/keyboard paths, responsive/reduced-motion/Low fallbacks and bounded procedural UI chimes.
- Verify 207 unit/integration tests, keyboard tour and 100 cycles, destructive save operations, layout/reduced motion, historical saves, original Mira story and M9 regional content/combat.
- Explicit limits: single-camera fade-through rather than true cross-dissolve; music/gallery/residents-met ledger and unsupported combat-camera options remain labelled Prototype/unavailable; no hardware/mobile/controller/a11y certification or hard 1.5ms guarantee.
- Reports: [menu handoff](docs/menu-completion-report.md), [architecture](docs/architecture/menu-and-settings.md), [evidence](docs/menu-verification/README.md).


All notable architectural milestones, systems, and verified changes in **AR0XIA** are recorded in this file (per Master Prompt Quality Rule #9).

---

## [0.9.0] — 2026-11-28 — M9: The Waterline Territories

### Added
- Finite connected Nacreveil Highlands and Tidemark Frontier: 162 streamable 64m cells, original biome/architecture/flora kits, exact world map bounds/region focus, real roads and graded connections.
- Loomrest and Driftglass settlements; Vesna/Ilyan and four supporting scheduled NPCs; two habitat wildlife placements; eight persistent interactive landmarks.
- Two completable regional stories, three side quests, two unique cache items, working sluice/grounding/array states, original dialogue and unique equipment rewards.
- Three distinct prototype enemy archetypes, an elite and the Flood Warden's deterministic three-attack boss foundation through existing combat/hit detection/dodge systems.
- Versioned backward-compatible world/RPG persistence, region discovery/transition events, regional central-weather/ambient mix offsets, content manifests/provenance and production guide.
- Terrain seam/normal/skirt, content validity, quest/reward/save and pending-enemy cancellation tests; actual production content/combat/legacy-save checks, profiling and eight-cycle evidence.

### Fixed / preserved
- Stop regional enemies falling through unloaded terrain; freeze simulation/targetability until collision cells are resident.
- Await enemy model sources before allocating ECS/physics; own and cancel pending encounter systems on shutdown/unload; shared resources release correctly.
- Remove world-position clamp to the original basin; retain original M7 quest branches, combat, equipment, map bearings, pause/input, and historical M6 actor records.
- Correct invalid regional reward ID found by real quest testing; guaranteed boss XP/defeat key is not blocked by consumable stack limits.
- Shared analytic terrain normals and hidden skirts seal mismatched subdivisions; existing inner basin is not rebuilt.

### Remaining gates
- All new art/variant rigs are honest replaceable original prototypes. No commercial-content completeness claim, hardware FPS guarantee, worker terrain pipeline, full ocean/swimming or underground portal world. See M9 report and measured cell-mount spikes. **Stop after M9.**

## [0.8.0] — 2026-11-28 — M8: Optimization & Polish

- Audited/profiled the actual game before optimizing; source-preserving grass compaction reduces submitted triangles, calm AI uses distance cadence, navigation/streaming/hot-loop allocation work is bounded/reused.
- Persisted validated real graphics/mute/resolution settings, retained HUD controls, isolated live-character portrait, monotonic accessible boot progress and explicit reload recovery.
- Fixed Three r187 removed-actor retention with Object3D instance disposal (shared geometry/materials remain source-owned), skeleton and VFX cleanup, renderer failed-init cleanup.
- 23 suites/85 tests and actual dev/production regression; repeated streaming/teardown and failure/retry tests. SwiftShader timings were inconsistent; no invented GPU/hardware FPS win. [Report](docs/M8-completion-report.md).

## [0.7.0] — 2026-11-28 — Milestone M7: The Unsent Season

### Added
- Independent data-driven quest, inventory/equipment, progression, reward and deterministic dialogue domains; typed engine adapter and UI events. No new runtime dependency.
- Finished original Mira/Helios/Unsent Seed opening with branching conclusion; Oren well survey, unique-landmark atlas and real M6 evening-gathering survey.
- Nine original items spanning six categories, stack/capacity/ownership rules, filtering/sorting/inspection/healing/discard, three real equipment slots and ten XP levels.
- Actual combat stat integration, stable one-time enemy/discovery/artifact/quest/event rewards and persistent story choices/history/pinning.
- Atlas-styled HUD, journal, inventory, equipment, world-backed actual-model character screen, accurate regional SVG map/waypoints, pause/menu/settings/save/continue flow and original synthesized feedback.
- Validated checksummed RPG schema-1 IndexedDB current/backup saves, debounced changes and moved-position checkpoints; independent namespace preserves M6.
- 15 domain tests, complete rendered browser flow/screenshots, production/historical-M6-save checks and 17-section report.

### Changed / Fixed
- Central semantic interface input remains responsive while paused; UI clears and suppresses gameplay, traps focus and restores its own context. Tab visibility cannot resume under a menu.
- Reuse existing attached weapon GLB, health/resistance/damage service, real NPC/landmark/defeat events, M6 world events and shared save adapter.
- Restore saved discoveries into existing landmark visuals/attunements; show real equipped weapon name; shared mute immediately silences existing ambience.
- Update the inhabited-village notice, engine/package/lockfile/title to version 0.7.0. Prior systems/assets retained.

### Verified
- Strict typecheck; **22 suites / 73 tests** (all 58 prior tests retained); production build passes.
- Real keyboard/DOM flow accepts, fights, recovers, returns, rewards and exactly reloads; all four surveys complete. No verifier assignments to objectives/XP/inventory/HP.
- Measured heavy damage 54→88, incoming hit 22→19, infusion +90 HP; no duplicate reward on terminal/Mira revisit after reload.
- Production restores the genuine historical M6 save with all 24 actor identities, exposes working Inventory, excludes M6 developer controls/bridge, and preserves calibration boot. Zero captured page/console errors; main run retains four software-driver warnings.

### Boundaries
- Prototype mesh reuse, no separate head/body wearables or voice recordings, world-backed rather than isolated portrait, bearing rather than pathfinding map, session-local settings/waypoints/current HP. See report for full limits and software-rendering test caveats.
- **Stopped after M7. M8 requires explicit approval.**

---

## [0.6.0] — 2026-11-28 — Milestone M6: Living World Engine

### Added
- Modular `src/world/living/` coordinator, centralized configurable world clock, smoothly blended five-state weather, persistent world events, actor records/ECS identities, local navigation, behavior profiles and distance-tiered simulation.
- Six humanoid residents with configurable morning/work/evening/night routines, social greetings/conversations, event perception/investigation, rain shelter, schedule recovery and F greeting readiness (no full dialogue/quests).
- Eight original animated Moonharts and ten Skyfinches: roaming, feeding, dry-bank drinking, rest/night/weather response, loose group home ranges, proximity/combat disturbance and flight.
- Original generated `windchime-civilian.glb` (seven clips), `aurelia-moonhart.glb` (six bones/three clips), and `crested-skyfinch.glb` (three bones/two clips). Added deterministic M6 generator to `generate:assets`.
- Continuous sun/sky/daylight/night/fog integration, daylight-responsive settlement emissive windows/lamps, weather-responsive grass wind, terrain wetness/roughness and rain water-wave/foam response; fixed-capacity local rain curtain.
- Functional daily drinking-herd, evening settlement circle and storm-shelter events, with active/completed cleanup and persisted daily recurrence rules.
- Real asynchronous living-model acquisition/release (two in-flight loads), physics capsule activation, 65/135m simulation tiers with hysteresis, 155/185m visual load/release distances and 12s grace; persistent actor state survives unloading. Chunk diagnostics explicitly separate resident static world from living visual/physics state.
- Versioned/checksummed/validated IndexedDB current+backup checkpoints, autosave/coalesced writes, corrupt-save fallback and storage-failure-safe behavior.
- Ten bounded original procedural ambient audio voices with distance attenuation, view-relative stereo placement, rain/time/biome mixing, gain normalization, gesture unlock, mute/volume and visibility lifecycle; PCM buffers tracked by AssetManager.
- Development-only world inspection/time/weather/checkpoint tools, living telemetry, greeting HUD, screenshot/browser verification script and architecture/report documentation.

### Changed / Fixed
- M4 exploration yields F interaction to a nearby NPC without duplicating landmark actions. Existing movement, combat, camera and calibration remain available.
- Existing lighting presets set centralized world-clock hours when M6 is active; toolbar shows actual hour/weather.
- Fixed an unreachable resident work target inside the village well; residents now reach night rest points and the watch remains working.
- Replaced removed Three.js `PCFSoftShadowMap` with supported `PCFShadowMap`.
- Package/config/title/lockfile synchronized to `0.6.0`.

### Verification
- Strict typecheck, **21 suites / 58 tests**, and production build pass; 11 new M6 tests cover time/weather, routines, wildlife, events, save validation/backup, audio intent, real assets/navigation, streaming/restore/teardown and CPU regression.
- Actual SwiftShader WebGL2 browser checks: greetings, player movement/attack initiation, night lighting/rest points, rendered rain/fog, wildlife disturbance, 24→0→24 living visual unload/re-entry, running 10-voice audio graph, exact IndexedDB snapshot reload; **zero captured page/console errors**. Four software-driver performance warnings are recorded, not hidden.
- Warm browser fixed+postUpdate CPU probe with all 24 living visuals, player and five combat enemies: **600 samples, mean 0.905ms / p95 1.50ms / max 9.20ms**. Excludes rendering/app-level HUD/audio hardware; not FPS or a device guarantee.
- Production living world and M1 calibration both boot without captured errors; new developer panel/bridge absent in production. Detailed evidence in `docs/M6-verification/`.

### Explicit limitations
- M4 static terrain/landmarks/vegetation remain resident; no new geography, worker terrain streaming or complete region eviction. Five existing combat enemies retain their M5 lifecycle.
- Prototype art/clips, outdoor rest/shelter points, simple local navigation/group behavior, local rain without roof occlusion, synthesized rather than recorded ambience. WebGPU/hardware GPU/mobile/audio-quality acceptance remains future validation.

---

## [0.5.0] — 2026-11-28 — Milestone M5: Combat Engine, Player Attacks & Enemy AI

### Added
- Modular `src/gameplay/combat/` contracts, weapon definitions and `HandR` attachment, shared health/poise/shield/resistance service, Rapier hurtbox melee queries and lock-on targeting.
- Three-stage buffered light combo, heavy strike, directional two-charge dodge with i-frames, hit reactions, defeat and `[R]` revive; authoritative fixed-step active damage windows and per-swing deduplication.
- Original generated Astral Blade GLB and 15-bone Hollow Aether Construct GLB (7 clips); Wayfarer expanded to 14 clips. Test weapon and enemy are explicitly flagged as temporary prototypes.
- Five regional constructs with nine-state AI (idle/patrol/detect/alert/approach/attack/recover/staggered/defeated), 0.44-second attack preparation, pursuit/aggro limits and timed respawn.
- Sunbreeze Proving Ring flat terrain clearing and batched stonework; appended diagnostic camera vista.
- Pooled combat HUD, slash/ring/impact VFX, gesture-unlocked procedural WebAudio combat SFX, per-instance TSL hit/telegraph flashes, and combat debug telemetry.
- Seven M5 tests across two new suites: buffered combo/cleave/heavy, i-frame evasion/revive, real event-based RMB gestures, health validation, real GLB socket/rig loading and all AI states, targeting/range release, full-world CPU budget and zero tracked-asset teardown.

### Changed / Fixed
- Configurable combat keybindings without changing Shift sprint or F interaction. Unlocked RMB distinguishes short click from drag; blur clears pending RMB clicks to prevent phantom lock-on.
- Physics hurtbox collision groups and LOS queries; character overrides, animation clip overrides, bone socket lookup, and lock-on camera framing.
- Application metadata and lockfile synchronized to `0.5.0`; preserved M1 calibration and M1–M4 regression tests.

### Verification and limits
- Strict typecheck, **19 suites / 47 tests**, and production build pass (see M5 report for final verification).
- Headless High world + five patrolling constructs: 120 steps, representative mean **0.674 ms**, p95 **0.916 ms**; **46 visible mesh batches**, **904 colliders**. This fixture excludes player, renderer, HUD and audio; mesh counts are not measured GPU draw calls.
- Zero remaining `AssetManager` residents/accounted bytes after teardown. Browser rendering, actual GPU performance, audible sound quality and mobile combat remain manual validation items; no Chromium binary is installed.

---

## [0.4.0] — 2026-11-28 — Milestone M4: First Playable Open-World Region (*Aurelia Resonance Basin*)

### Added
- **Region 01 World Architecture (`src/world/RegionConfig.ts`, `src/rendering/environment/TerrainHeightfield.ts`):**
  - Expanded playable open world from `240 m × 240 m` to **`576 m × 576 m` (`9 × 9 = 81` M0-standard `64 m × 64 m` spatial chunks)** with a `1,750 m` distant alpine horizon ring, `2,200 m` sky dome, and natural topographic outer rim boundaries while preserving 100% of M1, M2, and M3 landmarks and `MovementTestCourse`.
  - Sculpted **7 interconnected, walkable geographic areas**: **Sunbreeze Grasslands** (central meadows & crossroads), **Whisperwood Forest** (southwest multi-species canopy & Heartwood Glade), **Crownpeak Highlands** (northwest `+24.4 m` summit & walkable `< 43°` switchback trail), **Silverveil Falls & Mirrorpool** (`15.0 m` northern waterfall escarpment, headwater stream, foaming plunge pool, continuous river, lake widening, arched stone bridge, and two shallow stepping-stone fords), **Astral Waystone Citadel** (multi-tier ancient limestone ruins & star-compass acropolis), **Helios Aether Relay Spire** (eastern `+13.5 m` futuristic harmonic stabilizer array & graded alloy ramp), and **Windchime Hamlet** (southeast riverside timber-and-plaster village, wishing-well plaza & warm lanterns).
- **Original M4 `.glb` World Assets (`scripts/generate-m4-world-assets.mjs`, `public/assets/models/`):**
  - Deterministically generated original binary glTF 2.0 environmental models `helios-aether-spire.glb` (`36,344` bytes) and `windchime-cottage.glb` (`55,688` bytes) and registered them in `ENVIRONMENT_ASSET_MANIFEST`.
- **Multi-Biome TSL Shaders, Waterfall Shader & Player-Tracked Shadows (`src/rendering/`):**
  - Upgraded `MaterialLibrary` terrain TSL shader with a `256 × 256` RGBA biome & 6-route pathway splat `DataTexture` plus reusable TSL node materials for futuristic Aether-alloy pylons, anime cottage plaster/timber, and warm emissive lanterns.
  - Upgraded `WaterMaterial` with waterfall plunge-pool foam and `createStylizedWaterfallMaterial` (dual-speed scrolling vertical curtain, crest & plunge foam, cyan Aether sheen) seamlessly joining the upper headwater stream to the lower valley river.
  - Added texel-snapped `LightingAndAtmosphereSystem.updateFocusTarget` so directional sun shadows follow the player cleanly across the entire `576 m` basin, and expanded `DiagnosticCameraSystem` bounds (`278 m`) with `8` curated regional `[V]` vistas.
- **Art-Directed Multi-Species Instanced Flora & Batched Landmarks (`src/world/RegionFloraSystem.ts`, `src/world/RegionLandmarksSystem.ts`):**
  - Added `8` GPU `InstancedMesh` regional flora batches (highland pines, spirit-blossom trees, wildflower clusters with distance-LOD scale fade, understory shrubs, 5-frond forest ferns, and mossy fallen logs) with Rapier trunk/log colliders and automatic path/village/landmark clearings.
  - Built regional landmarks with `5` material-merged static geometry batches, `1` `InstancedLandmarkBeacons` mesh for all `7` interactive resonance crystals, `2` Helios ECS counter-rotating gyro-rings, arched stone bridge colliders, and invisible deep-water safety boundaries — holding the entire `81`-chunk world + rigged character to **`43` total draw calls**.
- **Exploration Interaction (`[F]`), HUD Discovery Feedback & Audio Preparation (`src/world/ExplorationSystem.ts`, `src/world/EnvironmentAudioPrep.ts`, `src/ui/UIShell.ts`):**
  - Implemented `ExplorationSystem` (`postUpdate`) tracking `64 m` chunk coordinates, `7`-zone discovery transitions, proximity prompts, and `[F]` (`interactJustPressed`) resonance stele/terminal attunement (`7` lore landmarks), surfaced via a Zone Discovery Banner, `[F]` Interaction Prompt pill, Lore Toast, and `Zone / Chunk` HUD telemetry.
  - Added `ENVIRONMENT_AUDIO_MANIFEST` and continuous zero-GC spatial mix weights across `5` ambience categories (`wind`, `forest-ambience`, `waterfall-river`, `settlement-ambience`, `ruins-ambience`), transparently documenting `procedural-ready-awaiting-licensed-stem` status.
- **Verification & Documentation:**
  - Expanded Vitest suite from `16` files (`37` tests) to **`17` files (`40` passing tests)** (`tests/world/M4RegionAndExploration.test.ts`) and documented M4 architecture in `docs/architecture/M4-first-playable-region.md`.

---

## [0.3.0] — 2026-11-28 — Milestone M3: Playable Anime Character, Third-Person Camera & Movement System

### Added
- **Original Rigged Anime Character Asset & Generator (`scripts/generate-m3-character.mjs`, `public/assets/models/ar0xia-wayfarer-prototype.glb`):**
  - Deterministically generated `517 KB` binary glTF 2.0 rigged anime humanoid prototype (*AR0XIA Wayfarer Prototype*: `1.71 m` tall, `+Z` forward, `Y = 0` ground origin, `20`-bone humanoid skeleton with cape/scarf/hair secondary bones, vertex-colored stylized anime outfit, and `7` authored skeletal `AnimationClip`s: `Idle`, `Walk`, `Run`, `Sprint`, `JumpStart`, `Airborne`, `Land`).
  - Added `instantiateSkinnedGltfScene` (`SkeletonUtils.clone`) to `EnvironmentAssetPipeline` and GPU-skinning-compatible `createAnimeCharacterMaterial` (TSL Fresnel sky-rim highlight) to `MaterialLibrary`.
  - Added `CharacterVisualRig` (`src/character/CharacterVisualRig.ts`) decoupling the visual glTF `SkinnedMesh` from movement & physics controllers for drop-in production model replacement, with a rigged multi-bone mannequin fallback if network asset loading fails.
- **Rapier 3D SIMD Physics Foundation (`src/physics/CollisionGroups.ts`, `src/physics/PhysicsWorld.ts`):**
  - Integrated `@dimforge/rapier3d-simd-compat@0.21.0` inside fixed-step ECS (`PhysicsWorld`, priority `20`), separated into a dedicated `vendor-rapier` Rollup chunk.
  - Defined 16-bit collision bitmasks (`TERRAIN`, `STATIC_PROP`, `LOW_OBSTACLE`, `PLAYER`, `CAMERA_PROBE`, `SENSOR_TRIGGER`, `CHARACTER_HURTBOX`).
  - Built `CharacterPhysicsController` wrapping Rapier's `KinematicCharacterController` (`radius = 0.32 m`, `height = 1.72 m`, `maxSlopeClimb = 46°`, `minSlopeSlide = 50°`, `autostep = 0.38 m × 0.24 m`, `snapToGround = 0.32 m`) plus zero-allocation ray + sphere-cast camera obstruction queries.
- **State-Driven Character Locomotion & Orientation (`src/character/`):**
  - Implemented `CharacterStates`, `CharacterComponents`, `CharacterControllerSystem`, and `CharacterVisualSyncSystem` supporting `idle`, `walk`, `run`, `sprint`, `jump`, `fall`, and `land`.
  - Added camera-relative 8-way & analog directional movement, smooth acceleration/deceleration (`2.4 / 5.8 / 8.8 m/s`), coyote time (`120 ms`), jump input buffering (`120 ms`), slope climbing & steep-cliff sliding, ceiling bonk cancellation, and shortest-arc smooth character yaw rotation (`13.5 rad/s` ground / `6.5 rad/s` air).
  - Pre-wired `ICharacterStateOverrideHandler` extension hook for future M4–M6 states (`dodge`, `climb`, `swim`, `combat`, `ability`, `interact`, `stunned`, `knockback`).
- **Reusable Skeletal Animation Controller (`src/animation/CharacterAnimationController.ts`):**
  - Built `THREE.AnimationMixer` state machine with case-insensitive clip alias binding, smooth `crossFadeTo` blending, velocity-proportional `timeScale` synchronization to prevent foot sliding, and deterministic `uncacheRoot` cleanup.
- **Independent Third-Person Spring-Arm Camera (`src/character/ThirdPersonCameraSystem.ts`):**
  - Implemented smooth over-shoulder third-person follow camera with configurable mouse orbit sensitivity, vertical pitch clamping (`[-20.6°, +70.0°]`), scroll-wheel zoom (`[1.75 m, 9.50 m]`), pointer-lock + drag-orbit support, and Rapier sphere-cast wall/terrain obstacle avoidance without clipping or snapping.
  - Preserved M1/M2 `DiagnosticCameraSystem` free-orbit camera accessible live via `[M]` or `?camera=free-orbit`.
- **Configurable Input System Upgrade (`src/core/input/`):**
  - Added centralized, runtime-rebindable `KeyBindingsConfig` (`DEFAULT_KEY_BINDINGS`), hold-to-walk (`Alt` / `Z`), toggle-walk (`C`), sprint (`Shift`), jump (`Space`), camera mode toggle (`M`), pointer-lock management, and complete state reset on window blur / tab switch.
- **Dedicated Movement Testing Grounds in M2 Valley (`src/rendering/environment/MovementTestCourse.ts`, `AnimeEnvironmentScene.ts`):**
  - Integrated the **Wayfarer Ruin Training Grounds** into the Eastern Riverside Terrace of the M2 valley (`9 m × 9 m` calibration courtyard pad, `16°`/`30°`/`42°`/`58°` slope ramps, `3 × 0.26 m` autostep stairs, `+0.85 m`/`+1.65 m`/`+2.45 m` jump platforms, slalom pillars, `2.55 m` overhead lintel arch, camera-occlusion wall, and boulder mounds), pre-merged by material into just **3 GPU draw calls** (`21` total valley draw calls!) alongside exact `128×128` terrain trimesh & ruin Rapier colliders.
- **Verification & Documentation:**
  - Expanded automated Vitest test suite from `12` files (`30` tests) to **`16` files (`37` passing tests)** and documented M3 architecture in `docs/architecture/M3-character-camera-and-physics.md`.

---

## [0.2.0] — 2026-11-28 — Milestone M2: Advanced Rendering Foundation & Environment Pipeline

### Added
- **Lighting & Atmospheric System (`src/rendering/LightingAndAtmosphereSystem.ts`):**
  - Multi-light open-world rig combining directional sunlight (`PCFSoftShadowMap` with `1024²` / `2048²` / `4096²` shadow cascades across presets), hemisphere sky-ground bounce fill, ambient shadow-floor lift, and an opposite-azimuth anime sky-rim light.
  - Procedural `32×16` equirectangular sky reflection probe (`scene.environment`) dynamically updated per lighting mood.
  - Custom TSL sky dome shader with zenith-to-horizon gradient, crisp solar disc, Mie forward-scatter halo, and drifting high-altitude cirrus wisps.
  - Custom TSL `scene.fogNode` combining distance haze, low-elevation valley mist, and forward solar aerial perspective.
  - Four instant uniform-driven time-of-day lighting moods (`morning`, `midday`, `golden-hour`, `twilight`) toggled via `[T]` or `?mood=`.
- **Material & TSL Shader Pipeline (`src/rendering/MaterialLibrary.ts`, `src/rendering/WaterMaterial.ts`):**
  - Multi-biome TSL valley terrain shader blending shoreline sand, highland clover-emerald meadow, slope-masked slate rock, and drifting cloud shadows.
  - Stylized anime weathered stonework shader using a procedural tileable `256×256` carved-stone `DataTexture`, upward moss blending, and Fresnel silhouette rim lighting.
  - Pulsing TSL resonance crystal shader, faceted mossy boulder shader, `850 m` distant mountain ridge shader, and reusable standard PBR material preset.
  - Reusable TSL `createStylizedWaterMaterial` featuring dual-wave vertex displacement, analytical ripple normals, shallow-turquoise to deep-sapphire channel ramp, shoreline foam, and preset-scalable wave detail.
- **Instanced Vegetation Foundation (`src/rendering/VegetationSystem.ts`):**
  - Up to `16,500` 3-blade tapered anime grass tufts rendered in **1 `InstancedMesh` draw call** with TSL traveling wind gusts, terrain-aligned normals, and distance-based blade tapering.
  - Up to `110` stylized anime trees (branched trunks + 4-lobe sphericalized-normal foliage crowns) rendered in **2 `InstancedMesh` draw calls** with $O(1)$ preset scaling across `Low` / `Medium` / `High` / `Ultra`.
- **Environment Asset Pipeline (`src/assets/EnvironmentAssetPipeline.ts`, `scripts/generate-m2-assets.mjs`):**
  - Integrated `GLTFLoader` + `MeshoptDecoder` + `KTX2Loader` (Basis Universal `.js`/`.wasm` GPU transcoders) atop AR0XIA's ref-counted `AssetManager`.
  - Added streaming byte-level `assets:progress` events, concurrent load deduplication, `instantiateGltfScene` shared-VRAM cloning, and deep GPU hierarchy disposal.
  - Generated original binary glTF 2.0 sanctuary asset `public/assets/models/ancient-waystone-arch.glb` (`15,584` bytes).
- **Anime Open-World Environment Test Scene (`src/rendering/environment/`):**
  - `TerrainHeightfield` & `AnimeEnvironmentScene`: `240 m × 240 m` rolling valley hills, `850 m` distant mountain amphitheater, carved meandering river & sanctuary pool, instanced boulders & ford stepping stones, instanced meadow grass & anime tree groves, `.glb` Ancient Waystone Sanctuary & Riverside Shrine, and ECS fixed-step hovering resonance crystals (`18` color-pass draw calls total!).
- **Upgraded Rendering Config, Camera, UI & Diagnostics:**
  - `RendererService`: Configurable FOV (`38°–85°`, `[` / `]` keys or `?fov=`), `resolutionScale × DPR` management, and zero-extra-pass TSL ACES Filmic + saturation `CustomToneMapping`.
  - `DiagnosticCameraSystem`: Curated scenic viewpoints (`[V]`) and optional ground-height clearance clamping.
  - Preserved 100% of M1 `VerificationEnvironment` accessible via `?scene=calibration`.
  - Expanded Vitest suite from `7` files (`19` tests) to **`12` files (`30` passing tests)** plus architecture docs in `docs/architecture/M2-rendering-and-environment.md`.

---

## [0.1.0] — 2026-11-28 — Milestone M1: Project Foundation & Core Runtime

### Added
- **Project Toolchain & Build Configuration:**
  - Initialized `package.json` with minimal pinned dependencies (`three@0.187.0`, `@types/three@0.187.0`, `typescript@5.9.3`, `vite@6.4.6`, `vitest@5.1.2`).
  - Configured strict TypeScript (`tsconfig.json`: `strict`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`, `noUnusedLocals`, `noUnusedParameters`) and ES2022 Rollup chunking (`vite.config.ts`) bound to `0.0.0.0:5173` with `allowedHosts: true` for live preview compatibility.
- **Centralized Configuration (`src/config/EngineConfig.ts`):**
  - Implemented `low`, `medium`, `high`, and `ultra` graphics presets (controlling DPR cap, shadows, shadow-map resolution, exposure, fog density, and far plane) plus URL query overrides (`?backend=`, `?preset=`, `?debug=`, `?grid=`).
- **Core Engine & Lifecycle (`src/core/`):**
  - `EngineApp`: Top-level lifecycle state machine (`uninitialized → booting → running ↔ paused → disposed`), Page Visibility tab-blur auto-pause/resume, and HMR/`beforeunload` deterministic teardown.
  - `FixedStepLoop`: `60 Hz` fixed-timestep simulation accumulator separated cleanly from interpolated `Render` execution (`alpha` factor), `maxSubSteps = 4` & `0.1 s` spiral-of-death delta clamp, and zero-GC `Float32Array` rolling FPS / frame-ms / p95 telemetry.
  - `EventBus` & `EngineEvents`: Strongly typed pub/sub and deferred event queue.
  - `RuntimeErrorReporter`: Global `window.onerror`, `unhandledrejection`, and GPU error/device-lost capture with bounded diagnostic history.
- **Generational Sparse-Set ECS (`src/core/ecs/`):**
  - Packed 32-bit `EntityId` (`20-bit index + 12-bit generation`) catching stale destroyed handles in $O(1)$, swap-and-pop dense `ComponentStore`, zero-allocation `each`/`each2` joins, and priority-sorted `preUpdate → fixedUpdate → postUpdate → render` system phases.
- **Device-Agnostic Input Foundation (`src/core/input/`):**
  - Normalized `InputSnapshot` (`moveX`, `moveY`, `elevateY`, `lookDeltaX/Y`, `zoomDelta`, edge-triggered actions), `InputContext` focus stack (`gameplay` vs `ui`), `KeyboardMouseAdapter` with blur reset, and pluggable `IInputAdapter` contract ready for future Android/mobile touch controls.
- **Asset Management Foundation (`src/assets/AssetManager.ts`):**
  - Reference-counted `acquire()` / `registerImmediate()` / `handle.release()` lifecycle, concurrent in-flight load deduplication, accounted byte tracking, and deterministic disposal at `refCount === 0`.
- **Rendering Initialization & Verification Environment (`src/rendering/`):**
  - `RendererService`: Async `THREE.WebGPURenderer` (`three/webgpu`) bootstrap with automatic and defensive `WebGL2` fallback, preset-clamped `devicePixelRatio`, `ResizeObserver` viewport sync, `ACESFilmicToneMapping`, `PCFSoftShadowMap`, and per-frame GPU diagnostics (`drawCalls`, `triangles`, `geometries`, `textures`, `programs`, `gpuMemoryBytes`).
  - `VerificationEnvironment`: Self-contained, disposable M1 calibration scene (vertex-gradient sky dome, `FogExp2`, `64 m × 64 m` checker ground, directional sun + hemisphere fill light, toggleable `64 m` chunk grid + XYZ triad + `1.75 m` human-scale post, and ECS fixed-step interpolated test primitives) with 100% of GPU assets tracked and disposed via `AssetManager`.
  - `DiagnosticCameraSystem`: Smooth orbit, wheel zoom, camera-relative WASD/QE pan, and `R` reset system.
- **UI Shell & Developer Diagnostics (`src/ui/UIShell.ts`, `src/debug/PerfDebugOverlay.ts`):**
  - Boot splash transition, quick-action runtime toolbar, fatal/recoverable error banner, and `4 Hz` throttled telemetry HUD (`F3` toggle).
- **Automated Verification Suite (`tests/`):**
  - 7 test suites (19 passing assertions) covering `EngineConfig`, `EventBus`, `FixedStepLoop`, `World` ECS, `InputManager` (including mock touch adapter), `AssetManager` deduplication/ref-counting, `VerificationEnvironment` zero-leak teardown, `DiagnosticCameraSystem`, and `RuntimeErrorReporter`.

---

## [0.0.1] — 2026-11-28 — Milestone M0: Technical Research & Architecture

### Added
- Completed 8-deliverable technical research and system architecture specification in `docs/M0-technical-research/` (`01` through `08`, `index.md`, and `references.md`), freezing ADRs `01`–`08`.
