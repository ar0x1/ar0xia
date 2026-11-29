# Document 03 — System Architecture

> The 20 subsystems from the master prompt, each with responsibility, dependencies, interfaces, implementation priority (M-milestone), and major technical risks.
> Guiding principle (§10): modular, no duplicated managers, no unnecessary microservices, no over-engineering.

---

## 3.1 Architectural Foundations

- **In-house ECS (Entity/Component/System).** Entities are numeric IDs; components are plain typed data (transform, renderable, rigidbody, health, ai, inventory…); systems iterate components each tick. ECS keeps gameplay data cache-friendly, serializable (save/persistence), and decoupled from rendering. We do **not** adopt a third-party ECS framework — a small custom one avoids dependency/lock-in and matches our "no unnecessary dependencies" rule.
- **Event bus (pub/sub).** Decoupled cross-system communication (e.g. `combat:hit`, `quest:updated`, `ui:open`). Systems subscribe; no system calls another system directly for notifications.
- **Fixed-timestep simulation + variable render.** Game logic ticks at a fixed dt (e.g. 60 Hz, with accumulator); rendering interpolates. This keeps physics (Rapier) deterministic and frame-time consistent across hardware.
- **Layered structure (dependency direction is one-way downward):**

```
UI System ──┐
Gameplay/AI├─► World/Character/Animation/Physics ─► Rendering Engine ─► Core Engine ─► Platform
Persistence ┘                                            │
Asset Mgmt ───────────────(loads)──────────────────────┘
Debug/Perf Tools observe every layer.
```

---

## 3.2 Subsystem Catalog

| # | System | Responsibility | Key dependencies | Interfaces (in/out) | Priority | Major risks |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | **Core Engine** | App lifecycle, main loop, fixed-step scheduler, renderer bootstrap (WebGPU/WebGL2), time, input root, resize | Platform | Owns loop; emits `tick`, `render`; hosts all systems | M1 | Renderer abstraction leaking; frame-time variance |
| 2 | **Rendering Engine** | Scene graph, cameras, lights, materials (TSL), post-processing, shadow/CSM, sky/atmosphere | Core, Asset | In: renderables from ECS; Out: framebuffer; In: quality settings | M2 | Shader backend divergence (TSL bugs); perf |
| 3 | **World Engine** | Region graph, world coordinate system, activation/deactivation of regions, time-of-day/weather state | Core, Streaming, Terrain | In: player position; Out: active region set | M4 | Seamless transitions; state coherence |
| 4 | **Terrain & Biome** | Heightfield terrain, clipmap/quadtree LOD (CDLOD), biome rules & material blending, vegetation scatter | Rendering, Streaming | In: heightmaps/biome maps; Out: meshes+colliders | M4 | Terrain crack/stitching; collision mismatch |
| 5 | **World Streaming** | Chunk loading/unloading, priority queue, predictive prefetch, memory budget enforcement, async decode (Workers) | Core, Asset, Terrain | In: active regions + velocity; Out: loaded chunks | M4 | Pop-in, hitches, OOM on weak devices |
| 6 | **Character System** | Player + NPC character model, controllers (third-person), state, stats | Core, Physics, Animation | In: input/AI intents; Out: transforms, actions | M3 | Controller feel; slope/step handling |
| 7 | **Animation System** | Clip playback, blending, state machine, IK pass, LOD-out animation | Character, Rendering | In: state events; Out: bone poses | M3 | Blend pop; IK jitter; skinning cost |
| 8 | **Physics System** | Rapier world, bodies/colliders, character controller, triggers, ray/shape cast, CCD | Core, Character, Terrain | In: transforms/intents; Out: solved transforms, events | M3 | WASM init; tunneling; sync with render |
| 9 | **Combat System** | Attack/defense logic, hit detection (shape/ray), damage, status, hitstop | Character, Physics, Animation, Audio | In: intents; Out: `combat:hit`, VFX/Audio cues | M5 | Frame-perfect timing; desync |
| 10 | **Enemy AI** | Behavior trees / utility AI, perception, pathing (navmesh or grid), combat tactics | Character, World, Physics | In: world+player state; Out: AI intents | M6 | Pathfinding cost; believable behavior |
| 11 | **NPC System** | Non-combat NPCs, schedules, dialogue hooks, ambient life | Character, World, Quest | In: time/quest state; Out: behaviors | M6 | Density/perf; feeling "alive" |
| 12 | **Interaction System** | Proximity triggers, interactables (levers, pickups, doors), prompt UI | Physics, UI, Quest | In: triggers; Out: `interact` events | M4 | Trigger overlap; input conflict |
| 13 | **Quest System** | Objectives, conditions, rewards, journal, branching | Interaction, NPC, Inventory, UI | In: world events; Out: `quest:*` events | M7 | State machine complexity; save/restore |
| 14 | **Inventory & Progression** | Items, equipment, currency, XP/levels, unlocks | Quest, UI, Persistence | In: rewards; Out: state changes | M7 | Data migration on schema change |
| 15 | **Audio System** | Spatial audio, ambience, music, dynamic events, SFX | Core, Asset, World | In: game events; Out: sound | M5 | Audio glitches on tab switch; perf |
| 16 | **VFX System** | Particles, shaders (water, foliage wind, dissolve), post-FX hooks | Rendering, Combat, Audio | In: events; Out: visual effects | M5 | Overdraw; GC from particle churn |
| 17 | **UI System** | DOM/CSS HUD, menus, map, inventory, settings, quest log, mobile touch (future) | Core, all gameplay | In: game state/events; Out: intents (pause, equip) | M1 (shell) → M7 (full) | Layout/perf; input routing |
| 18 | **Save & Persistence** | Save/load (local + cloud-ready), versioned schema, world delta, settings | Core, ECS, Quest, Inventory | In: serialized state; Out: restored state | M7 | Schema versioning; corruption |
| 19 | **Asset Management** | Loading, caching, disposal, LOD selection, decoder wiring (Meshopt/KTX2/Draco) | Core, Streaming | In: requests; Out: GPU resources | M1 | Leaks; double-load; cache invalidation |
| 20 | **Performance & Debug Tools** | FPS/ms profiler, draw-call/triangle/VRAM meters, debug overlays, console, perf presets | Every layer | Observes all; toggled by dev | M1 (basic) → M8 (full) | Tooling perf overhead |

---

## 3.3 Detailed Per-System Specifications (Systems 01–20)

Below is the architectural contract for each of the 20 subsystems. No duplicate managers exist: every runtime domain has exactly one authoritative system.

### 01. Core Engine (`src/core/`)
- **Responsibility:** Application lifecycle (`init → start → pause → resume → dispose`), fixed-timestep simulation accumulator (60 Hz fixed `FIXED_DT = 1/60` with spiral-of-death clamp at `maxSubSteps = 4`), variable-rate render loop (`requestAnimationFrame`), ECS world host, typed `EventBus`, semantic `InputManager` (Keyboard/Mouse + Gamepad + future Mobile Touch adapter), and viewport/DPR manager.
- **Dependencies:** Browser Platform APIs (`performance.now`, `requestAnimationFrame`, Pointer Lock, Page Visibility).
- **Interfaces:** Registers ordered `ISystem` stages (`PreUpdate → FixedUpdate → PostUpdate → Render`); exposes `EventBus.emit/on`; publishes `core:visibility-changed`, `core:resize`, and semantic `InputSnapshot` per tick.
- **Priority:** **M1** (foundational).
- **Major Risks:** Unclamped `dt` after background tab resume causing physics explosions; Three.js backend init races. *Mitigation:* Hard clamp `frameDelta <= 0.1s`, pause fixed loop on `document.hidden`, and await async renderer initialization before starting loop.

### 02. Rendering Engine (`src/rendering/`)
- **Responsibility:** Encapsulates Three.js `WebGPURenderer` (with automatic `WebGLRenderer` fallback), camera rig & frustum state, TSL shader library (anime character ramp/SDF face/outline shaders, stylized-PBR terrain/prop shaders, water, foliage), Cascaded Shadow Maps (CSM), dynamic sky/atmosphere/fog, and HDR post-processing pipeline (selective bloom, tonemapping, AA, dynamic resolution scaling).
- **Dependencies:** Core Engine, Asset Management System.
- **Interfaces:** Consumes `Transform` (interpolated between `prev` and `curr` fixed states) + `Renderable` / `Light` / `Camera` ECS components; listens to `settings:graphics-changed` and `world:atmosphere-updated`; exposes active backend info & `renderer.info` counters to Perf Tools.
- **Priority:** **M1** (bootstrap shell) → **M2** (full rendering foundation).
- **Major Risks:** Subtle TSL compilation differences between WGSL (WebGPU) and GLSL ES 3.00 (WebGL2); shader compile hitches on first draw. *Mitigation:* Prohibiting raw backend-only shaders for core visuals, pre-compiling material variants via `compileAsync()`, and verifying both backends per milestone.

### 03. World Engine (`src/world/`)
- **Responsibility:** Authoritative spatial hierarchy (World → Regions → Sectors → 64 m Chunks), floating-origin / camera-relative coordinate rebasing (preventing 32-bit float jitter beyond 4 km), global world clock (time-of-day solar/lunar cycle), dynamic weather state machine, and region transition coordination (including subterranean/ruin portal zones).
- **Dependencies:** Core Engine, World Streaming System, Terrain & Biome System.
- **Interfaces:** Reads player authoritative 64-bit world position; updates `WorldEnvironmentState` (sun direction, fog density, wetness, wind vector); emits `world:region-entered`, `world:origin-rebased`, `world:weather-changed`.
- **Priority:** **M4**.
- **Major Risks:** Origin rebasing desynchronizing active physics bodies, particles, or camera trails. *Mitigation:* Centralize rebasing as an atomic `PreUpdate` barrier event (`world:origin-rebased(delta)`) handled uniformly by Rendering, Physics, and VFX ribbon buffers.

### 04. Terrain and Biome System (`src/world/terrain/`)
- **Responsibility:** CDLOD (Continuous Distance-Dependent LOD) quadtree heightfield terrain with vertex geomorphing and skirts, terrain hole masking for cave/underground entrances, multi-biome splat/triplanar material blending (grassland, forest floor, cliff rock, riverbed, ruin stone, futuristic alloy), spline exclusion masks (rivers/roads/settlements), and deterministic biome foliage/rock scatter generation.
- **Dependencies:** Rendering Engine, World Streaming System, Physics System (collider descriptors).
- **Interfaces:** Receives streamed height/biome chunk tiles; outputs pooled terrain patch geometries, `InstancedMesh` foliage batches, and exact matching `Float32Array` heightfield buffers for Rapier colliders.
- **Priority:** **M4**.
- **Major Risks:** Cracks between adjacent LOD levels; mismatch between vertex-displaced visual terrain and physics heightfield. *Mitigation:* Continuous shader geomorphing + vertical skirts; sample the identical quantized height grid on CPU/Worker (for Rapier) and GPU texture (for CDLOD).

### 05. World Streaming System (`src/world/streaming/`)
- **Responsibility:** Concentric ring chunk scheduler (Active Sim 0–128 m, Mid Visual 128–512 m, Far Vista 512 m+), velocity-weighted predictive prefetch, hysteresis unload bands + LRU cache cooldown, Web Worker off-thread asset/scatter preparation, and frame-budgeted GPU upload slicing (`<= 1.5 ms/frame`).
- **Dependencies:** Core Engine, Asset Management System, Terrain & Biome System, Save & Persistence System (chunk deltas).
- **Interfaces:** Consumes player position + velocity; dispatches load/evict jobs to Asset Management & Workers; applies saved region deltas upon chunk activation; emits `stream:chunk-activated`, `stream:chunk-evicted`.
- **Priority:** **M4**.
- **Major Risks:** Thrashing at chunk boundaries; main-thread frame spikes during chunk mount; memory creep over long sessions. *Mitigation:* Spatial hysteresis (`R_unload = R_load + 32 m`), time-sliced instantiation queue, and hard ref-count leak assertions on chunk eviction.

### 06. Character System (`src/character/`)
- **Responsibility:** Player and humanoid character state, third-person spring-arm orbit camera (collision-aware camera boom, lock-on framing), locomotion state machine (idle, walk, run, sprint, jump, air-control, landing, slope slide, future climb/swim hooks), stamina/stats model, and controller intent translation.
- **Dependencies:** Core Engine (Input), Physics System, Animation System.
- **Interfaces:** Consumes `InputSnapshot` (for player) or `AIIntent` (for NPCs/enemies); drives Rapier `KinematicCharacterController` desired translation; publishes `CharacterStateComponent` (`locomotionPhase`, `grounded`, `speed`, `facing`) and `character:action` events.
- **Priority:** **M3**.
- **Major Risks:** Stiff or floaty anime movement feel; camera clipping into cliffs/ruins. *Mitigation:* Tunable acceleration/deceleration curves, coyote time & jump input buffering, Rapier autostep/snap-to-ground, and sphere-cast spring-arm camera collision.

### 07. Animation System (`src/animation/`)
- **Responsibility:** Hierarchical Animation State Machine (upper/lower body layer masking, inertial/cross-fade clip blending via Three.js `AnimationMixer`), animation event keyframes (footsteps, hitbox active frames, VFX cues), targeted post-pass Inverse Kinematics (`CCDIKSolver` / two-bone analytical foot-grounding & look-at head tracking), morph-target anime facial expressions, and distance-based animation tick throttling.
- **Dependencies:** Character System, Rendering Engine, Asset Management System.
- **Interfaces:** Reads `CharacterStateComponent` & combat/dialogue triggers; writes skeletal bone matrices & morph weights; emits frame-accurate `anim:event` (`footstep`, `hitbox-open`, `hitbox-close`).
- **Priority:** **M3** (locomotion FSM) → **M5/M6** (layered combat, facial morphs, LOD throttling).
- **Major Risks:** Blend popping during rapid attack/dodge cancels; CPU skinning/mixer overhead with many NPCs. *Mitigation:* Short cross-fade windows (80–150 ms) for action cancels, GPU vertex skinning, and half/quarter-rate mixer stepping beyond 35 m.

### 08. Physics System (`src/physics/`)
- **Responsibility:** Owns the `@dimforge/rapier3d-simd` `World` instance, async WASM initialization, fixed-step stepping, `KinematicCharacterController` queries, static chunk heightfield/trimesh colliders, dynamic rigid bodies, CCD for fast projectiles/dashes, sensor triggers, and spatial queries (`castRay`, `castShape`, `intersectionsWithShape`) with bitmask collision groups (`ENVIRONMENT`, `PLAYER`, `ENEMY`, `HITBOX`, `HURTBOX`, `INTERACTABLE`, `CAMERA`).
- **Dependencies:** Core Engine.
- **Interfaces:** Syncs `RigidBodyComponent` / `ColliderComponent` ↔ ECS `Transform`; exposes pure query methods to Character, Combat, Camera, and Interaction systems; emits `physics:trigger-enter`, `physics:trigger-exit`, `physics:collision`.
- **Priority:** **M3**.
- **Major Risks:** WASM memory leaks when forgetting to remove colliders on chunk unload; high-speed tunneling. *Mitigation:* Tie every Rapier handle lifecycle strictly to ECS entity/chunk teardown hooks; enable CCD on fast movers and sweep hurtboxes between `prev` and `curr` poses.

### 09. Combat System (`src/gameplay/combat/`)
- **Responsibility:** Action-RPG combo chains, dodge/iframe windows, parry/counter windows, stamina/energy skill cooldowns, swept shape-cast hit detection during active animation frames, damage/poise/elemental formula resolution, hitstop (micro-freeze on heavy impacts), knockback impulses, and floating damage/status events.
- **Dependencies:** Character System, Physics System, Animation System.
- **Interfaces:** Consumes player/AI combat intents and `anim:event` hitbox frames; executes Rapier `castShape` against `HURTBOX` masks; mutates `HealthComponent` / `StatusEffectComponent`; emits `combat:hit`, `combat:parry`, `combat:entity-defeated`.
- **Priority:** **M5**.
- **Major Risks:** Missed hits at lower frame rates; chaotic visual readability. *Mitigation:* Run combat simulation strictly inside the 60 Hz `FixedUpdate` step using swept capsule/box casts from previous to current weapon transform.

### 10. Enemy AI (`src/ai/enemy/`)
- **Responsibility:** Modular Behavior Trees + lightweight utility scoring, sensory perception (vision cone + raycast LOS, proximity/combat sound), local steering + chunk navigation mesh / flow-field pathfinding, squad token coordination (preventing 8 enemies from attacking simultaneously off-screen), and leash/reset zones around encounter anchors.
- **Dependencies:** Character System, World Engine, Physics System, Combat System.
- **Interfaces:** Reads world/player state & perception queries; writes `AIIntentComponent` (consumed identically by Character & Combat systems as if controller input); listens to `combat:hit` for aggro/stagger.
- **Priority:** **M6**.
- **Major Risks:** Pathfinding CPU spikes across uneven terrain/ruins; enemies getting stuck on cliff edges. *Mitigation:* Time-sliced path requests (max N path solves per frame), navigation drop-off constraints, and AI LOD dormancy beyond active simulation ring.

### 11. NPC System (`src/ai/npc/`)
- **Responsibility:** Non-combat settlement/traveler NPCs, time-of-day routines (market by day, tavern/lantern routes at dusk), ambient chatter/emote triggers, look-at player attention, dialogue camera/state hooks, and crowd LOD management in villages and cities.
- **Dependencies:** Character System, World Engine, Quest System, Interaction System.
- **Interfaces:** Subscribes to `world:time-phase` and `quest:state-changed`; exposes dialogue tree nodes to UI System via `npc:dialogue-started`; yields `AIIntentComponent` for routine waypoints.
- **Priority:** **M6**.
- **Major Risks:** High draw-call and bone-matrix cost in dense settlements. *Mitigation:* Shared modular outfit texture atlases, simplified 25–35 bone rigs for background villagers, and static/impostor swap at distance.

### 12. Interaction System (`src/gameplay/interaction/`)
- **Responsibility:** Unified contextual interaction detection (chests, ancient rune Mechanisms, futuristic terminals, collectibles, doors, NPC talk prompts, region waypoints) using Physics sensor volumes + camera center-ray prioritization.
- **Dependencies:** Physics System, UI System, Core Input.
- **Interfaces:** Tracks candidate `InteractableComponent` entities in range; publishes `interaction:focus-changed` (for HUD prompt) and `interaction:triggered(entityId, actorId)` (consumed by Quest, Inventory, World mechanisms, or NPC dialogue).
- **Priority:** **M4** (basic triggers/waypoints) → **M6/M7** (NPCs/quests/loot).
- **Major Risks:** Overlapping prompts when multiple items cluster together; input conflict with combat skills. *Mitigation:* Score candidates by distance + view-angle dot product, lock out interaction during active attack frames, and support cycling focused target.

### 13. Quest System (`src/gameplay/quest/`)
- **Responsibility:** Data-driven quest graphs (main story, side quests, world exploration mysteries), objective trackers (`visit_region`, `defeat_tag`, `interact_object`, `collect_item`, `talk_npc`), precondition evaluators, waypoint marker projection, and reward dispatch.
- **Dependencies:** Interaction System, NPC System, Inventory & Progression, Save & Persistence.
- **Interfaces:** Passively subscribes to Event Bus (`combat:entity-defeated`, `interaction:triggered`, `inventory:item-changed`, `world:region-entered`) — Combat and World never import Quest code! Emits `quest:accepted`, `quest:objective-progressed`, `quest:completed`.
- **Priority:** **M7**.
- **Major Risks:** Soft-locked quests if a player discovers a ruin or defeats a boss out of sequence. *Mitigation:* Retroactive world-flag checks against persistent world state in addition to live event listeners; declarative JSON/TS schema validated by unit tests.

### 14. Inventory and Progression (`src/gameplay/progression/`)
- **Responsibility:** Item catalog (immutable definitions), player inventory stacks & equipment instances, weapon/artifact stat modifiers, character XP/level/ascension curves, currency ledgers, and skill tree unlocks.
- **Dependencies:** Save & Persistence, Event Bus.
- **Interfaces:** Consumes `quest:completed` and `loot:collected`; computes derived `StatsBlock` read by Character/Combat systems; emits `inventory:updated`, `progression:level-up`, `equipment:changed`.
- **Priority:** **M7**.
- **Major Risks:** Stat modifier stacking bugs (flat vs percentage order); save schema breakage when rebalancing items. *Mitigation:* Immutable base item table separated from lean instance state (`{ itemId, qty, level }`), deterministic stat aggregation pipeline (`(Base + Flat) * (1 + SumPct) * Multipliers`).

### 15. Audio System (`src/audio/`)
- **Responsibility:** Web Audio API context lifecycle (gesture unlock + tab-blur suspend/resume), hierarchical mixer buses (`Master`, `Music`, `SFX`, `Voice`, `Ambience`), pooled 3D `PannerNode` emitters, biome/elevation/weather ambient crossfaders (wind in peaks, birds/leaves in forests, water rush near rivers, hum in futuristic ruins), surface-tagged footsteps, and seamless exploration↔combat adaptive music stems.
- **Dependencies:** Core Engine, Asset Management System, World Engine.
- **Interfaces:** Subscribes to `combat:*`, `anim:event(footstep)`, `world:biome-changed`, `world:weather-changed`, `ui:*`, and `settings:audio-changed`. Zero upstream systems hold audio nodes directly.
- **Priority:** **M5**.
- **Major Risks:** Browser autoplay block throwing errors before first click; voice overload during multi-enemy combat. *Mitigation:* Queue music intent until first user gesture unlocks `AudioContext`; enforce hard polyphony caps + priority voice-stealing per category.

### 16. Visual Effects System (`src/vfx/`)
- **Responsibility:** Pooled GPU-instanced/compute particle emitters (sparks, elemental bursts, dust motes, falling leaves, rain/mist, waterfall spray), weapon slash ribbon meshes, decal/scorch projections, and transient material overrides (hit-flash rim, ruin activation glow, dissolve-out on enemy defeat).
- **Dependencies:** Rendering Engine, Asset Management System.
- **Interfaces:** Subscribes to `combat:hit`, `character:action`, `world:weather-changed`, and `anim:event`; updates pooled GPU buffers in `PostUpdate`; zero per-particle ECS entities or heap churn.
- **Priority:** **M5**.
- **Major Risks:** Alpha-blended overdraw tanking fill-rate on integrated/mobile GPUs. *Mitigation:* Tight particle cutout UVs, soft-particle depth fade, screen-coverage emission clamping on Low/Mobile presets, and compute culling where WebGPU is active.

### 17. UI System (`src/ui/`)
- **Responsibility:** Hardware-accelerated HTML/DOM/CSS layer stacked cleanly above the `<canvas>`: Boot/Loading screen, Main Menu, in-game HUD (health/stamina, skill cooldowns, minimap/compass, quest tracker, interaction prompts, damage numbers), full-screen overlays (World Map, Inventory, Character Screen, Quest Journal, Settings), input focus mode switching (Pointer Lock gameplay ↔ cursor menu), and future virtual joystick/touch action buttons on Android/mobile.
- **Dependencies:** Core Engine (Input/Events), Quest, Inventory, Settings, World Map data.
- **Interfaces:** Subscribes to domain events (throttled/batched to UI frame rate so DOM never reflows multiple times per tick); dispatches user intents (`ui:equip-item`, `ui:fast-travel`, `settings:apply`).
- **Priority:** **M1** (boot/HUD root shell) → **M4** (HUD prompts/compass) → **M7** (full menus, map, inventory, journal).
- **Major Risks:** Layout thrashing (`offsetWidth` forced synchronous reflows) causing render stutters; accidental input bleed-through into 3D camera/attacks when menus are open. *Mitigation:* Mutate HUD bars strictly via CSS `transform: scaleX()` / `opacity` (`will-change: transform`), and manage an explicit `InputContextStack` (`GAMEPLAY` vs `MENU` vs `DIALOGUE`).

### 18. Save and Persistence System (`src/persistence/`)
- **Responsibility:** Versioned local persistence (`IndexedDB` primary for generous structured storage, `localStorage` for lightweight boot/graphics settings) plus clean JSON/binary serialization adapter ready for future cloud sync; periodic checkpoint autosave + manual save; region/chunk delta compression.
- **Dependencies:** Core Engine, ECS serialization hooks, World Engine, Quest, Inventory & Progression.
- **Interfaces:** Collects pure serializable snapshots from registered `IPersistable` domain stores; runs ordered schema migrators (`v1 → v2 → ...`) on load; emits `save:started`, `save:completed`, `save:error`.
- **Priority:** **M7** (settings persistence earlier in M2; full world/character save in M7).
- **Major Risks:** Corrupted saves on mid-write tab close; breaking existing saves during M7–M9 development. *Mitigation:* Atomic double-slot `IndexedDB` transactions (`slot_current` + `slot_backup` with checksum) and mandatory `schemaVersion` migration functions from day one.

### 19. Asset Management System (`src/assets/`)
- **Responsibility:** Single gateway for fetching, decoding, caching, cloning, and disposing all external assets (`.glb` models, Meshopt/Draco decoders, KTX2/Basis Universal textures, height/biome maps, audio buffers, JSON manifests). Tracks reference counts (`acquire(assetId)` / `release(assetId)`), deduplicates concurrent in-flight requests, selects LOD variants per quality tier, and enforces VRAM disposal budgets.
- **Dependencies:** Core Engine, Browser `fetch` / Cache API / Web Workers.
- **Interfaces:** Async `acquire<T>(id, priority, abortSignal): Promise<AssetHandle<T>>` and deterministic `handle.release()`; reports live resident bytes, texture count, and geometry count to Perf Tools.
- **Priority:** **M1** (core registry + disposal lifecycle) → **M2/M4** (KTX2/Meshopt decoders + streaming LRU).
- **Major Risks:** Silent GPU memory leaks (`BufferGeometry` / `Texture` / `Material` orphaned in Three.js) eventually crashing the browser tab. *Mitigation:* Prohibit raw `new GLTFLoader().load()` outside `AssetManager`; automated unit/integration tests verify ref-count drops to `0` and triggers `.dispose()` on unload.

### 20. Performance and Debugging Tools (`src/debug/`)
- **Responsibility:** Toggleable developer overlay & telemetry suite: rolling FPS, CPU simulation ms, GPU/render ms, frame-time p95/p99 histogram, active backend (`WebGPU` vs `WebGL2`), draw calls, triangles, geometries/textures in VRAM, Rapier body/collider counts & physics wireframe toggle, streaming chunk state minimap, quality preset switcher, and automated leak/budget warning flags. Compiled out or gated in production builds via Vite `import.meta.env.DEV` / `?debug=1`.
- **Dependencies:** Read-only observer hook into Core, Rendering (`renderer.info`), Physics, Streaming, and Asset Management.
- **Interfaces:** Passive read-only `DiagnosticsSnapshot` sampled once per 250 ms for DOM text updates (zero per-frame DOM string allocation!).
- **Priority:** **M1** (FPS/ms/backend/asset counters) → **M4** (chunk/physics debuggers) → **M8** (profiler suite & automated budget assertions).
- **Major Risks:** Debug tools themselves allocating strings/DOM nodes or GPU wireframes that distort measurements. *Mitigation:* Pre-allocated ring buffers (`Float32Array`) for frame-time graphs and throttled DOM text writes.

---

## 3.4 Deterministic Frame Execution Pipeline

Every frame executes in a strict, documented order inside `CoreEngine`:

```
[Browser rAF(timestamp)]
  ├─ 1. Measure clamped frameDelta; update InputSnapshot
  ├─ 2. PreUpdate Stage (once/frame):
  │      ├─ World Streaming queue poll & time-sliced GPU upload (<= 1.5 ms budget)
  │      └─ World Floating-Origin rebase check (atomic if threshold crossed)
  ├─ 3. FixedUpdate Loop (while accumulator >= FIXED_DT [16.667 ms], max 4 steps):
  │      ├─ Snapshot Transform.prev = Transform.curr
  │      ├─ Enemy AI & NPC Systems -> emit AIIntent
  │      ├─ Character System (player Input + AIIntent) -> desired displacement
  │      ├─ Physics System (Rapier step, KinematicCharacterController, triggers)
  │      ├─ Combat System (swept shapeCasts, damage, hitstop)
  │      ├─ Interaction, Quest & Progression event flush
  │      └─ World Clock / Weather simulation step
  ├─ 4. PostUpdate Stage (once/frame, alpha = accumulator / FIXED_DT):
  │      ├─ Interpolate render transforms: lerp(Transform.prev, Transform.curr, alpha)
  │      ├─ Spring-Arm Camera update + collision clamp
  │      ├─ Animation System (FSM transitions, Mixer update, targeted IK)
  │      ├─ VFX System (particle/ribbon buffer updates)
  │      ├─ Audio System (listener + 3D panner sync, stem crossfades)
  │      └─ UI System (throttled HUD state sync)
  └─ 5. Render & Diagnostics Stage:
         ├─ Terrain CDLOD & Instance Culling -> Three.js Render Pass + Post-FX
         └─ Perf/Debug Tools sample counters
```

---

## 3.5 Data Flow Example (Player Swing → Hit)

1. **Input** (Core) → **Character** intent `attack`.
2. **Animation** plays swing clip; **Combat** registers an active hitbox window via `anim:event`.
3. **Physics** `castShape` during active window → hit detected on enemy `HURTBOX` collider.
4. **Combat** computes damage → mutates `HealthComponent` → emits `combat:hit` on **Event Bus**.
5. **VFX** spawns pooled impact burst; **Audio** plays spatial hit SFX; **Enemy AI** enters stagger/aggro; **Quest** passively increments objective if target tag matches.
6. **UI** updates enemy health bar via subscribed event; **Persistence** records state delta if enemy is a non-respawning boss/target.

No system calls another directly for cross-cutting notifications — they communicate through the typed Event Bus and shared ECS components.

---

## 3.6 Architectural Rules (Enforced in Code Review)

- **Synchronous, per-tick:** Systems read/write ECS components in deterministic pipeline order (zero allocation fast path).
- **Asynchronous, cross-cutting:** Notifications flow strictly through the typed `EventBus`.
- **Strict one-way layering:** Lower layers (`core`, `assets`, `rendering`, `physics`) **never** import upper layers (`gameplay`, `quest`, `ui`). Enforceable via folder boundaries / lint rules.
- **Single resource owner:** `AssetManager` alone owns GPU geometry/texture/material lifetimes; `PhysicsSystem` alone owns Rapier WASM handles. Prevents duplicate managers (§10 rule 3).
- **Fixed-step determinism:** Gameplay and physics read only `FixedUpdate` state; `Render` reads interpolated state.

---

## 3.7 Priority Timeline (Milestone Introduction Map)

- **M1:** Core Engine (01), Asset Mgmt core (19), UI shell (17), Perf/Debug basic (20), ECS + EventBus scaffolding.
- **M2:** Rendering Engine (02) + basic settings persistence (18).
- **M3:** Character System (06), Animation System (07), Physics System (08).
- **M4:** World Engine (03), Terrain & Biome (04), World Streaming (05), Interaction basic (12).
- **M5:** Combat System (09), Audio System (15), VFX System (16).
- **M6:** Enemy AI (10), NPC System (11).
- **M7:** Quest System (13), Inventory & Progression (14), Save & Persistence full (18), UI full menus/map (17).
- **M8:** Perf & Debug Tools full suite (20) + whole-stack optimization & polish.
- **M9:** Multi-region world & content expansion on the proven architecture.
