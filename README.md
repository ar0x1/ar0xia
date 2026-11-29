# AR0XIA

An original stylized anime open-world action RPG built for the modern web (**PC-first; mobile preparation only**, hybrid streaming world).

---

## Current Milestone Status

| Milestone | Title | Status |
| --- | --- | --- |
| **M0** | Technical Research & Architecture | **Completed** |
| **M1** | Project Foundation & Core Runtime | **Completed** |
| **M2** | Advanced Rendering Foundation & Environment Pipeline | **Completed** |
| **M3** | Playable Anime Character, Third-Person Camera & Movement System | **Completed** |
| **M4** | First Playable Open-World Region (*Aurelia Resonance Basin*) | **Completed** |
| **M5** | Combat Engine, Player Attacks & Enemy AI | **Completed** |
| **M6** | Living World, NPCs, Wildlife, Weather & Simulation | **Implemented & verified; see remaining production limitations** |
| **M7** | Quests, Story, Inventory, Progression & Game UI | **Implemented & verified; [report](docs/M7-completion-report.md)** |
| **M8** | Performance Optimization & Visual Polish | Implemented/tested; [measured limitations](docs/M8-completion-report.md) |
| **M9** | Connected World Expansion | Playable prototype content implemented/tested; [report](docs/M9-completion-report.md) |
| **Interface upgrade** | Waterline Archive menus | [Functional implementation and verification](docs/menu-completion-report.md); production gates explicit |
| **Next phase** | Further content/production work | **Not started — explicit approval required** |

---

## Current gameplay fixes

Journeys now start at full level/equipment-adjusted health. Rain is removed (old storm saves load as dry cloudy weather), distance-faded grass stays anchored to its ground roots, and fog/mist are substantially lighter. [Verification and screenshots](docs/world-presentation-verification/README.md): typecheck, **26 suites / 211 tests**, production build and focused browser checks pass. Historical milestone rain screenshots below describe earlier builds.

Flowers now use the same root-anchored distance fading and have visible stems. The quest HUD is a compact two-line tracker; click it or press **L** for full quest details. [Flower/tracker evidence](docs/flowers-tracker-verification/README.md): **212 tests** and focused rendering/HUD interaction checks pass.

The playable avatar now uses **Sasha**, with all three user-uploaded textures, a repaired/normalized skeleton, smooth animation blending and retargeted **Quaternius CC0** movement/combat clips. The katana follows the new hand rig. **222 tests**, production build and real browser texture/movement/attack checks pass. [Source, screenshots, reproduction and rights limitations](docs/sasha-verification/README.md).

The playable sword now uses the user-supplied **Azure Dragon Katana** GLB with its original blue/silver materials and an adjusted right-hand grip. Combat balance and saved item IDs are unchanged. [Source, verification and screenshots](docs/katana-verification/README.md): **216 tests** and real keyboard light/heavy attack checks pass.

## Waterline Archive — Main Menu, Pause & Settings

After loading, the game opens directly at the live-world **main menu**, with no press-any-key screen. Continue/New Journey, current/backup saves, a six-tab Settings page, discovery/defeat Codex and credits share an original gold/nacre interface. **Esc** opens the compact pause hub; existing RPG panels and canonical gameplay keys remain intact. Menus freeze gameplay ticks while rendering continues; the world clock runs only in the Title-origin flow, not Pause.

Real preferences use a migrated/versioned IndexedDB store. Graphics changes preview with ten-second rollback; checkpoint export/import, thumbnails, backup load, keep-backup New Journey and typed journey reset are functional. **Prototype/limits:** no soundtrack or gallery artwork/residents-met history is invented; vista transitions are single-camera fade-through; hardware frame cost, full accessibility and physical controller certification remain open.

[Completion report and screenshots](docs/menu-completion-report.md) · [Architecture](docs/architecture/menu-and-settings.md) · [Browser evidence/reproduction](docs/menu-verification/README.md) · [Every changed file](docs/menu-changed-files.md)

| Menu controls | Action |
| --- | --- |
| First normal menu click / key interaction | Unlock browser audio; no separate ready screen |
| Esc | Pause / close one layer / return |
| ↑ ↓ or W S | Move menu selection |
| Enter / Space | Confirm; native controls retain their standard behavior |
| Tab / Shift+Tab | Cycle controls, trapped within the menu/dialog |
| Q / E or [ / ] | Switch Settings tabs when navigating tab/page controls |
| I / L / B / H / Y in gameplay | Inventory / quests / character / equipment / atlas |
| Gamepad menu input | API path implemented; only simulated glyph/navigation fixture tested |

Strict typecheck, **25 suites / 207 tests**, build and real browser keyboard/data/layout plus original/regional gameplay regressions passed. No new world-content phase or stretch goal was started.

---

## M9 — The Waterline Territories

The world now has **three connected 576×576m territories** (~0.995km² total): the original Aurelia Basin, **Nacreveil Highlands** to the north, and **Tidemark Frontier** to the east. Both additions contain playable content, not scene-selection mockups: **Loomrest** and **Driftglass Anchorage**, six scheduled residents, eight interactions, two regional stories, three side quests, cache collectibles, mechanisms, three enemy archetypes, an elite and the **Flood Warden** boss.

**How to explore:** follow the northern river road through **(24, −288)** to find Vesna at Loomrest **(−42, −428)**; follow the eastern relay road through **(288, −44)** to find Ilyan at Driftglass **(438, 34)**. Residents follow schedules, so positions vary slightly. **Y** opens the expanded map with region focus and bearings. **F** talks/inspects; Vesna's Warden briefing starts the boss side quest. The first region and Mira's original opening remain available.

New terrain/props/collision/encounters actually unload, while persistent discoveries, quests, NPC records, caches and boss defeat survive transitions and reload. The approved basin shell stays resident. Schema-1 RPG/M6 saves remain readable. Low/Medium/High/Ultra, internal resolution and mute settings are real and persistent.

**Scope honesty:** two **playable prototype regions**, not final production art or the entire envisioned massive world. Architecture/flora, civilian/enemy variations and boss clips remain replaceable prototypes; shelters are small cut-and-cover rooms, not full underground dungeons. Hardware FPS/WebGPU/mobile certification is not claimed. Measured streaming cell spikes still need production optimization.

[20-section report](docs/M9-completion-report.md) · [World/content catalogue and asset provenance](docs/M9-world-content-catalogue.md) · [Region/content production architecture](docs/architecture/M9-connected-regions.md) · [Actual profiling/QA](docs/M9-performance-and-QA.md) · [Known issues](docs/known-issues.md)

**Verification:** strict typecheck, 24 suites/93 tests, production build, real browser quests/combat/dodge/boss/elite, on-foot boundary crossings, historical saves, reload and eight unload/re-entry cycles. Browser/profile scripts live in `scripts/verify-m9-*.cjs` and `scripts/profile-m9.cjs`; evidence/screenshots are in `docs/M9-verification/`. Software-browser timings are not a PC hardware benchmark.

---

## M7 — The Unsent Season

Find **Mira in Windchime Hamlet** to begin the finished opening: accept her survey, reach the Sunbreeze crossing, defeat a construct, inspect the Helios terminal with **F**, and return with the Unsent Seed. Oren offers a short well survey. Exploration and a real evening gathering round out the chapter.

**Esc** pause hub (journal sections remain available) · **I** inventory · **L** quests · **B** character · **H** equipment · **Y** regional map. Menus pause simulation and suppress gameplay input. Rewards, equipment and levels affect real combat; quests, items, equipment, XP, discoveries and story choices save locally. M6 world saves remain compatible in their original separate database.

[17-section completion report](docs/M7-completion-report.md) · [RPG/input/save architecture](docs/architecture/M7-rpg-and-interface.md) · [Tests, screenshots and reproduction](docs/M7-verification/README.md)

---

## Technology Stack (M7 Delivered — `v0.7.0`)

- **Language:** TypeScript `5.9.3` (`strict: true`, `noUncheckedIndexedAccess: true`, `verbatimModuleSyntax: true`)
- **Build & Dev Server:** Vite `6.4.6` (esbuild dev transforms, Rollup ES2022 code-split `vendor-three` + `vendor-rapier` + app bundles)
- **3D Rendering & Shader Pipeline:** Three.js `0.187.0` (`three/webgpu` + `three/tsl` — `WebGPURenderer` with automatic `WebGL2` fallback, TSL multi-biome & pathway splat terrain, stylized anime character/stone/alloy/settlement/water/waterfall shaders, player-tracked texel-snapped directional shadows, TSL atmospheric sky & fog)
- **Open-World Region (`Region 01 — Aurelia Resonance Basin`):** `576 m × 576 m` continuous walkable landscape (`9 × 9 = 81` M0-standard `64 m` spatial chunks) uniting `7` distinct geographic zones, biome-separated imported GPU `InstancedMesh` scenery (277 basin trees plus shrubs, rocks, flowers and detail; lightweight meadow grass retained), `[F]` interactive resonance landmarks, and `5`-category spatial audio preparation (historical M4 baseline: `43` batches; imported scenery fixture bounded below 60 static batches—see `docs/scenery-crouch-verification/`)
- **Living World:** Six schedule-driven residents, eight Moonharts and ten Skyfinches, centralized day/night and five-state gradual weather, three functional ambient events, real living-asset streaming and IndexedDB checkpoints. [M6 architecture](docs/architecture/M6-living-world.md).
- **Combat & AI:** Data-driven three-stage light combo, heavy strike, directional two-charge dodge/i-frames, Rapier hurtbox cleaves, shared health/poise/shields, optional lock-on and target switching; five rigged Hollow Aether Constructs with nine-state AI. [M5 architecture and verification](docs/architecture/M5-combat-and-enemy-ai.md).
- **Physics & Collision:** Rapier 3D SIMD WASM (`@dimforge/rapier3d-simd-compat@0.21.0` — `224×224` regional terrain trimesh, `904` world/enemy colliders in the M5 headless High fixture (player adds one collider) across bridges/ruins/cottages/spire/trees/deep-water boundaries, `KinematicCharacterController` capsule, and sphere-cast camera obstruction queries)
- **Character & Animation Pipeline:** glTF 2.0 `SkinnedMesh` (`SkeletonUtils.clone`), `THREE.AnimationMixer` cross-fade state machine (`CharacterAnimationController`) with velocity-synced playback speed
- **Environment & Asset Pipeline:** `GLTFLoader` + `MeshoptDecoder` + `KTX2Loader` (Basis Universal `.wasm` transcoder) integrated into AR0XIA's ref-counted `AssetManager` (`9` original `.glb` models)
- **Core Architecture:** Custom generational sparse-set **ECS**, strongly typed **EventBus**, `60 Hz` **Fixed-Timestep Loop** with variable-rate render interpolation, and configurable **InputManager**
- **UI & Diagnostics:** Hardware-accelerated **DOM/CSS + TypeScript** overlay (`UIShell` with Zone Discovery Banner, `[F]` Interaction Prompt & Lore Toast + `4 Hz` throttled `PerfDebugOverlay`)
- **Automated Testing:** Vitest `5.1.2` (`22` suites / `73` tests)

---

## Setup & Development Instructions

### Prerequisites
- **Node.js:** `v22.x+`
- **npm:** `v10.x+`

### Install Dependencies
```bash
npm install
```

### Run Development Server
```bash
npm run dev
```
Starts Vite bound to `0.0.0.0:5173` (configured for both local browser access and Arena.ai live preview hosts).

### Type-Check, Test, Asset Generation & Production Build
```bash
# Strict TypeScript verification (zero emit)
npm run typecheck

# Run automated unit & integration test suite (Vitest — 22 suites / 73 tests)
npm run test

# Deterministically regenerate M2–M6 original .glb character & world assets
npm run generate:assets

# Type-check + build production ES2022 bundle into dist/
npm run build

# Preview compiled production bundle on 0.0.0.0:4173
npm run preview
```

---

## Runtime Controls & Diagnostic Query Flags (M6)

### Controls (Playable Third-Person Mode — Default)
- **Click Viewport (or Left-Click Drag):** Orbit third-person camera (`Esc` releases pointer lock)
- **Mouse Wheel:** Smooth spring-arm zoom in / out (`1.75 m – 9.50 m`)
- **`W` `A` `S` `D` / Arrow Keys:** 8-way camera-relative character movement
- **Hold `C`:** Crouch / crouch-walk (`1.6 m/s`); release to stand when headroom is clear.
- **Hold `Left Alt` / `Z` (or press `Caps Lock` to toggle):** Leisure **Walk** gait (`2.4 m/s`)
- **Hold `Left Shift`:** **Sprint** gait (`8.8 m/s`)
- **`Space`:** **Jump** (with `120 ms` coyote time & jump buffer)
- **`F`:** **Interact / Attune** nearby Resonance Steles, Shrines, Overlooks & Terminals (`7` across the basin)
- **Left Mouse / `J`:** Buffered three-stage light combo (left click also requests pointer lock)
- **`E` / `K`:** Heavy strike
- **`Q` / `X`:** Directional dodge; two charges with chain recovery
- **Short Right Click / Middle Click / `U`:** Toggle lock-on (unlocked right-drag orbits without toggling)
- **`Tab` / `N`:** Switch target
- **`R`:** Revive and respawn Wayfarer at the Ruin Training Courtyard pad
- **`M`:** Toggle between **Playable Third-Person Camera** and **Free Diagnostic Camera** (`V` cycles `9` regional scenic vistas in Free Cam)
- **`T`:** Cycle **Time-of-Day Lighting Moods** (*Morning* → *Midday* → *Golden Hour* → *Twilight*)
- **`P`:** Cycle **Graphics Quality Presets** (`LOW → MEDIUM → HIGH → ULTRA`)
- **`[` / `]`:** Decrease / increase camera vertical **FOV** (`38° – 85°`)
- **`G`:** Toggle `576 m` (`64 m` chunk) developer coordinate grid & origin axes
- **`F3` or `` ` ``:** Toggle Runtime, Region Zone/Chunk, Character & Physics Diagnostics HUD

### URL Query Overrides
- `?camera=third-person|free-orbit` — Boot into Third-Person follow mode (default) or Free Diagnostic Camera
- `?mood=morning|midday|golden-hour|twilight` — Boot into a specific lighting & atmospheric preset
- `?preset=low|medium|high|ultra` — Boot into a specific graphics quality preset
- `?fov=55` — Set initial camera vertical FOV (`38`–`85` degrees)
- `?scene=environment|calibration` — Switch between the M2/M3 Anime Valley Scene (`environment`, default) and the preserved M1 Calibration Scene (`calibration`)
- `?backend=auto|webgpu|webgl2` — Force WebGL2 fallback backend for parity testing
- `?debug=0|1` — Hide or show the diagnostics overlay at startup
- `?grid=0|1` — Hide or show the developer coordinate grid at startup

---

## Project Structure (M6)

```text
ar0xia/
├── docs/
│   ├── M0-technical-research/                      # Approved M0 research & 20-system blueprint (Docs 01–08)
│   └── architecture/
│       ├── M1-runtime-architecture.md              # M1 core runtime design & module guide
│       ├── M2-rendering-and-environment.md         # M2 TSL shaders, lighting, water, foliage & asset pipeline
│       ├── M3-character-camera-and-physics.md      # M3 character controller, spring-arm camera, animation & Rapier physics
│       └── M4-first-playable-region.md             # M4 Aurelia Resonance Basin (576m, 7 zones, flora, landmarks & audio prep)
├── public/
│   └── assets/
│       ├── models/ancient-waystone-arch.glb        # Original M2 binary glTF 2.0 sanctuary arch asset
│       ├── models/ar0xia-wayfarer-prototype.glb    # Original M3 rigged 20-bone anime humanoid + 7 clips
│       ├── models/helios-aether-spire.glb          # Original M4 futuristic harmonic stabilizer spire .glb
│       ├── models/windchime-cottage.glb            # Original M4 anime riverside village cottage .glb
│       └── transcoders/basis/                      # Basis Universal KTX2 JS/WASM GPU texture transcoders
├── scripts/
│   ├── generate-m2-assets.mjs                      # Deterministic M2 sanctuary .glb & Basis transcoder setup
│   ├── generate-m3-character.mjs                   # Deterministic M3 rigged anime Wayfarer .glb generator
│   └── generate-m4-world-assets.mjs                # Deterministic M4 Helios Spire & Windchime Cottage .glb generator
├── src/
│   ├── main.ts                                     # Browser bootstrap, HMR & unload cleanup
│   ├── config/EngineConfig.ts                      # Presets, moods, camera modes, sensitivity & URL parser
│   ├── core/                                       # EngineApp, EventBus, FixedStepLoop, ECS, configurable Input
│   ├── physics/                                    # CollisionGroups & Rapier SIMD PhysicsWorld + KCC wrapper
│   ├── animation/                                  # Reusable CharacterAnimationController (AnimationMixer)
│   ├── character/                                  # States, ECS Components, VisualRig, Controller & ThirdPersonCamera
│   ├── gameplay/combat/                            # Weapon data, health, hit windows, targeting, player combat
│   ├── ai/enemy/                                   # Rigged constructs, nine-state AI, regional spawns
│   ├── vfx/                                        # Pooled combat slash, ring & impact effects
│   ├── audio/                                      # Gesture-unlocked procedural combat SFX
│   ├── ui/CombatHud.ts                             # Player/enemy HP, poise, dodge, lock-on & damage pools
│   ├── world/living/                               # Clock, weather, NPC/wildlife, streaming, events & coordinator
│   ├── persistence/                                # Versioned IndexedDB current/backup checkpoints
│   ├── world/                                      # M4 RegionConfig, RegionFlora, RegionLandmarks, Exploration & AudioPrep
│   ├── assets/                                     # AssetManager & EnvironmentAssetPipeline (+ SkinnedMesh clone)
│   ├── rendering/                                  # Renderer, Lighting, TSL Materials, Water/Waterfall, Foliage & Environment
│   ├── ui/UIShell.ts                               # Boot bar, Zone Banner, [F] Prompt, Lore Toast & Controls Toolbar
│   ├── debug/PerfDebugOverlay.ts                   # 4 Hz HUD (FPS, Draws, Zone/Chunk, Char State/Speed, Rapier ms)
│   └── styles/main.css                             # Safe-area responsive viewport & HUD styling
├── tests/                                          # 21 Vitest unit & integration test suites (58 tests)
├── index.html
├── CHANGELOG.md
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## Documentation Links

- [M6 Living World Completion Report](docs/M6-completion-report.md)
- [M6 Living World Architecture](docs/architecture/M6-living-world.md)
- [M6 Actual Verification, Screenshots & Measurements](docs/M6-verification/README.md)

- [M5 Combat & Enemy AI Architecture / Verification](docs/architecture/M5-combat-and-enemy-ai.md)
- [M5 Completion Report](docs/M5-completion-report.md)

- [M4 First Playable Open-World Region Architecture](docs/architecture/M4-first-playable-region.md)
- [M3 Character, Third-Person Camera & Physics Architecture](docs/architecture/M3-character-camera-and-physics.md)
- [M2 Rendering & Environment Architecture](docs/architecture/M2-rendering-and-environment.md)
- [M1 Runtime Architecture](docs/architecture/M1-runtime-architecture.md)
- [M0 Technical Research Index](docs/M0-technical-research/index.md)
- [Development Changelog](CHANGELOG.md)

## M5 Quick Combat Check

Run `npm run dev` and use the live preview. Walk northeast from the starting courtyard to
**Sunbreeze Proving Ring** (center `x=44, z=-16.5`, radius `15.5m`); three constructs patrol
the clearing. Two more guard the Astral Citadel causeway and Helios ramp. In diagnostic
camera mode, press `V` to cycle to the named ring vista, then return to playable mode
(the diagnostic camera does not teleport the player).

Check light combo buffering, heavy stagger, directional dodge against the readable enemy
windup, target switching and defeat/revive. Combat HUD appears in playable environment
mode. The original M5 weapon, humanoid and enemy fixtures are generated **prototype** assets; the current playable avatar/weapon use the separately credited user-supplied Sasha and Azure Dragon Katana imports.
combat SFX are procedural WebAudio, not recorded foley. Automated verification covers
logic, real GLB parsing, physics and tracked-asset teardown, **not browser visual/audio
quality, GPU timings or mobile combat controls**.


## M6 — Explore the Living Basin

- Find **Elio** near the starting courtyard, or travel to **Windchime Hamlet** (`76,104` X/Z) to meet five residents. Approach and press **F** to greet; this is readiness/greeting interaction, not a full dialogue or quest system.
- Watch **eight Moonharts** in the western meadow (`-25,53`) gather along the dry riverbank in the morning. **Ten Skyfinches** range around `(33,23)` and flee nearby disturbances.
- A default day lasts **24 minutes**. Weather holds for minutes and blends gradually across clear, cloudy, rain, heavy rain and fog. Existing **T** lighting presets now select clock hours; the toolbar shows live time/weather.
- World state checkpoints to **IndexedDB** every 30 simulation seconds and at selected lifecycle/state changes. Reload restores time/weather/routines/wildlife/events; player/combat saves are outside M6.
- In **development builds only**, expand **Living World · DEV** to set hour, speed and weather, checkpoint, or visit the hamlet. F3 includes living-world diagnostics.
- Living actors use **65m full / 135m simplified / distant inactive** simulation (with hysteresis), **155m visual preparation / 185m release + 12s grace**, and shared ref-counted GLBs. **M4 terrain/static world stays resident**; this is not completed massive-world terrain streaming.
- World/enemy models are generated prototypes; the playable Sasha/katana imports have separate provenance and distribution-rights gates (see the latest import reports). Ambient audio is functional, bounded **procedural WebAudio**, not final recorded natural ambience. WebGL2 rendering was inspected with software Chromium; WebGPU/hardware GPU performance and subjective audio quality still need device review.

![Moonharts gathering at Mirrorpool](docs/M6-verification/06-moonhart-habitat.png)

### Imported biome scenery and crouching

The selected `tree.fbx` replaces the old decorative trees, flower/shrub layers and scattered boulders in Aurelia and streamed regions. See [source, controls, architecture and verification](docs/scenery-crouch-verification/README.md). Imported asset distribution rights remain unverified.

### Rendering-cost correction and Dark Night Samurai

Gameplay now equips the textured **Dark Night Samurai** sword. Scenery uses an embedded bark/foliage detail atlas, offline simplified meshes and camera-distance LOD/instance compaction. The measured Low render fixture dropped from 5.17M to 166k submitted triangles; this is not a target-hardware FPS guarantee. See [source, before/after counters and verification](docs/rendering-optimization-verification/README.md).
