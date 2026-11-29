# Document 08 — First Implementation Specification (M1)

> Concrete engineering blueprint for **Milestone M1 — Project Foundation and Runtime**.
> **Status:** Ready for review. **Implementation has NOT started and will NOT start until M0 receives explicit approval.**

---

## 8.1 Exact M1 Scope & Non-Goals

### In Scope for M1
M1 establishes the rock-solid runtime spine upon which every subsequent milestone (M2–M9) builds without refactoring:
1. **Toolchain & Strict Build Pipeline:** TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`), Vite dev/build config tuned for Arena.ai live preview (`0.0.0.0`, `allowedHosts: true`, relative asset paths), and Vitest unit-test runner.
2. **Core Engine (`01`):** Application lifecycle controller (`boot → running → paused → disposed`), deterministic `60 Hz` fixed-timestep simulation accumulator (with `maxSubSteps = 4` spiral-of-death protection and Page Visibility auto-pause), and interpolated variable-rate render loop.
3. **In-House Typed ECS:** Lightweight entity ID allocator/recycler (`generation + index` to catch stale entity handles), typed component stores, cached multi-component queries, and ordered stage execution (`PreUpdate → FixedUpdate → PostUpdate → Render`).
4. **Typed Event Bus:** Zero-dependency pub/sub event bus (`on`, `once`, `off`, `emit`, deferred `enqueue`/`flush`) with compile-time TypeScript event payload map.
5. **Device-Agnostic Input System:** Semantic `InputActionMap` (`moveAxes`, `lookDelta`, `jump`, `sprint`, `interact`, `toggleDebug`) backed by a PC Keyboard/Mouse adapter, `InputContextStack` (`GAMEPLAY` vs `MENU`), and clean `IInputAdapter` contract ready for future Gamepad and Mobile/Android touch controls.
6. **Renderer Bootstrap Shell (`02`):** Async initialization of Three.js `WebGPURenderer` with automatic `WebGLRenderer` fallback (plus `?backend=webgl2` test override), active backend introspection, capped `devicePixelRatio` resize handler, and a clean minimal verification frame (reference grid + coordinate axes + subtle camera orbit heartbeat) proving the loop, interpolation, and GPU pipeline are live. *(Note: This verification grid is an explicit diagnostic fixture gated to M1/debug mode — never treated as a permanent game asset per §10 rule 4.)*
7. **Ref-Counted Asset Management Core (`19`):** `AssetManager` registry with `acquire()` / `release()` reference counting, in-flight request deduplication, accounted byte tracking, and deterministic `.dispose()` teardown hooks.
8. **DOM UI Shell (`17`) & Basic Perf/Debug Overlay (`20`):** Layered HTML/CSS root above `<canvas>`, boot/error banner support, and a toggleable (`F3` / `` ` ``) zero-GC developer HUD displaying rolling FPS, CPU fixed/render ms, active backend (`WebGPU` or `WebGL2`), DPR/resolution, live ECS entity count, and resident asset handle count.
9. **Documentation & Governance:** `CHANGELOG.md` initialized (M0 → M1), ADR index reference, and automated Vitest verification suite.

### Explicitly Out of Scope for M1 (Deferred to M2+)
- Custom TSL anime cel/ramp shaders, CSM shadows, sky/atmosphere, bloom/post-FX (`→ M2`).
- `@dimforge/rapier3d-simd` dependency, character controller, skeletal `.glb` character, animation FSM (`→ M3`, obeying §10 rule 2: *never install dependencies before the milestone that uses them*).
- CDLOD terrain, biomes, foliage instancing, world streaming workers (`→ M4`).
- Combat, audio, VFX, AI, quests, inventory, IndexedDB world saves (`→ M5–M7`).

---

## 8.2 Scalable Project Structure (Master Prompt §9)

### Full Target Architecture (Across M1–M9)
The codebase enforces strict one-way domain separation as milestones unlock:

```text
ar0xia/
├── docs/                          # M0 research, ADRs, technical art specs
│   └── M0-technical-research/
├── public/                        # Static compressed runtime assets (.glb, .ktx2, audio)
├── scripts/                       # Deterministic asset CI scripts (gltf-transform/LOD) [M2+]
├── src/
│   ├── main.ts                    # Thin browser entry point
│   ├── core/                      # [01] Loop, ECS, EventBus, Input, Time, Math pools
│   ├── assets/                    # [19] Ref-counted AssetManager, GLB/KTX2 loaders
│   ├── rendering/                 # [02] Three.js WebGPU/WebGL2, TSL shaders, CSM, Post-FX
│   ├── physics/                   # [08] Rapier WASM world, colliders, queries       [M3+]
│   ├── animation/                 # [07] Animation FSM, Mixer blending, targeted IK  [M3+]
│   ├── character/                 # [06] Player/humanoid controller, 3rd-person cam  [M3+]
│   ├── world/                     # [03] WorldEngine, floating origin, clock/weather [M4+]
│   │   ├── terrain/               # [04] CDLOD quadtree, biomes, foliage scatter     [M4+]
│   │   └── streaming/             # [05] Ring scheduler, Workers, chunk scopes       [M4+]
│   ├── gameplay/
│   │   ├── interaction/           # [12] Proximity/ray interactables                 [M4+]
│   │   ├── combat/                # [09] Combos, dodge/parry, swept hitboxes         [M5+]
│   │   ├── quest/                 # [13] Quest state graphs & objective trackers     [M7+]
│   │   └── progression/           # [14] Inventory, equipment, stats, XP             [M7+]
│   ├── ai/
│   │   ├── enemy/                 # [10] Behavior trees, perception, steering        [M6+]
│   │   └── npc/                   # [11] Schedules, dialogue hooks, crowd LOD        [M6+]
│   ├── audio/                     # [15] Web Audio mixer buses, 3D panners, stems    [M5+]
│   ├── vfx/                       # [16] Pooled GPU particles, slash ribbons         [M5+]
│   ├── persistence/               # [18] IndexedDB atomic saves, schema migrators    [M2/M7]
│   ├── ui/                        # [17] DOM/CSS HUD, menus, map, touch controls
│   └── debug/                     # [20] Perf profiler, telemetry HUD, leak asserts
├── tests/                         # Headless Vitest unit & integration suites
├── index.html
├── CHANGELOG.md
├── package.json
├── tsconfig.json
└── vite.config.ts
```

### Exact M1 File Tree (Zero Empty Folders — Obeying §9)
Per Master Prompt §9 (*"Do not create empty folders for systems that do not exist yet"*), **only** the directories containing active M1 modules will be created during M1:

```text
ar0xia/
├── docs/
│   └── M0-technical-research/     # (Created in M0)
├── src/
│   ├── main.ts                    # Bootstraps EngineApp into #app
│   ├── styles/
│   │   └── main.css               # Full-viewport canvas + safe-area DOM HUD layer
│   ├── core/
│   │   ├── EngineApp.ts           # Lifecycle, visibility guards, top-level orchestrator
│   │   ├── FixedStepLoop.ts       # 60 Hz accumulator + interpolation alpha math
│   │   ├── EventBus.ts            # Strongly typed pub/sub & queued event bus
│   │   ├── ecs/
│   │   │   ├── Entity.ts          # Generational entity IDs (index + generation)
│   │   │   ├── ComponentStore.ts  # Dense typed component storage
│   │   │   ├── World.ts           # Entity/component queries & stage runner
│   │   │   └── System.ts          # ISystem interface & execution phases
│   │   └── input/
│   │       ├── InputActions.ts    # Semantic InputSnapshot & InputContextStack
│   │       ├── InputManager.ts    # Aggregates active IInputAdapter instances
│   │       └── KeyboardMouseAdapter.ts
│   ├── assets/
│   │   └── AssetManager.ts        # Ref-counted acquire/release, dedup, dispose audit
│   ├── rendering/
│   │   ├── RendererService.ts     # WebGPURenderer + auto WebGL2 fallback, DPR clamp
│   │   └── DiagnosticsScene.ts    # Clean disposable M1 runtime heartbeat fixture
│   ├── ui/
│   │   └── UIShell.ts             # DOM overlay root, boot status / fatal error view
│   └── debug/
│       └── PerfDebugOverlay.ts    # Throttled FPS, ms, backend, entity & asset HUD
├── tests/
│   ├── core/
│   │   ├── FixedStepLoop.test.ts
│   │   ├── EventBus.test.ts
│   │   ├── World.ecs.test.ts
│   │   └── InputManager.test.ts
│   └── assets/
│       └── AssetManager.test.ts
├── index.html
├── CHANGELOG.md
├── .gitignore
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## 8.3 Setup & Environment Requirements

### Minimal Dependency Manifest (§10 Rule 2 Compliance)
Only 1 runtime package and 3 dev packages are permitted in M1:
- **Runtime `dependencies`:**
  - `three` (pinned exact `0.187.x` or latest verified stable `0.17x–0.18x` on `registry.npmjs.org`)
- **Development `devDependencies`:**
  - `typescript` (`~5.7.x+`)
  - `vite` (`~6.x` / latest stable)
  - `vitest` (matching Vite major)
  - `@types/three` (matching `three` version exactly)

*(Zero CSS frameworks, zero state libraries, zero unused physics/audio packages until their milestone.)*

### TypeScript & Vite Configuration Standards
- **`tsconfig.json`:** `target: "ES2022"`, `module: "ESNext"`, `moduleResolution: "bundler"`, `strict: true`, `noImplicitAny: true`, `strictNullChecks: true`, `noUncheckedIndexedAccess: true`, `noUnusedLocals: true`, `isolatedModules: true`, `noEmit: true`.
- **`vite.config.ts` (Arena Live Preview Ready):**
  - `server: { host: '0.0.0.0', port: 5173, strictPort: true, allowedHosts: true }` — guarantees the proxied `https://{port}-{sandboxId}.e2b.app` preview renders immediately without host/CORS rejection.
  - Relative/clean asset URLs — zero hardcoded `http://localhost` references anywhere in browser code.
  - `build: { target: 'es2022', sourcemap: true }` with manual vendor chunking (`three`) so engine bundle size is tracked cleanly from day one.

---

## 8.4 Ordered M1 Implementation Tasks

When M1 is approved, work proceeds sequentially through these 10 atomic tasks:

| Task | Description | Key Deliverable |
| --- | --- | --- |
| **T1.1** | Initialize `.gitignore`, `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, and install exact pinned dependencies. | Clean `npm run typecheck` & `npm run build` skeleton. |
| **T1.2** | Implement `EventBus` with strict TypeScript event map, `on`/`once`/`off`/`emit`, and deferred queue flushing. | `src/core/EventBus.ts` + `EventBus.test.ts`. |
| **T1.3** | Implement Generational ECS (`Entity`, `ComponentStore`, `World`, `ISystem` stages) with zero-allocation cached iteration. | `src/core/ecs/*` + `World.ecs.test.ts`. |
| **T1.4** | Implement `FixedStepLoop` (`60 Hz`, `alpha` interpolation factor, `maxSubSteps = 4`, tab-blur `dt <= 0.1s` clamp). | `src/core/FixedStepLoop.ts` + `FixedStepLoop.test.ts`. |
| **T1.5** | Implement `InputManager`, `InputContextStack`, and `KeyboardMouseAdapter` (with clean `IInputAdapter` interface for future mobile touch). | `src/core/input/*` + `InputManager.test.ts`. |
| **T1.6** | Implement `AssetManager` core (ref-counted `AssetHandle`, concurrent load deduplication, accounted byte ledger, deterministic `.dispose()` callback). | `src/assets/AssetManager.ts` + `AssetManager.test.ts`. |
| **T1.7** | Implement `RendererService` wrapping Three.js `WebGPURenderer` (`await renderer.init()`) with automatic WebGL2 fallback + `?backend=webgl2` query support + DPR clamp & resize handling. | `src/rendering/RendererService.ts`. |
| **T1.8** | Implement `UIShell` and `PerfDebugOverlay` (ring-buffer frame-time tracker + 4 Hz throttled DOM text updates, `F3` toggle, backend/entity/asset readout). | `src/ui/UIShell.ts`, `src/debug/PerfDebugOverlay.ts`, `src/styles/main.css`. |
| **T1.9** | Wire `EngineApp` + disposable `DiagnosticsScene` in `src/main.ts` so interpolated fixed-step ECS entities drive a smooth visual heartbeat frame. | Working end-to-end M1 runtime. |
| **T1.10** | Run full verification protocol, start live preview server via `start_process`, inspect logs/warnings, and record M1 entry in `CHANGELOG.md`. | Verified M1 release ready for M2. |

---

## 8.5 M1 Verification Procedure & Acceptance Criteria

Per Master Prompt §10 rules 6 & 10 (*"Test actual running functionality"* and *"Never claim a feature is complete without verification"*), M1 is only complete when every check below passes:

### 1. Automated Static & Unit Gates (Sandbox CLI)
1. `npm run typecheck` (`tsc --noEmit`) exits `0` with zero errors or warnings.
2. `npm run test` (`vitest run`) exits `0`, passing assertions for:
   - Generational entity recycling rejecting stale IDs.
   - Component addition, removal, and multi-component query determinism.
   - `FixedStepLoop` running exact tick counts for synthetic frame deltas and clamping a simulated `5,000 ms` tab-sleep spike without spiral-of-death.
   - `EventBus` listener ordering, unsubscription during emit, and queued flush.
   - `InputManager` suppressing `GAMEPLAY` actions when `MENU` context is pushed, and merging multiple `IInputAdapter` sources cleanly.
   - `AssetManager` deduplicating parallel `acquire('foo')` calls, keeping resource alive at `refCount = 1`, and invoking `dispose()` **immediately and exactly once** when `refCount` reaches `0`.
3. `npm run build` exits `0` and outputs clean ES2022 production bundles with inspected gzip sizes.

### 2. Live Runtime & Preview Gates
1. Start Vite dev server bound to `0.0.0.0:5173` via `start_process` (`name: "AR0XIA Runtime"`), wait on port readiness, and confirm **zero** host/iframe preview warnings.
2. Verify in browser preview:
   - Boot screen transitions smoothly into the live `<canvas>` + HUD overlay with zero console errors.
   - `PerfDebugOverlay` displays active backend (`WebGPU` or `WebGL2`), steady FPS/frame-time, DPR clamp, entity count, and `0` leaked assets.
   - Appending `?backend=webgl2` forces the WebGL2 fallback path cleanly and renders identically.
   - Pressing WASD / Space updates semantic input state; pressing `F3` toggles the debug overlay cleanly; resizing the viewport updates aspect ratio & DPR without stretching.

---

## 8.6 Phase Gate — Awaiting Explicit Approval

> **STOP CONDITION REACHED (Master Prompt §12):**
> M0 (Technical Research, Feasibility & Architecture Design) is complete across Documents `01`–`08` and `references.md`.
> No M1 source code, `package.json`, or scaffolding folders have been created.
> **Implementation of M1 awaits your review and explicit approval.**
