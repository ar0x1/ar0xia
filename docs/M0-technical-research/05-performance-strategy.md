# Document 05 — Performance Strategy

> Measurable performance engineering plan for AR0XIA across Minimum PC, Recommended PC, High-End PC, and Future Android/Mobile targets.

> **Epistemic Transparency Notice (Master Prompt §5 & §12):**
> **Zero runtime benchmarks were executed during M0.** M0 is strictly a research and architecture phase, and the current Arena.ai container (`2 vCPUs`, `3.8 GB RAM`, headless Linux without physical GPU) cannot produce valid client GPU measurements. Every frame-time, draw-call, triangle, and VRAM number in this document is an **engineering planning budget / estimate** grounded in 2026 browser WebGPU/WebGL2 architecture references [refs 1–11], to be empirically measured and calibrated on real hardware starting in M2–M4.

---

## 5.1 Hardware Tier Targets & Scalability Matrix

AR0XIA exposes four scalable quality presets (**Mobile/Low**, **Medium**, **High**, **Ultra**) mapped to well-defined hardware envelopes:

| Attribute | Minimum Supported PC | Recommended PC (Primary Target) | High-End PC | Future Android / Mobile Target |
| --- | --- | --- | --- | --- |
| **Representative CPU** | 4C/4T–4C/8T (Core i5-8400 / Ryzen 3 3100 / mobile U-series) | 6C/12T (Core i5-11400 / Ryzen 5 5600 / Apple M2) | 8C/16T+ (Core i7-13700K / Ryzen 7 7800X3D / Apple M3 Pro+) | Octa-core ARM (Snapdragon 7+ Gen 2 / 8 Gen 2+ / Dimensity 8300+) |
| **Representative GPU** | Intel Iris Xe / Radeon 660M–740M / GTX 1050 Ti (2–4 GB shared/VRAM) | RTX 2060 / RTX 3050 / RX 6600 / Apple M2 (6–8 GB VRAM) | RTX 4070+ / RX 7800 XT+ / Apple M3 Max (12–24 GB VRAM) | Adreno 725–750 / Immortalis-G715 |
| **System / Unified RAM** | 8 GB | 16 GB | 16–32 GB | 6–8 GB unified (strict ~1.2 GB browser tab ceiling!) |
| **Expected Render Backend** | WebGPU or **WebGL2 fallback** | **WebGPU** (WebGL2 fallback supported) | **WebGPU** | WebGPU (Chrome Android) or **WebGL2 fallback** |
| **Output Resolution** | 1080p CSS (`0.75×–0.85×` DRS internal) | 1080p–1440p (`1.0×` native, DPR capped ≤ 1.5) | 1440p–4K (`1.0×`, DPR capped ≤ 2.0) | 720p–900p effective (`DPR` capped ≤ 1.5, DRS `0.70×–1.0×`) |
| **Target Frame Rate** | **30–60 FPS** (30 FPS hard floor; ≤ 33.3 ms) | **Locked 60 FPS** (≤ 16.67 ms; p99 < 20 ms) | **60–120 FPS** (≤ 8.33–16.67 ms) | **30 FPS sustained** (thermal-safe; 45/60 FPS optional) |
| **Default Preset** | Low / Medium | High | Ultra | Mobile-Low / Mobile-Medium |

---

## 5.2 Rendering, Geometry & Memory Budgets *(Planning Estimates)*

| Budget Metric (Per Frame / Active) | Mobile Envelope *(Est.)* | Minimum PC *(Est.)* | Recommended PC *(Est.)* | High-End PC *(Est.)* |
| --- | --- | --- | --- | --- |
| **Total Draw Calls / Bundles** | ≤ 200–250 | ≤ 350–450 | ≤ 700–850 | ≤ 1,200–1,500 |
| **Post-Cull Visible Triangles** | ≤ 300k–350k | ≤ 600k–750k | ≤ 1.3M–1.6M | ≤ 3.0M–3.8M |
| **Active Grass/Foliage Instances** | 8k–15k (`48 m` radius) | 25k–40k (`75 m` radius) | 80k–150k (`128 m` radius) | 250k+ (`192 m` radius, WebGPU compute cull) |
| **Cascaded Shadow Maps (CSM)** | 1 cascade (`1024²`), blob shadow beyond `20 m` | 2 cascades (`1024²` × 2, `60 m` range) | 3 cascades (`2048²`, `160 m` range) | 4 cascades (`2048²`–`4096²`, `280 m` range) |
| **Dynamic Shadow-Casting Lights** | 1 (Sun/Moon only) | 1 (Sun/Moon only) | 1 Sun + up to 2 local hero lights | 1 Sun + up to 4 local lights |
| **Active Skinned Characters (Full Rate)** | Player + ≤ 4 nearby (`≤ 45` bones/rig) | Player + ≤ 8 nearby | Player + ≤ 16 nearby (`≤ 65` bones/rig) | Player + ≤ 24 nearby |
| **Active Rapier Dynamic/Kinematic Bodies** | ≤ 60 | ≤ 120 | ≤ 300 | ≤ 600 (well under Rapier's 2,000+ ceiling [ref 6]) |
| **Accounted GPU VRAM Ceiling** | **≤ 350 MB** | **≤ 600 MB** | **≤ 1,150 MB** | **≤ 2,200 MB** |
| **JS Heap + WASM Linear Memory** | **≤ 240 MB** | **≤ 420 MB** | **≤ 650 MB** | **≤ 900 MB** |
| **Post-Processing Stack** | Bloom (half-res) + Tonemap | Bloom + Tonemap + FXAA | Selective HDR Bloom + Tonemap + SMAA/FXAA + GTAO (half-res) | Full HDR Bloom + GTAO + SSR water + SMAA |

---

## 5.3 Frame-Time Allocation Budget (Recommended PC @ 60 FPS = 16.67 ms — *Estimate*)

Consistent 16.67 ms pacing is more important to action-RPG feel than peak uncapped average FPS. Both CPU main thread and GPU command execution run pipelined, each budgeted safely under ~13.0 ms to leave ≥ 3.5 ms OS/browser compositor margin [ref 9]:

### CPU Main-Thread Budget (~11.7 ms target, ~5.0 ms safety headroom)
| Phase | Budget *(Est.)* | Key Controls |
| --- | --- | --- |
| Input, ECS Scheduling & Event Flush | `0.5 ms` | Dense typed arrays / cached component queries |
| Streaming Queue & Time-Sliced GPU Mount | `≤ 1.5 ms` | Hard `performance.now()` time-slice break; heavy decode in Workers |
| Character, Combat & Gameplay Logic | `1.0 ms` | Fixed 60 Hz step; swept shape-casts only during active attack frames |
| Enemy AI & NPC Simulation | `1.0 ms` | Time-sliced path solves (≤ 2/frame); dormant outside Ring 1 |
| Rapier WASM SIMD Physics Step | `1.8 ms` | Heightfield static chunks, sleeping bodies, bitmask broadphase filter |
| Animation FSM, Mixer & Targeted IK | `1.4 ms` | GPU skinning; throttle distant NPC mixers to 30 Hz / 15 Hz |
| Culling, CDLOD Update & Render Submit | `2.5 ms` | `InstancedMesh` / `BatchedMesh` minimization of Three.js scene graph |
| VFX, Audio Sync & Throttled DOM UI | `1.0 ms` | Pooled particle buffers; CSS `transform` HUD updates only on dirty values |
| Browser / V8 Minor GC Jitter Margin | `1.0 ms` | Zero hot-loop heap allocation discipline |
| **Total Main-Thread CPU** | **~11.7 ms** | Leaves **~5.0 ms** headroom inside `16.67 ms` |

### GPU Execution Budget (~13.0 ms target, ~3.7 ms safety headroom)
| Pass | Budget *(Est.)* | Key Controls |
| --- | --- | --- |
| Compute Instance Culling / Particle Update | `0.6 ms` | WebGPU compute pass (or `0 ms` GPU / spatial patch cull on WebGL2) |
| Shadow Map Cascades (3 cascades) | `2.6 ms` | Simplified depth-only vertex shader; small foliage excluded from shadows |
| Opaque Pass (Characters, Landmarks, Terrain) | `4.5 ms` | Front-to-back sort (character → landmarks → terrain → skybox last!) |
| GPU-Instanced Foliage & Canopy Pass | `2.4 ms` | Alpha-to-coverage / tight `alphaTest` cards (minimizes transparent overdraw) |
| Water, Particles & Weapon Ribbons | `1.5 ms` | Depth-tested soft particles; screen-area emission cap |
| Post-Processing (Bloom, Tonemap, AA) | `1.4 ms` | Half/quarter-res mipmap bloom pyramid; combined tonemap+grade+FXAA pass |
| **Total GPU Frame** | **~13.0 ms** | Leaves **~3.7 ms** headroom + DRS auto-catch if exceeded |

---

## 5.4 Core Optimization Pillars

### 1. Draw-Call & State-Change Collapse
In browsers (especially on the WebGL2 fallback path), CPU driver validation per draw call bottlenecks long before raw GPU triangle throughput [refs 1, 4, 8]:
- **Vegetation & Scatter:** 100% `InstancedMesh` (one draw call per species/LOD per spatial patch, not one `Mesh` per tree/rock).
- **Modular Landmarks (Ruins, Cities, Futuristic Spires):** Shared trim-sheet KTX2 textures + Three.js `BatchedMesh` so dozens of distinct stone arches, pillars, and wall variants issue in a single multi-draw batch.
- **Shader Consolidation:** Core environment assets share parameterized TSL uber-materials (driven by vertex attributes / uniform buffers / texture atlases) to minimize WebGPU RenderPipeline / WebGL program switches.

### 2. Mandatory Asset Compression Pipeline [refs 8–12]
No raw `.fbx`, uncompressed `.gltf` + `.png`/`.jpg` textures, or unsimplified sculpted meshes may enter `public/assets/`:
- **Textures → KTX2 / Basis Universal:**
  - *Hero normals, character ramps/masks, metallic-roughness:* **UASTC** + Zstandard supercompression (crisp quality, transcodes directly to BC7 on PC / ASTC on Android).
  - *Base-color environment diffuse, distant terrain splats:* **ETC1S** (tiny network transfer, BC1/ETC2 in VRAM).
  - **Impact:** A `2048 × 2048` RGBA8 PNG consumes **21.3 MB** in VRAM (with mipmaps) and causes a main-thread decode spike; the same KTX2 BC7/ASTC texture consumes **~2.7–5.3 MB** in VRAM (**4–8× reduction**) and uploads compressed blocks straight to the GPU [refs 8, 11].
- **Geometry & Clips → Meshopt (`.glb`):**
  - Quantizes vertex positions (`14–16 bit`), normals (`8-bit octahedral`), and UVs (`12–14 bit`) + Meshopt filter compression (~8 KB WASM/SIMD decoder, near-instant decode, compresses skeletal keyframe tracks too) [refs 8, 11].
- **Automated LOD Chain:** Build script invokes `gltf-transform` / `gltfpack` to emit `LOD0 / LOD1 / LOD2` thresholds automatically and rejects assets exceeding per-category triangle/texture caps in CI [ref 10].

### 3. Zero-GC Hot-Loop Discipline (Frame-Time Consistency)
A smooth 14 ms average is ruined if V8 stops the main thread for 28 ms every 4 seconds to collect temporary objects.
- **Rule:** Inside `PreUpdate`, `FixedUpdate`, `PostUpdate`, and `Render`, **`new Vector3()`, `new Matrix4()`, `.map()`, `.filter()`, object spread `{...state}`, and string template literals are forbidden.**
- Module-scoped scratch pools (`const _v1 = new Vector3()`, `ObjectPool<HitEvent>`) and typed-array component buffers (`Float32Array`, `Uint32Array`) handle all per-tick math.
- Entity spawn/despawn for frequent objects (particles, projectiles, damage numbers, audio emitters, terrain patches) reuses pre-warmed ring pools.

### 4. Dynamic Resolution Scaling (DRS) & HiDPI Clamp
- Modern laptops (MacBook Retina `2×`, 4K Windows `1.5×–2.25×`) and Android phones (`2.75×–3.5×` DPR) will silently ask a naive `<canvas>` to shade **8M–14M pixels per frame**, destroying fill-rate.
- AR0XIA hard-clamps `effectiveDPR = Math.min(window.devicePixelRatio, presetMaxDPR)` (`1.25–1.5` on Min/Mobile, `1.5–2.0` on Rec/High PC) while keeping the **DOM/CSS HUD crisp at native 100% OS resolution**!
- A hysteresis DRS controller monitors a rolling 30-frame window: if frame time exceeds `17.5 ms` (for 60 FPS target), internal 3D render scale steps down smoothly in `0.05×` increments (floor `0.65×`); when frame time stays below `13.5 ms` for 3 seconds, it steps back up toward `1.0×`.

### 5. Shader Pre-Compilation & Pipeline Warmup
- New regional material variants are compiled asynchronously via `await renderer.compileAsync(warmupScene, camera)` during boot and during background chunk mounting before meshes become visible — preventing the infamous "first sword slash / first ruin reveal 200 ms freeze."

---

## 5.5 Future Android & Mobile Compatibility Strategy (Built-In Now, Zero PC Compromise)

AR0XIA is **PC-first** during M1–M8, meaning we never dumb down PC shader richness, foliage density, or keyboard/mouse responsiveness. However, retrofitting mobile onto a PC browser game *after* M8 fails unless five structural decisions are respected from M1 onward:

1. **Device-Agnostic Semantic Input (`M1`):**
   - Gameplay code never queries `KeyboardEvent.code === 'KeyW'` or `MouseEvent.movementX`. It reads normalized semantic actions (`moveAxes: Vec2`, `lookDelta: Vec2`, `sprintHeld: boolean`, `attackPressed: boolean`).
   - Adding Android touch later requires only plugging a `TouchVirtualControlsAdapter` (left-thumb floating virtual stick + right-thumb camera drag zone + contextual anime skill wheel buttons) into `InputManager` — **zero changes to Character, Camera, or Combat systems**.
2. **Unified Memory Tab Survival (`M1–M4`):**
   - Mobile browsers share RAM and VRAM and forcefully terminate tabs exceeding ~1.0–1.5 GB RSS without throwing catchable JS exceptions.
   - Because KTX2 compression, `.glb` LOD variants (`mip >= 1` / low-res texture manifest option), and `AssetManager` ref-counted LRU budgets are built from day one, Mobile mode simply loads the `Mobile` budget table (`≤ 350 MB` GPU, shorter Ring 1/2 radii).
3. **Tile-Based Mobile GPU Awareness (`M2–M5`):**
   - Mobile GPUs (Adreno, Mali/Immortalis, Apple GPU) are Tile-Based Deferred Renderers (TBDR): alpha-blended overdraw and extra full-screen render-target resolves hurt battery and trigger thermal throttling within 3–5 minutes.
   - TSL materials use `alphaTest` / opaque cutout where possible, post-processing collapses tonemap + color-grade + AA cleanly, and Mobile presets default to a **rock-solid 30 FPS thermal cap** (with optional 60 FPS toggle).
4. **Responsive Safe-Area DOM HUD (`M1–M7`):**
   - HUD anchors respect CSS `env(safe-area-inset-*)` (camera cutouts/gesture bars), reserve bottom-left / bottom-right thumb zones so status bars won't collide with future touch controls, and size interactive buttons ≥ `44 × 44 css-px`.
5. **Dual-Backend Parity (`M1–M8`):**
   - Because Firefox Android still lacks stable WebGPU in 2026 and mid-range Android drivers vary [refs 1, 4], keeping the TSL → WebGL2 fallback healthy on PC simultaneously guarantees broad Android browser compatibility.
