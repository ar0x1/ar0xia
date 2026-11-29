# Document 07 — Technical Risks & Mitigation Register

> Honest engineering assessment of the browser, engine, rendering, physics, asset, and environment risks facing AR0XIA — paired with concrete architectural mitigations and fallback plans.

---

## 7.1 Executive Risk Matrix

| ID | Risk Title | Category | Likelihood | Impact | Target Mitigation Milestone |
| --- | --- | --- | --- | --- | --- |
| **R-01** | Browser Tab VRAM / Unified-RAM Exhaustion (Silent OOM Crash) | Browser Platform | High | Critical | M1 (ref-count) → M4 (streaming caps) |
| **R-02** | WebGPU Incomplete Coverage (~14.3% Gap) & Driver Quirks | Engine / Browser | Certain | High | M1–M2 (auto WebGL2 fallback + TSL) |
| **R-03** | Three.js `WebGPURenderer` Experimental Edges / Slower Cases | Engine | Medium | High | M1–M2 (backend abstraction + `?backend=`) |
| **R-04** | WebGPU vs WebGL2 Compute Asymmetry (Culling & Particles) | Rendering | Certain | Medium | M2–M5 (dual-path spatial patch cull) |
| **R-05** | Shader Pipeline Compilation Hitches During Traversal | Rendering / Perf | High | High | M2–M4 (`compileAsync` + uber-shaders) |
| **R-06** | Main-Thread JS / V8 Garbage-Collection Frame Spikes | Browser / Perf | High | High | M1–M8 (Workers + zero-GC object pools) |
| **R-07** | 32-Bit Float Precision Jitter at Multi-Kilometer Coordinates | Massive World | Certain (if unmitigated) | High | M4 (Floating-origin rebasing) |
| **R-08** | Visual CDLOD Terrain vs Rapier Heightfield Seam Mismatch | World / Physics | Medium | High | M4 (shared height grid + geomorphing) |
| **R-09** | Rapier WASM Async Init, Panic Opacity & Collider Handle Leaks | Physics | Medium | Medium | M3 (boot barrier + scoped teardown) |
| **R-10** | Original Stylized Anime Asset Bottleneck & Rig Consistency | Art / Pipeline | High | High | M2–M4 (modular kits + CI `gltf-transform`) |
| **R-11** | Browser UX Friction (Pointer Lock, Tab Blur, Audio Autoplay, Storage Eviction) | Browser Platform | Certain | Medium | M1–M7 (platform lifecycle guards) |
| **R-12** | Headless Dev Sandbox Constraints (No Local GPU in Container) | Dev Environment | Certain | Medium | M1–M8 (headless Vitest + Live Preview) |

---

## 7.2 Detailed Risk Analysis & Mitigations

### A. Browser Platform Limitations

#### R-01: Browser Tab Memory Ceiling & Silent OOM Termination
- **Problem:** Unlike native PC engines (Unreal/Unity) with direct OS virtual-memory paging and explicit `DXGI`/`Vulkan` memory heaps, browsers enforce opaque per-tab memory limits (~2–4 GB on desktop 64-bit, **~1.0–1.5 GB total unified RAM+VRAM on Android/iOS**). Worse, Three.js `BufferGeometry`, `Texture`, and render targets live in unmanaged GPU memory invisible to the JS garbage collector; leaking them kills the tab abruptly (`RESULT_CODE_HUNG` / `Aw, Snap!`).
- **Mitigation:**
  1. Single gateway `AssetManager` with mandatory `acquire()` / `release()` reference counting (M1).
  2. Mandatory KTX2 GPU-compressed textures (4–8× smaller in VRAM than PNG/JPG) [refs 8, 11].
  3. Accounted GPU byte tracker enforcing soft/hard LRU watermarks (`≤ 350 MB` mobile, `≤ 1.15 GB` Rec PC) with automated zero-leak tests on chunk unload (M4/M8).

#### R-06: Single Main UI Thread & Stop-the-World GC Spikes
- **Problem:** Browser input, DOM layout, `requestAnimationFrame`, Three.js scene traversal, and audio scheduling contend for a single main thread. Allocating temporary JS objects per tick triggers V8/JavaScriptCore minor/major GC pauses (5–30 ms), ruining 60 FPS action combat feel.
- **Mitigation:**
  1. Offload network decompression (Meshopt/Basis) and procedural biome scatter math to **Web Workers** transferring `ArrayBuffer`s via zero-copy `Transferable`s (M4).
  2. Strict **Zero-GC Hot-Loop Coding Standard**: pre-allocated module scratch vectors, typed-array ECS stores, and ring pools for particles/hitboxes/SFX (M1–M8).
  3. Time-slice main-thread GPU buffer/texture mounting to `<= 1.5 ms/frame` (M4).

#### R-11: Browser Lifecycle Quirks (Tab Throttling, Pointer Lock, Autoplay, Storage Quota)
- **Problem:**
  - Switching tabs throttles `rAF` to `<= 1 Hz` or `0 Hz`; naive `dt = now - last` produces a 45-second physics step that launches the character into orbit.
  - Browsers block `AudioContext` playback until a trusted user gesture (`click`/`keydown`) and exit Pointer Lock when `Escape` is pressed (consuming ~1–2 s security cooldown before re-locking in some browsers).
  - `IndexedDB` under "best-effort" storage can be evicted on low-disk mobile devices.
- **Mitigation:**
  - Clamp `frameDelta <= 0.1 s` and auto-pause simulation on `visibilitychange` (M1).
  - Unlock `AudioContext` on the Main Menu / "Click to Enter AR0XIA" interaction and suspend cleanly when hidden (M5).
  - Decouple `Escape` menu transitions gracefully from Pointer Lock cooldowns via `InputContextStack` (M3/M7).
  - Request `navigator.storage.persist()` for `IndexedDB` saves and provide one-click JSON `.ar0xia-save` export/import backup (M7).

---

### B. Engine & Rendering Backend Limitations

#### R-02: WebGPU Non-Universality (~14.3% Gap in 2026)
- **Problem:** While WebGPU reached Baseline in Jan 2026 (~85.7% full + 1.6% partial global coverage), **Firefox on Linux and Android remains incomplete**, corporate/older GPUs may blacklist adapters, and ~14–30% of real-world sessions still require WebGL2 [refs 1–5].
- **Mitigation:** Never assume `navigator.gpu !== undefined` means a usable adapter (`requestAdapter()` can still return `null`!). Always initialize Three.js `WebGPURenderer` with automatic WebGL2 fallback enabled, author all custom shaders in **TSL** (transpiling to WGSL and GLSL ES 3.00), and test `?backend=webgl2` at every milestone gate.

#### R-03: Three.js `WebGPURenderer` Maturity & Regressions
- **Problem:** Three.js's documentation still notes experimental surfaces in `WebGPURenderer`, and certain draw patterns or post-processing passes can perform worse on `WebGPURenderer` than mature `WebGLRenderer` on specific drivers [refs 2, 5].
- **Mitigation:**
  1. Pin exact Three.js minor versions (`0.187.x` — never floating `^` upgrades without full visual/perf regression runs).
  2. Isolate all Three.js renderer setup inside `src/rendering/` so gameplay/world code never touches backend internals.
  3. Maintain runtime telemetry + user setting / URL flag (`Auto | WebGPU | WebGL2`) so problematic driver combinations can fall back cleanly.

#### R-04: Compute Shader Asymmetry Between WebGPU and WebGL2
- **Problem:** WebGPU offers compute shaders (`15–30×` faster GPU culling/particles [refs 3, 9]), whereas WebGL2 has **zero compute shader support**. Building world density that *requires* compute shaders to hit 30 FPS would break the WebGL2 fallback.
- **Mitigation:** Design **spatial sub-patch `InstancedMesh` bucketing (`32 m × 32 m`)** as the universal baseline (fast on both WebGL2 and WebGPU), then layer WebGPU `ComputeInstanceCulling` and compute particle counts as a progressive enhancement for High/Ultra WebGPU tiers (M4–M8).

#### R-05: Shader Compilation Stutters
- **Problem:** First-time compilation of complex TSL node graphs (anime ramp + CSM shadows + fog + skinning) into DXIL/SPIR-V/Metal pipelines on the main thread can freeze rendering for 50–300 ms.
- **Mitigation:** Keep material permutations bounded (parameterized uber-materials via uniforms/attributes rather than dynamic shader-graph mutation), run a boot warmup scene, and invoke `await renderer.compileAsync()` inside the streaming mount queue before enabling chunk visibility.

---

### C. Massive-World, Physics & Asset Risks

#### R-07: Floating-Point Precision Breakdown Beyond 4 km
- **Problem:** Large open-world coordinates (`x = 12,400.05`) lose sub-millimeter precision in 32-bit GPU vertex shaders and physics broadphases, causing twitching anime face outlines and shimmering ruin seams.
- **Mitigation:** Authoritative `(sectorX, sectorZ, localOffset)` coordinates with atomic `512 m` floating-origin rebasing built directly into `WorldEngine` at M4 (Doc 04 §4.1).

#### R-08: Terrain Visual-to-Physics Mismatch & Chunk Border Snagging
- **Problem:** If CDLOD terrain morphs vertices on GPU differently from Rapier's heightfield collider, character feet float or clip underground; adjacent Rapier `heightfield` / `trimesh` edges can also cause "internal edge" capsule snagging when sprinting across chunk seams.
- **Mitigation:**
  1. Feed both GPU height texture and Rapier `ColliderDesc.heightfield` from the exact same quantized `65 × 65` sample grid, with `0%` geomorph factor inside Ring 1 (`0–64 m` around player).
  2. Overlap border sample rows identically between chunk `(cx, cz)` right edge and `(cx+1, cz)` left edge, and configure Rapier `KinematicCharacterController` `autostep` + `offset` skin width (`0.02 m`).

#### R-09: Rapier WASM Lifecycle & Debugging Complexity
- **Problem:** `@dimforge/rapier3d-simd` requires async WASM instantiation (`await RAPIER.init()`) before any physics types exist, and freeing a Rust body twice or reading a stale handle throws an opaque WASM `unreachable` trap [refs 6, 7].
- **Mitigation:** Gate simulation startup behind an explicit boot sequence; wrap all Rapier handles inside `PhysicsSystem` (never expose raw WASM pointers to gameplay systems) with idempotent handle-validity checks before removal.

#### R-10: Original Anime Asset Production & Scope Creep
- **Problem:** Master Prompt §2 & §10 strictly forbid copying external IP or shipping permanent primitive placeholders. Yet building a massive world with inconsistent `.glb` exports (uncompressed 4K PNGs, 150k-poly props, incompatible skeletons) will stall development or blow frame budgets.
- **Mitigation:**
  1. Establish a strict **Technical Art Spec** before M3/M4: standardized humanoid bone hierarchy, target triangle counts per LOD, shared trim-sheet palettes, and procedural TSL shaders that elevate clean mid-poly geometry into rich stylized anime visuals.
  2. Automate `gltf-transform` (Meshopt + KTX2 + LOD simplify + budget check) as a repeatable CLI pipeline script.
  3. Enforce regional scope discipline: polish Region 01 thoroughly before expanding in M9.

---

### D. Development Environment Constraints (Arena.ai)

#### R-12: Headless Linux Container Without Local GPU / Browser Binary
- **Problem:** Inspection of the current workspace confirmed: Linux x86_64 container, `2 vCPUs`, `3.8 GB RAM`, Node `v22.22.3`, outbound network allowlisted to `github.com`, `registry.npmjs.org`, and `pypi.org`, and **no local Chromium/GPU driver** inside the container.
- **Mitigation:**
  1. Decouple simulation from WebGPU/WebGL context creation so 100% of ECS, EventBus, fixed-step loop, Rapier WASM physics, streaming math, combat, quest, and save systems run fast, deterministic **headless tests in Vitest on Node 22**.
  2. Configure Vite (`host: '0.0.0.0'`, `allowedHosts: true`, relative URLs) and run via `start_process` so real WebGPU/WebGL2 rendering is verified interactively in the user's live browser preview.
  3. Expose an in-app **Diagnostics Snapshot Export** in `PerfDebugOverlay` so real client GPU timings/counters can be captured and verified objectively at each milestone.
