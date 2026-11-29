# Document 01 — Technology Comparison

> Scope: evaluate the best available technologies for every major AR0XIA system, with alternatives, before committing.
> All version numbers and support figures below are drawn from 2026 sources (see `references.md`). Figures are as of late 2026 and will drift — re-verify at M1.

---

## 1.1 3D Engine Comparison

| Factor | **Three.js** | **Babylon.js** | **PlayCanvas** | Raw WebGL2 | Raw WebGPU |
| --- | --- | --- | --- | --- | --- |
| Type | Rendering library (assemble it) | Full game engine | Engine + hosted editor | Low-level API | Low-level API |
| Language | JS (TS defs) | **TypeScript-first** | TS/JS | JS/WGSL | JS/WGSL |
| Current ver. (late 2026) | ~r187 (0.187.0) | ~9.35 (v9, 9.0 Mar 2026) | ~engine 2.x | — | — |
| License | MIT | Apache 2.0 | MIT/Commercial | — | — |
| Bundle (gzip) | ~185 KB core, ~300 KB `three/webgpu` | ~1.8 MB full `@babylonjs/core` | ~615 KB | 0 (you write it) | 0 |
| WebGPU | `WebGPURenderer` + **automatic WebGL2 fallback** | `WebGPUEngine` (chosen at startup, `initAsync()`) | Beta, auto-fallback WebGL2 | n/a | native |
| Built-in tools | Few (add-ons/community) | Inspector, NME, Playground, GUI, physics, WebXR | Editor, physics, GUI | none | none |
| Ecosystem / downloads | ~34.6M weekly npm, ~118k GitHub stars | ~376k weekly npm, ~26k stars | smaller | — | — |
| Best fit | Custom, flexible, largest ecosystem | Batteries-included game/sim | Team-based mobile games | Max control, huge cost | Max control, huge cost |

**Key verified facts**
- WebGPU is **Baseline since January 2026**: Chrome/Edge 113+, Safari 26+ (macOS Tahoe, iOS, iPadOS, visionOS), Firefox 141+ (Windows) / 145+ (macOS Tahoe ARM64). Coverage ≈ **85.7% full + 1.6% partial** (caniuse, Aug 2026). Firefox **Linux and Android remain not fully stable** in 2026. [refs 1–5]
- Three.js `WebGPURenderer` is production-ready (since ~r171, late 2025) **with automatic WebGL2 fallback** — the fallback is the decisive differentiator vs Babylon, whose `WebGPUEngine` requires an explicit startup choice and a manual WebGL path. [refs 1, 2, 5]
- Three.js's own manual still labels `WebGPURenderer` **experimental** in places, and *some scenes run faster on `WebGLRenderer`* as of Oct 2026 — so the fallback is not cosmetic, it is a real safety net. [refs 2, 5]

**Verdict for AR0XIA:** Three.js. Rationale (full reasoning in Doc 02): smaller tree-shakeable core, largest ecosystem and talent pool, automatic WebGPU→WebGL2 fallback that protects the "PC-first, mobile-ready" mandate, and TSL lets us write shaders once for both backends. Babylon's batteries (built-in GUI/Inspector/physics) are attractive but its larger bundle and manual WebGPU/WebGL split conflict with our fallback requirement and keep us inside one vendor's opinionated framework. We will build our own thin engine layer over Three.js rather than adopt a heavier engine.

---

## 1.2 Rendering Backend Comparison (WebGL2 vs WebGPU)

| Capability | WebGL2 | WebGPU |
| --- | --- | --- |
| Availability | Every current browser | ~85.7% (2026), gaps on old/Linux-Firefox/Android-Firefox |
| CPU overhead | Higher (state machine, per-draw validation) | Lower (baked pipelines, less validation) |
| Compute shaders | No | **Yes** — GPU culling, particles, terrain, fluid sim |
| Draw-call ceiling | Hundreds comfortable, thousands painful | Much higher; indirect/multi-draw possible |
| Shader language | GLSL ES 3.00 | WGSL (or TSL→WGSL/GLSL) |
| Performance vs native | baseline | ~80% of native (honest ~20% gap) [ref 3] |

**TSL (Three.js Shading Language)** is the pragmatic choice: write shader logic once in a JS-like node graph; it transpiles to **WGSL on WebGPU and GLSL ES 3.00 on WebGL2** [ref 1]. This removes the "two shader codebases" maintenance burden that would otherwise make the WebGL fallback expensive to keep alive.

**Verdict:** Target WebGPU, **require** a real WebGL2 fallback. Feature-detect `navigator.gpu` at startup; never assume WebGPU present. Don't expect an automatic free speedup — profile per scene; WebGPU wins hardest on compute/draw-call-heavy workloads (particles, vegetation, culling), not uniformly. [ref 4]

---

## 1.3 Physics Comparison

| Engine | Lang | 3D | Notes | Body ceiling @60fps | Bundle |
| --- | --- | --- | --- | --- | --- |
| **Rapier** | Rust/WASM (SIMD) | 2D+3D | Best web perf 2026; built-in character controller, CCD, deterministic mode, ray/shape-cast | 2,000+ | ~500 KB–1.4 MB WASM |
| Cannon-es | JS | 3D | Simple, no WASM; good for prototypes | ~500 | ~150 KB |
| Ammo.js | C++/WASM (Bullet) | 3D | Broad features (soft bodies, vehicles) | ~1,000 | 1–2 MB |
| Havok | C++/WASM | 3D | Best **with Babylon.js** | 2,000+ | wasm |
| Jolt | C++/WASM | 3D | AAA features, active maintenance | high | wasm |

**Verified facts:** Rapier is the **best overall web physics engine in 2026** (WASM+SIMD, 2–5× faster than its 2024 release), with colliders (box/sphere/capsule/cylinder/cone/convex hull/**trimesh**/**heightfield**), joints, a **built-in character controller**, ray & shape casting, **CCD** (no tunneling), and an optional **deterministic** mode. Downsides: async WASM init, larger binary, harder WASM debugging. [refs 6, 7]

**Verdict:** Rapier. It covers character movement, terrain collision (heightfield/trimesh), rigid bodies, triggers (intersection queries), and combat hit detection (shape/ray cast). Its SIMD build (`@dimforge/rapier3d-simd`) matches our PC-first target; the async init is minor and handled at boot. We do **not** need Babylon's Havok because we are not using Babylon.

---

## 1.4 Animation Comparison

| Approach | Notes for AR0XIA |
| --- | --- |
| **glTF skeletal animation** | Industry standard; Three.js `GLTFLoader` imports skinned meshes + clips; `AnimationMixer` blends. Primary pipeline. |
| Three.js `AnimationMixer` | Cross-fade, additive, weight blending between clips; pairs with a state machine we write. |
| Babylon `AnimationGroup` | Built-in grouping/blending — only relevant if we used Babylon (we are not). |
| IK | `CCDIKSolver` (Three.js examples) or `three-ik` for foot placement; facial animation via blendshapes/morph targets in glTF. |
| Performance | Keep animated bone counts modest; use GPU skinning (built in); LOD-out animation for distant NPCs. |

**Verdict:** glTF clips + Three.js `AnimationMixer` under our own animation state machine (Doc 03, Animation System). IK as a targeted post-pass (feet, hands) — not global.

---

## 1.5 UI Comparison

| Approach | Fit for AR0XIA |
| --- | --- |
| **DOM/CSS + TypeScript** | HUD/menus/map/inventory as HTML layered over canvas. Zero extra 3D cost, fully responsive, easiest mobile/touch path, no framework lock-in. **Chosen.** |
| Babylon GUI | Nice but couples us to Babylon; skip. |
| React + R3F + Drei | Powerful but adds a framework + reconciler; overkill for a DOM HUD and risks mixing UI and render loops. Defer; not selected. |
| Canvas/2D UI | More control but reinvents layout/text; not worth it for menus. |

**Verdict:** DOM/CSS HUD driven by a TypeScript UI manager that subscribes to game events. Keeps "avoid unnecessary framework complexity" (master prompt §4/H).

---

## 1.6 Asset Pipeline Comparison

| Decision | Recommendation | Why (verified) |
| --- | --- | --- |
| Format | **glTF / binary `.glb`** | One file = one request, simpler caching, no missing-asset errors [ref 12] |
| Geometry compression | **Meshopt** (default) | Fast SIMD decode, ~8 KB decoder, also compresses animations & morphs; pairs with gzip/Brotli on server [refs 8, 11] |
| Alt geometry | Draco | 10–20% smaller but heavier CPU decode; use only when geometry dominates [refs 8, 11] |
| Textures | **KTX2 / Basis Universal** | Stays GPU-compressed in VRAM (4–8× less GPU memory); critical for mobile thermals [refs 8–11] |
| Tools | **`gltf-transform` CLI** + `gltfpack` | `optimize --compress meshopt --texture-compress ktx2`, `resize`, `simplify` (LOD), `flatten`, `dedup`, `prune` [refs 8–11] |
| LODs | Generate at export (e.g. `simplify --ratio 0.5`) | Required for open-world draw-call budgets [ref 10] |

**Verdict:** `.glb` → `gltf-transform optimize` (Meshopt + KTX2) → per-asset LODs → CDN with immutable cache headers. Treat optimization as a deterministic CI step, not a manual export toggle.

---

## 1.7 Programming & Gameplay Architecture Comparison

| Concern | Recommended Approach | Alternatives Considered | Rationale for AR0XIA |
| --- | --- | --- | --- |
| **Language** | **TypeScript (strict mode)** | Plain JavaScript (ES2024+) | Plain JS speeds up 1-file prototypes, but across 20 subsystems, streaming schemas, and ECS components, strict TypeScript prevents interface drift, null bugs, and silent refactor breakage. Transpiled via esbuild/Vite with `tsc --noEmit` in CI [ref 13]. |
| **Entity model** | **Lightweight In-House ECS** (SoA/typed component maps) | Deep OOP inheritance (`Actor → Pawn → Character → Enemy`); 3rd-party ECS (`bitECS`, `Miniplex`) | Deep OOP trees break down when entities mix traits (e.g. destructible + interactable + quest-target + physics-prop). `bitECS` (raw typed arrays only) hurts ergonomics for string/object handles, while `Miniplex` adds external coupling. A ~300-LOC custom TypeScript ECS gives typed queries, deterministic system order, clean save serialization, and zero external dependency risk. |
| **Cross-system messaging** | **Typed Pub/Sub Event Bus** | Direct singleton imports / Redux-style global store | Direct imports create circular dependencies between Combat, UI, Quest, Audio, and VFX. A typed synchronous/queued event bus decouples emitters from listeners with negligible overhead. |
| **State management** | **ECS World State + Domain Stores** (Settings, Session, Save Delta) | Redux / Zustand / MobX | Heavy UI state libraries add unnecessary dependencies and GC churn on 60 Hz simulation data. Pure TS stores + event subscriptions suffice. |
| **Async loading & concurrency** | **Abortable Priority Queue + Web Workers** (`Transferable` buffers) | Main-thread `Promise.all` loading | Main-thread decompression stalls frame pacing during open-world traversal. Workers handle Meshopt/Basis decode and procedural scatter math off-thread. |
| **Memory management** | **Explicit Ref-Counted Handle Registry + Object Pools** | Relying on JS Garbage Collector & Three.js implicit GC | Browser WebGL/WebGPU buffers, textures, shaders, and Rapier WASM colliders are **never freed by JS GC** — they require explicit `.dispose()` / `removeCollider()`. Hot-loop math uses pre-allocated scratch vectors to avoid GC frame spikes. |

**Verdict:** Strict TypeScript + thin custom ECS + typed Event Bus + ref-counted Asset Registry + Worker-backed streaming. Maximum clarity, zero framework bloat.

---

## 1.8 Stylized Anime Graphics, Shaders & VFX Comparison

AR0XIA targets high-quality stylized anime visuals inspired by the environmental richness and character expressiveness of modern anime open-world RPGs (e.g. *Wuthering Waves* as a quality benchmark, with 100% original art direction). Pure photorealistic PBR makes anime characters look plastic/uncanny, while flat 2D cel-shading makes massive landscapes look flat and lifeless.

| Visual Feature | Evaluated Options | Selected Strategy for AR0XIA |
| --- | --- | --- |
| **Character Shading** | Standard PBR vs 2-band Toon (`MeshToonMaterial`) vs **Custom TSL Stylized Anime Shader** | **Custom TSL Anime Character Shader:** multi-stop ramp diffuse (warm/cool shadow tinting), artist-controlled occlusion/shadow masks, stylized anisotropic hair highlight band, metallic/eye specular accents, and subtle rim light. Runs identically on WebGPU and WebGL2 via TSL [ref 1]. |
| **Anime Face Lighting** | Standard vertex normals vs **Modified Face Normals / SDF Face Shadow Map** | **SDF (Signed Distance Field) shadow threshold texture** (with Spherical/proxy-head normal fallback): prevents ugly nose/cheek self-shadow artifacts across any sun angle during dynamic day/night cycles. |
| **Character Outlines** | Post-process Sobel edge detect vs **Inverted-Hull Backface Extrusion** | **Hybrid:** Inverted-hull vertex-color-weighted backface pass on characters (crisp, controllable line weight on chins/hair, zero background bleed) + subtle depth/normal crease accent in post-processing where budget allows. |
| **Environment Materials** | Flat Toon vs **Stylized PBR ("Painted Realism")** | **Stylized PBR in TSL:** Painterly base-color palettes, softened roughness response, height-blended triplanar cliff/grass transitions, overhead scrolling cloud-shadow projection, and stylized foliage subsurface translucency. |
| **Shadows** | Single `DirectionalLight` shadow map vs **Cascaded Shadow Maps (CSM)** | **CSM (2–4 cascades depending on tier)** covering near character detail (0–15 m) out to mid-range landmarks (150–300 m), fading smoothly into baked terrain ambient occlusion and cloud shadows beyond [ref 9]. |
| **Atmospheric Fog & Sky** | Linear fog vs **Dual Height + Aerial-Perspective Exponential Fog & Dynamic Sky** | **Height + Distance Aerial Perspective in TSL:** Separates foreground, mid-ground ruins, and distant mountain silhouettes with color-graded atmospheric scattering across dawn, noon, dusk, and starlit night. |
| **Water Rendering** | Full FFT ocean + planar reflection pass vs **Stylized Depth-Absorbing Water Shader** | **TSL Stylized Water:** Depth-buffer shallow-to-deep color ramp, shoreline intersection foam, dual-scrolling normal/Gerstner ripples, flow-map support for rivers/waterfalls, skybox specular + optional SSR/planar reflection on High/Ultra PC. |
| **Vegetation & Wind** | Static meshes vs **Instanced Vertex-Wind + Player Bend** | **`InstancedMesh` grass/foliage** driven by world-space wind noise waves, per-instance phase/color variation, view-aligned normal smoothing (fluffy anime tree canopies), and player-position sphere bend. GPU compute culling on WebGPU; chunk-level frustum/LOD culling on WebGL2 [ref 9]. |
| **Particles & VFX** | CPU per-sprite `Mesh` churn vs **Pooled Instanced / Compute Billboards & Ribbon Trails** | **GPU-instanced particle buffers & sword/skill ribbon trails** (compute-updated on WebGPU, vertex/buffer-updated on WebGL2) with zero per-frame JS allocations. |
| **Post-Processing** | Heavy multi-pass deferred stack vs **Lean Stylized Post Stack** | Single HDR scene pass → **Selective Mipmap Bloom** (emissive runes, futuristic tech, weapon trails) → **Stylized Color Grading / Tonemapping (ACES / Custom Anime LUT)** → **FXAA/SMAA**. Optional GTAO on Recommended/High PC; disabled on Mobile/Min PC. |

**Verdict:** Hybrid "Stylized Anime Characters + Painterly Stylized-PBR World" authored in TSL. Delivers unmistakable anime visual identity at achievable browser GPU cost.

---

## 1.9 Audio Architecture Comparison

| Solution | Pros | Cons | Fit for AR0XIA |
| --- | --- | --- | --- |
| **Native Web Audio API** (`AudioContext`, `PannerNode`, `GainNode`, `BiquadFilterNode`, `DynamicsCompressorNode`) | Zero bundle size, native 3D spatialization (`HRTF` on PC / `equalpower` on low-end/mobile), sample-accurate crossfades for interactive music stems, low-pass occlusion filtering for caves/underwater | Requires writing a thin ~250-LOC bus/pool wrapper and browser user-gesture unlock handler | **Selected.** Full control over spatialization, mixer buses (`Master`, `BGM`, `SFX`, `Voice`, `Ambience`), and voice-stealing budgets without external bloat. |
| Three.js `Audio` / `PositionalAudio` | Convenient scene-graph transform binding | Thin wrapper over Web Audio API; still needs custom pooling, bus routing, and adaptive music logic | **Partial:** Borrow transform-sync math, but own the `AudioSystem` bus/pooling layer directly in ECS. |
| Howler.js | Easy API, battle-tested Web Audio wrapper | ~10 KB extra dep, less flexible custom DSP node graphs (e.g. cave reverb/filter sends, stem-synced combat music) | Rejected (unnecessary dependency; native Web Audio is Baseline across all modern browsers). |
| Tone.js / FMOD HTML5 | Rich synthesis (Tone) or studio middleware authoring (FMOD) | Tone.js is heavy (~150+ KB, DAW/synth-oriented); FMOD adds proprietary WASM runtime + licensing complexity | Rejected for M1–M9 core; our event-driven `AudioSystem` keeps interfaces clean if studio middleware is ever desired later. |

**Verdict:** Thin custom TypeScript `AudioSystem` directly over **Web Audio API**, driven by the ECS/Event Bus (spatial SFX pools, biome ambience crossfaders, layered exploration↔combat music stems, character footsteps per terrain surface).

---

## 1.10 Master Summary Table of Selections

| Domain | Selected | Rejected-as-primary | Reason short |
| --- | --- | --- | --- |
| Engine | Three.js + TSL | Babylon, PlayCanvas | Auto WebGL2 fallback + ecosystem + bundle size |
| Backend | WebGPU, WebGL2 fallback | WebGPU-only | ~14.3% lack full WebGPU in 2026 |
| Language | TypeScript (strict) | Plain JS | Type safety across 20 subsystems |
| Architecture | Custom ECS + Typed Event Bus | Deep OOP, Redux, 3rd-party ECS | Cache/save friendly, decoupled, zero lock-in |
| Build | Vite (esbuild/Rollup) | Webpack, `tsc` bundler | Fast dev HMR, clean Rollup code-splitting |
| Physics | Rapier (`@dimforge/rapier3d-simd`) | Cannon-es, Ammo.js, Havok | WASM+SIMD perf, char controller, heightfield, CCD |
| Animation | glTF + `AnimationMixer` + Custom FSM + Targeted IK | Global full-body procedural rigs | Expressive anime clips + deterministic state control |
| Graphics / VFX | TSL Anime Character + Stylized-PBR World + CSM | Pure photoreal PBR, flat toon | Authentic anime look + performant open-world depth |
| Audio | Native Web Audio API (custom bus/spatial pool) | Howler.js, Tone.js, FMOD | Zero deps, native HRTF/equalpower + stem mixing |
| UI | DOM/CSS + TypeScript HUD | Babylon GUI, React/R3F, 2D Canvas | Zero 3D overhead, responsive, future touch-ready |
| Assets | `.glb` + Meshopt + KTX2 (`gltf-transform` CI) | FBX, uncompressed PNG/JPG, Draco-only | Single-file fetch, 4–8× less VRAM, fast SIMD decode |
