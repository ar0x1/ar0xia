# Document 06 — Development Roadmap (M0–M9)

> Practical, gated, milestone-by-milestone engineering plan for AR0XIA.
> Every milestone requires working runtime verification, automated tests, changelog updates, and zero critical regressions before the next milestone begins (Master Prompt §7, §8, §10).

---

## 6.1 Roadmap Progression Overview

```
M0 Research & Architecture  ──► [APPROVAL GATE]
  │
  ▼
M1 Project Foundation & Runtime (Core, ECS, EventBus, Input, Asset Registry, UI/Debug Shell)
  │
  ▼
M2 Rendering Foundation (Three.js WebGPU/WebGL2, TSL Anime + Stylized-PBR, CSM, Sky/Fog, Post-FX)
  │
  ▼
M3 Playable Character (Rapier Physics, 3rd-Person Camera, Walk/Run/Sprint/Jump, Original Anime Rig + FSM)
  │
  ▼
M4 First Playable Region ★ FIRST PLAYABLE TARGET ★ (Streaming, CDLOD Terrain, Forest/River/Ruins/Futuristic)
  │
  ▼
M5 Combat & Gameplay (Action Combos, Dodge/Parry, Swept Hitboxes, Spatial Audio, Pooled GPU VFX)
  │
  ▼
M6 World Simulation & AI (Enemy Behavior Trees, Nav/Steering, Scheduled Settlement NPCs, Living World)
  │
  ▼
M7 Quests, UI & Progression (Quest Graph, Inventory/Equipment/Stats, Full Map/Menus, IndexedDB Save/Load)
  │
  ▼
M8 Optimization & Polish (Full Profiler, Zero-GC Audit, Asset/LOD Tuning, Multi-Tier Frame-Budget Lock)
  │
  ▼
M9 Expanded World & Content (Multi-Region Seamless Expansion, Underground Vaults, New Biomes/Bosses)
```

---

## 6.2 Detailed Milestone Specifications

### M0 — Technical Research and Architecture *(Current Phase)*
- **Deliverables:** Complete 8-document technical research & architecture suite (`docs/M0-technical-research/01`–`08` + `index.md` + `references.md`), verified technology stack, 20-subsystem architecture, world/performance/risk designs, and M1 implementation specification.
- **Dependencies:** None (greenfield start).
- **Required Systems:** None implemented in code (architecture defined for all 20 systems).
- **Testing Requirements:** Manual completeness & citation audit against Master Prompt §1–§12; verify zero premature game code or empty placeholder directories created.
- **Acceptance Criteria:** All 8 required documents delivered; verified facts clearly distinguished from planning estimates; explicit user sign-off received before M1 starts.
- **Known Risks:** Selecting technologies that lack browser fallback or scale poorly later (*mitigated via Three.js auto WebGL2 fallback, TSL, Rapier SIMD, and ref-counted streaming design*).

---

### M1 — Project Foundation and Runtime
- **Deliverables:** TypeScript strict + Vite project configuration, `CoreEngine` fixed-timestep (`60 Hz`) + interpolated render loop, custom typed ECS (`World`, entities, component stores, deterministic system pipeline), typed `EventBus`, device-agnostic `InputManager` (PC Keyboard/Mouse + Gamepad/Mobile adapter contract), `RendererBootstrap` (`WebGPURenderer` with automatic `WebGLRenderer` fallback), ref-counted `AssetManager` core, minimal DOM `UIShell`, `PerfDebugOverlay` (FPS, ms, active backend badge, entity/asset counters), `CHANGELOG.md`, and Vitest suite.
- **Dependencies:** Approved M0 specification.
- **Required Systems:** `01 Core Engine`, `02 Rendering Engine (bootstrap shell)`, `17 UI System (shell)`, `19 Asset Management (core lifecycle)`, `20 Performance & Debug Tools (basic)`.
- **Testing Requirements:** `npm run typecheck` (`0` errors), `npm run test` (Vitest unit tests for ECS queries, EventBus, fixed-step accumulator/spiral clamp, InputActionMap, AssetManager ref-count disposal), `npm run build` clean bundle, and live browser preview verification on `0.0.0.0`.
- **Acceptance Criteria:** Live preview boots cleanly on WebGPU and/or WebGL2 fallback; HUD debug overlay accurately reports backend, FPS, and frame time; resizing window & backgrounding/refocusing browser tab causes zero loop instability; asset acquire/release leaves zero leaked handles.
- **Known Risks:** Vite preview host/origin misconfiguration in sandbox environment; async `WebGPURenderer.init()` lifecycle race (*detailed in Doc 08*).

---

### M2 — Rendering Foundation
- **Deliverables:** Production `RenderingEngine` built on TSL: custom Anime Character Shader (cel/ramp shading, SDF/proxy face shadow support, hair specular, inverted-hull outlines), Stylized-PBR Environment Shader, Cascaded Shadow Maps (CSM), dynamic sky dome + day/night solar arc + dual height/aerial-perspective fog, HDR post-processing stack (selective mipmap bloom, stylized tonemapping, FXAA/SMAA), Dynamic Resolution Scaling (DRS) + DPR clamp, graphics quality preset switcher (`Low`, `Medium`, `High`, `Ultra`) persisted to storage, and a curated **Shader & Lighting Look-Dev Testbed Scene** (using clean, disposable look-dev test assets tracked via `AssetManager`).
- **Dependencies:** M1.
- **Required Systems:** `02 Rendering Engine (full)`, `18 Save & Persistence (graphics settings slice)`, `19 Asset Management (KTX2 + Meshopt GLB loaders)`, `20 Perf Tools (draw-call/triangle/VRAM counters)`.
- **Testing Requirements:** Unit tests for quality preset scaling & DRS hysteresis math; shader compilation smoke tests; live browser verification confirming both **WebGPU** and forced **WebGL2 fallback (`?backend=webgl2`)** render materials, shadows, sky, and bloom without shader errors.
- **Acceptance Criteria:** Anime ramp lighting, outlines, CSM shadows, dynamic time-of-day transitions, and KTX2/Meshopt `.glb` loading all work cleanly on both backends; switching quality presets updates shadow cascades/DPR live without leaking GPU textures/programs.
- **Known Risks:** TSL node discrepancies between WGSL and GLSL ES 3.00; KTX2 Basis transcoder worker path resolution under Vite.

---

### M3 — Playable Character
- **Deliverables:** `@dimforge/rapier3d-simd` integration (`PhysicsSystem`), collision group bitmasks, `CharacterSystem` with responsive third-person spring-arm camera (mouse orbit, smooth follow, sphere-cast wall collision avoidance), full locomotion controller (walk, run, sprint with stamina hook, jump, coyote time, air control, landing, slope handling & stair auto-step), original stylized anime playable character `.glb` rig (no stolen/ripped IP, no permanent capsule placeholder), and `AnimationSystem` (state machine + smooth cross-fade blending + footstep anim events + basic foot-grounding IK).
- **Dependencies:** M1, M2.
- **Required Systems:** `06 Character System`, `07 Animation System`, `08 Physics System`.
- **Testing Requirements:** Headless Vitest + real Rapier WASM tests verifying gravity, ground detection, slope limits, step-up, jump apex determinism, and collider teardown; live browser playtest across obstacle gym (ramps, stairs, ledges, narrow corridors for camera collision).
- **Acceptance Criteria:** Original anime character moves fluidly in 360° camera-relative space via WASD + Mouse (Pointer Lock); walk/run/sprint/jump transitions blend cleanly without T-pose flashes; camera never clips inside walls/floors; 60 FPS steady in traversal gym.
- **Known Risks:** Rapier WASM async boot coordination; character rigging/skinning weight artifacts or stiff movement curves requiring iteration.

---

### M4 — First Playable Region *(Achieves Master Prompt §8 First Playable Target)*
- **Deliverables:** `WorldEngine` (floating-origin rebasing + region state), `WorldStreamingSystem` (concentric rings + Worker preparation + time-sliced GPU mount), `TerrainBiomeSystem` (CDLOD quadtree heightfield + Rapier heightfield parity + biome splat/triplanar shaders), stylized water (river spline + lake shoreline foam), GPU-instanced wind-animated grass & forest canopies, basic `InteractionSystem` (proximity waypoints/ancient monolith triggers), and **Region 01 — Starter Hybrid Basin** uniting lush forests/grasslands, mountains/rocky cliffs, river/waterfall, ancient stone ruins, and a contrasting futuristic relay spire.
- **Dependencies:** M1, M2, M3.
- **Required Systems:** `03 World Engine`, `04 Terrain & Biome System`, `05 World Streaming System`, `12 Interaction System (basic)`, `17 UI System (compass/interaction prompt)`.
- **Testing Requirements:** Automated unit/integration tests for chunk ring scheduling, hysteresis anti-thrashing, floating-origin coordinate math, and zero-leak chunk eviction (`refCount === 0` after sprint loop); live traversal soak test across all biomes in Region 01.
- **Acceptance Criteria:** Every requirement of **Master Prompt §8 (First Playable Target)** is verified live: player traverses seamlessly from grassland/forest across river and up mountain path through ancient ruins to futuristic structure with accurate collision, zero terrain cracks, smooth streaming, and bounded VRAM.
- **Known Risks:** Visual CDLOD vs physics heightfield seam mismatches; frame spikes during chunk mount if GPU uploads aren't time-sliced.

---

### M5 — Combat and Gameplay
- **Deliverables:** `CombatSystem` (light/heavy melee combo chain, directional dodge with iframes, parry/counter window, character skill ability, swept Rapier `castShape` hit detection driven by animation active frames, hitstop, poise/stagger, damage resolution), `VFXSystem` (pooled GPU-instanced impact bursts, elemental particles, weapon slash ribbons, hit-flash shader override), `AudioSystem` (Web Audio buses, 3D spatial combat SFX, surface-aware footsteps, river/wind/forest ambience, adaptive exploration↔combat music crossfade), and combat training/encounter targets.
- **Dependencies:** M3, M4.
- **Required Systems:** `09 Combat System`, `15 Audio System`, `16 Visual Effects System`.
- **Testing Requirements:** Deterministic fixed-step combat unit tests (iframe immunity, combo cancel windows, swept hitbox accuracy, damage math); audio unlock & polyphony cap tests; live combat responsiveness verification.
- **Acceptance Criteria:** Attacks, dodges, parries, VFX trails, spatial SFX, and floating HUD feedback feel crisp and synchronized at 60 Hz; rapid 60-second combat stress test allocates zero unpooled meshes/nodes and sustains target frame time.
- **Known Risks:** Alpha overdraw from flashy anime VFX; browser `AudioContext` gesture-unlock edge cases.

---

### M6 — World Simulation and AI
- **Deliverables:** `EnemyAISystem` (original anime-styled enemy archetypes — e.g., corrupted ruin constructs & rogue futuristic drones/beasts — with Behavior Trees, vision/hearing perception, nav/steering pathing, squad attack tokens, combat leash/reset), `NPCSystem` (settlement/camp NPCs with day/night schedules, look-at tracking, ambient animations, dialogue camera framing), and dynamic weather transitions (clear, wind swell, rain + wet surface shader response, mystic mist) integrated into Region 01.
- **Dependencies:** M4, M5.
- **Required Systems:** `10 Enemy AI`, `11 NPC System`, `03 World Engine (dynamic weather)`.
- **Testing Requirements:** Headless Behavior Tree & pathfinding budget unit tests; multi-enemy encounter simulation tests; live verification of aggro, combat tactics, leash reset, NPC schedules, and weather state transitions.
- **Acceptance Criteria:** Enemies patrol naturally, coordinate attacks fairly, navigate terrain/ruin obstacles without getting stuck, and reset cleanly; settlement area feels inhabited and alive across day/night/weather shifts within CPU AI budget (`<= 1.0–1.5 ms`).
- **Known Risks:** Pathfinding around complex handcrafted ruin stairs/cliffs; CPU skinning/animation cost with multiple simultaneous actors.

---

### M7 — Quests, UI and Progression
- **Deliverables:** `QuestSystem` (main & side quest state machines, world mystery objectives, journal, 3D/compass objective markers), `InventoryProgressionSystem` (items, weapons/relics, stat scaling, character XP/level-up), full `UISystem` (Main Menu, HUD health/stamina/skills/minimap, Interactive World Map with fast-travel waypoints, Inventory, Character Screen, Quest Interface, Settings menu), and full `SavePersistenceSystem` (`IndexedDB` double-buffered atomic saves with schema versioning + world delta restoration).
- **Dependencies:** M4, M5, M6.
- **Required Systems:** `13 Quest System`, `14 Inventory & Progression`, `17 UI System (complete)`, `18 Save & Persistence (complete)`.
- **Testing Requirements:** End-to-end Vitest tests for quest progression, out-of-order objective discovery, stat calculation formulas, save/load round-trip integrity, and `v1 → v2` schema migration tests; live full gameplay loop playthrough from Main Menu → Quest Completion → Reload Tab → Continue.
- **Acceptance Criteria:** Player can start from Main Menu, accept & complete multi-stage quests across Region 01, loot & equip gear that measurably alters combat stats, fast-travel via World Map, configure Settings, close the browser tab, and reload to exact saved character/quest/world-delta state.
- **Known Risks:** Out-of-sequence open-world exploration breaking quest scripts; input focus leaks between DOM menus and 3D Pointer Lock.

---

### M8 — Optimization and Polish
- **Deliverables:** Full `PerfDebugTools` profiler suite (frame-time p95/p99 flame/stage breakdown, automated VRAM & handle-leak assertions, draw-call inspector), whole-codebase Zero-GC hot-path audit, asset/LOD/KTX2 compression audit, WebGPU `ComputeInstanceCulling` vs WebGL2 fallback parity tuning, feel/camera/animation/VFX polish pass, and **Mobile/Android Readiness Validation** (responsive HUD scaling + touch virtual control adapter verification).
- **Dependencies:** M1–M7.
- **Required Systems:** `20 Performance & Debug Tools (complete)` + cross-cutting refinement of Systems `01–19`.
- **Testing Requirements:** 30-minute continuous streaming/combat soak test (verifying flat memory curve & zero leaks); automated CI asset-budget gate; multi-preset frame-time profiling on actual client GPUs (recording first *measured* benchmark table replacing M0 estimates).
- **Acceptance Criteria:** Zero critical/major bugs; flat heap/VRAM across repeated chunk load/unload loops; smooth 60 FPS on Recommended PC and ≥ 30 FPS on Minimum PC / WebGL2 fallback; mobile touch adapter functional.
- **Known Risks:** Discovering late GPU fill-rate bottlenecks in dense forest+water+ruin sightlines (*mitigated early via M2/M4 per-frame counters, tuned decisively here*).

---

### M9 — Expanded World and Content
- **Deliverables:** Seamless multi-region expansion connected directly to Region 01 (e.g., **Region 02: Coastal Citadel & Ancient Harbor**, **Region 03: Subterranean Chronos Vaults & High Peaks**), portal-streamed underground dungeons, additional playable character abilities/archetypes, multi-phase boss encounters, expanded lore/questlines, and regional music suites.
- **Dependencies:** M8 (proven, optimized architecture — **never expand content onto unverified foundations**).
- **Required Systems:** Content & data scaling across all 20 established systems.
- **Testing Requirements:** Cross-region seamless boundary traversal tests (verifying floating-origin rebasing past 4+ km, region delta persistence, and zero memory growth across 3+ visited regions).
- **Acceptance Criteria:** Player travels seamlessly across multiple distinct regions and underground zones with zero loading screens, consistent anime art quality, and identical frame-time/VRAM compliance to single-region M8 baselines.
- **Known Risks:** Asset production throughput & content scope creep (*mitigated by modular kitbash libraries, deterministic biome scatter tools, and strict per-region ship gates*).

---

## 6.3 First Playable Target (§8) Traceability Matrix

Master Prompt §8 defines the exact **First Playable Target**. Below is how M1–M4 deliver every element cleanly within **Region 01** (without prematurely building the entire world or M5–M7 RPG bloat):

| §8 First Playable Requirement | Delivering Milestone & System |
| --- | --- |
| One original anime character | **M3** — `CharacterSystem` + original `.glb` stylized anime rig (`AssetManager`) |
| Third-person camera | **M3** — Collision-aware spring-arm orbit camera (`CharacterSystem` + `RenderingEngine`) |
| Walking, running, sprinting, jumping | **M3** — Fixed-step locomotion controller (`CharacterSystem` + `PhysicsSystem`) |
| Basic character animation | **M3** — Locomotion FSM + `AnimationMixer` blending + foot IK (`AnimationSystem`) |
| Beautiful hybrid environment (forests, grasslands, mountains/rocks, rivers/water, ancient ruins, futuristic structures) | **M4** — **Region 01 Starter Hybrid Basin** (`WorldEngine`, `TerrainBiomeSystem`, `WorldStreamingSystem`, TSL shaders) |
| Basic environmental lighting | **M2 + M4** — CSM sun/moon shadows, stylized sky/fog, hemisphere/ambient fill (`RenderingEngine`) |
| Physics and collision | **M3 + M4** — Rapier `KinematicCharacterController` + chunk heightfields + static ruin/spire colliders (`PhysicsSystem`) |
| PC keyboard and mouse controls | **M1 + M3** — WASD, Shift, Space, E, Pointer-Lock mouse look (`InputManager`) |
| Architecture ready for future mobile controls | **M1 + M4** — Semantic `InputActionMap` + responsive safe-area DOM HUD (`CoreEngine`, `UISystem`) |
