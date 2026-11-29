# AR0XIA — M2 Rendering Foundation & Environment Pipeline Architecture

**Milestone:** M2 (`v0.2.0`)\
**Status:** Implemented & Verified\
**Governing ADRs:** ADR-01 (`WebGPURenderer` + `WebGL2` Fallback + TSL), ADR-03 (`ECS` + `EventBus` + `AssetManager`), ADR-05 (`glTF 2.0` `.glb` + Meshopt + KTX2), ADR-06 (`DOM/CSS` HUD)

---

## 1. Architectural Overview

Milestone M2 upgrades AR0XIA from the M1 calibration baseline into a unified **anime open-world 3D rendering foundation** while preserving 100% of M1's ECS, fixed-step simulation loop, input abstraction, and calibration test mode (`?scene=calibration`).

Every M2 shader is authored in **Three.js Shading Language (TSL)** (`three/tsl` + `three/webgpu` `NodeMaterial`s), compiling automatically to **WGSL** on WebGPU and **GLSL ES 3.0** on WebGL2 from a single TypeScript source tree.

```text
EngineApp (M1 + M2 Coordinator)
 ├── RendererService            (WebGPU/WebGL2, FOV, DPR×ResScale, TSL ACES+Saturation ToneMap)
 ├── EnvironmentAssetPipeline   (GLTFLoader + MeshoptDecoder + KTX2Loader + Progress + RefCount)
 └── Scene Mode Switch
      ├── AnimeEnvironmentScene (Default: M2 Open-World Valley Test Scene)
      │    ├── LightingAndAtmosphereSystem (Sun+Shadows, Hemi, Rim, EnvProbe, TSL Sky & FogNode)
      │    ├── MaterialLibrary             (TSL Terrain, Stonework, Crystal, Rock, Mountain, PBR)
      │    ├── StylizedWaterMaterial       (TSL River Waves, Analytical Normals, Foam & Depth Ramp)
      │    ├── VegetationSystem            (InstancedMesh Grass & Anime Trees, Wind & LOD Taper)
      │    └── TerrainHeightfield          (240m Valley + River Carve + Sanctuary Terraces)
      └── VerificationEnvironment          (?scene=calibration: Preserved M1 Calibration Scene)
```

---

## 2. Rendering Engine & Color Grading (`src/rendering/RendererService.ts`)

1. **Resolution & DPR Management:**
   - Effective pixel ratio is computed as $\text{effectivePixelRatio} = \min(\text{window.devicePixelRatio}, \text{preset.maxPixelRatio}) \times \text{resolutionScale}$, clamped to a safe floor of `0.5`.
   - `ResizeObserver` updates `PerspectiveCamera.aspect`, projection matrix, and render target dimensions atomically.
2. **Configurable Perspective Camera:**
   - Vertical FOV defaults to a cinematic `55°` (`?fov=` or runtime `[` / `]` keys clamped to `[38°, 85°]`), near plane `0.15 m`, and preset-scaled far plane (`450 m` on Low up to `1,250 m` on Ultra).
3. **Zero-Extra-Pass TSL Color Grading:**
   - Rather than adding a full-screen post-processing pass in M2, `RendererService` registers a custom TSL tone-mapping node via `renderer.library.addToneMapping(..., THREE.CustomToneMapping)`.
   - Applies exposure gain $\to$ `acesFilmicToneMapping` $\to$ TSL `saturation(mapped, uSaturation)`, achieving vibrant anime color balance at **zero extra render-target memory or bandwidth cost**.

---

## 3. Lighting & Atmospheric Pipeline (`src/rendering/LightingAndAtmosphereSystem.ts`)

1. **Multi-Light Rig:**
   - **Directional Sunlight (`PCFSoftShadowMap`):** Orthographic shadow frustum (`±92 m`) covering the playable valley; shadow-map resolution scales across `Low` (`OFF`), `Medium` (`1024²`), `High` (`2048²`), and `Ultra` (`4096²`) with tuned `bias = -0.00035` and `normalBias = 0.035`.
   - **Hemisphere Fill + Ambient Base:** Prevents harsh black shadows and tints occluded creases with sky-blue / bounce-moss tones.
   - **Opposite-Azimuth Anime Sky-Rim Light:** Non-shadow directional rim light positioned opposite the sun azimuth to subtly separate rock, ruin, and foliage silhouettes.
   - **Procedural Equirectangular Sky Probe (`scene.environment`):** `32×16` RGBA reflection probe regenerated whenever the lighting mood changes so water, crystals, and PBR surfaces reflect accurate sky colors without external HDR downloads.
2. **TSL Sky Dome & Directional Atmospheric Haze (`scene.fogNode`):**
   - **Sky Shader:** Analytic zenith $\to$ mid-sky $\to$ horizon gradient, crisp solar disc, Mie forward-scatter halo, and subtle drifting procedural high-altitude cirrus wisps.
   - **Atmospheric `fogNode`:** Combines `densityFogFactor` distance haze, low-elevation valley river mist (`smoothstep(14.0, -1.5, positionWorld.y)`), and forward sun-aligned warm aerial perspective.
3. **Live Time-of-Day Moods (`[T]` or `?mood=`):**
   - `morning` (*Crisp Highland Morning*), `midday` (*Radiant Azure Midday*), `golden-hour` (*Amber Sunset*), and `twilight` (*Starlit Aether Dusk*) update TSL uniforms and light transforms in place with **zero shader recompilation**.

---

## 4. Material, Water & Vegetation Pipelines

### 4.1 Material & Shader Library (`src/rendering/MaterialLibrary.ts`)
- **Stylized Valley Terrain (`createStylizedTerrainMaterial`):** Blends warm shoreline sand, lush highland clover-emerald grass, steep cliff slate (`normalWorld.y` slope mask), and drifting overhead cloud shadows.
- **Ancient Anime Stonework (`createStylizedAnimeStoneMaterial`):** Procedural `256×256` tileable carved-stone `DataTexture` (`RepeatWrapping` + preset anisotropy), upward moss accumulation, and subtle sky-cyan Fresnel silhouette rim.
- **Resonance Crystal (`createResonanceCrystalMaterial`):** Translucent low-roughness PBR crystal with pulsing TSL `time`-driven cyan-to-indigo emissive radiance.
- **Stylized Cliff Rock & Distant Mountain Vista:** Faceted anime rock with moss caps and `850 m` horizon peaks with elevation snow/mist crests.
- **Standard PBR Preset (`createStandardPbrMaterial`):** Reusable general-purpose metallic/roughness helper.

### 4.2 Stylized Water Foundation (`src/rendering/WaterMaterial.ts`)
- Reusable TSL `MeshStandardNodeMaterial` controller (`createStylizedWaterMaterial`):
  - Dual-wave `positionNode` surface ripple displacement + analytical `normalNode` derivatives for crisp sun glints.
  - UV-driven shallow-turquoise (`#35d6c4`) to deep-sapphire (`#0f568f`) channel ramp.
  - Animated shoreline foam bands and mid-stream current streaks, with `low | medium | high` preset wave detail scaling.

### 4.3 Instanced Vegetation Foundation (`src/rendering/VegetationSystem.ts`)
- **Shared Geometry + GPU Instancing:**
  - **Meadow Grass:** 3-blade intersecting tapered tuft (`9` triangles/tuft) rendered up to **`16,500` instances in 1 `InstancedMesh` draw call**, with upward terrain-blended normals, cohesive traveling TSL wind waves, and smooth distance-based blade scale-down (`smoothstep` to `grassDrawDistanceM`). `castShadow` is disabled (`receiveShadow = true`) so `16,500` grass tufts never burden the shadow map.
  - **Stylized Anime Trees:** Branched trunk + 4-lobe icosahedral crown with **outward-sphericalized vertex normals** for painterly Ghibli/anime canopy shading, rendered up to **`110` trees in 2 `InstancedMesh` draw calls** (trunks + crowns).
  - **Preset Scaling:** Active `InstancedMesh.count` scales in $O(1)$ across `Low` (`2,200` grass / `34` trees) $\to$ `Ultra` (`16,500` grass / `110` trees) without reallocating GPU buffers.

---

## 5. Environment Asset Pipeline (`src/assets/EnvironmentAssetPipeline.ts`)

1. **Format & Compression Support:**
   - Wraps Three.js `GLTFLoader` configured with **`MeshoptDecoder`** (`EXT_meshopt_compression`) and **`KTX2Loader`** (`KHR_texture_basisu`, pointing to `/assets/transcoders/basis/basis_transcoder.{js,wasm}` with `detectSupport(renderer)`).
2. **Streaming Progress, Caching & Cloning:**
   - Streams HTTP `ReadableStream` chunks to emit `assets:progress` events (`loadedBytes`, `totalBytes`, `fraction`) consumed by `UIShell`'s boot progress bar.
   - Deduplicates concurrent requests and caches parsed `GLTF` assets inside M1's ref-counted `AssetManager`.
   - `instantiateGltfScene()` clones node hierarchies while sharing underlying GPU `BufferGeometry` buffers across multiple world placements (e.g., hilltop *Ancient Waystone Sanctuary* + *Riverside Waystone Shrine*).
   - Releasing the last `AssetHandle` traverses and disposes every owned `BufferGeometry`, `Material`, and `Texture`.
3. **Asset Provenance & Licensing:**
   - `public/assets/models/ancient-waystone-arch.glb` (`15,584` bytes): **100% original procedural glTF 2.0 binary** generated deterministically by `scripts/generate-m2-assets.mjs` (Project-owned original IP; zero external or copyrighted game assets).
   - `public/assets/transcoders/basis/basis_transcoder.{js,wasm}`: Bundled from `three@0.187.0` (`MIT` / Apache-2.0 Khronos Basis Universal transcoder).
   - Valley terrain, distant mountain ring, river ribbon, instanced boulders, trees, grass tufts, and colonnade pillars are **original procedural M2 foundation geometry** (explicitly documented as temporary environment foundation meshes ahead of M4's regional world kits).

---

## 6. Empirical Scene & Draw-Call Measurements

Measured directly across `AnimeEnvironmentScene` (`tests/rendering/AnimeEnvironmentScene.integration.test.ts` + scene traversal benchmark):

| Preset | Resolution × DPR Cap | Shadow Map | Grass Tufts | Anime Trees | Color Pass Draws | Shadow Pass Draws | Est. Total Draws | Effective Triangles | Accounted Asset RAM/VRAM |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Low** | `0.85×` · `1.0` DPR | OFF | `2,200` | `34` | `18` | `0` | **`18`** | `76,896` | `580 KB` (`25` handles) |
| **Medium** | `1.00×` · `1.5` DPR | `1024²` | `5,500` | `56` | `18` | `13` | **`31`** | `141,740` | `816 KB` (`25` handles) |
| **High** | `1.00×` · `2.0` DPR | `2048²` | `10,500` | `82` | `18` | `13` | **`31`** | `229,740` | `1,125 KB` (`25` handles) |
| **Ultra** | `1.00×` · `2.0` DPR | `4096²` | `16,500` | `110` | `18` | `13` | **`31`** | `338,300` | `1,611 KB` (`25` handles) |

- **Production Bundle (`npm run build`):**
  - Application Code (`dist/assets/index-*.js`): **`96.90 kB`** (`29.51 kB` gzip)
  - Stylesheet (`dist/assets/index-*.css`): **`5.11 kB`** (`1.77 kB` gzip)
  - Three.js WebGPU/TSL/Loaders Chunk (`dist/assets/vendor-three-*.js`): **`994.77 kB`** (`279.73 kB` gzip)

---

## 7. Known Limitations & Deferred Scope (M3+ Boundary)

1. **Single-Frustum Directional Shadow Map in M2:** Covers the `±92 m` valley cleanly at `2048²`/`4096²`; full multi-split Cascaded Shadow Maps (`CSMShadowNode`) will pair with M4's multi-chunk world streaming.
2. **Whole-Batch `InstancedMesh` Frustum Culling:** Vegetation currently uses single valley-wide `InstancedMesh` batches (`3` draw calls total) with GPU shader distance tapering; M4 will partition instanced foliage per `64 m × 64 m` world chunk so off-camera chunks cull on the CPU before submission.
3. **No Character Controller or Collision Physics Yet:** Strictly per M2 scope rules, Rapier3D physics, third-person character movement, and terrain/ruin collision meshes begin in **Milestone M3**.
4. **Sandbox Headless GPU Note:** Because the Linux container environment does not include a local Chromium/GPU binary, runtime rendering executes in the user's live browser preview (`0.0.0.0:5173`), while Node/Vitest verifies all 12 automated suites (`30/30` tests), binary `.glb` parsing, TSL node construction, preset scaling, and zero-leak disposal.


## M9 integration note (current runtime)

M8 source-preserving grass compaction and profiling are documented in the M8 report. M9 adds original shared/instanced regional kits and world-derivative terrain normals/skirts; hardware GPU/FPS certification remains outstanding.

See [connected region/content architecture](M9-connected-regions.md), [complete world catalogue](../M9-world-content-catalogue.md), [M8 report](../M8-completion-report.md) and [M9 evidence/limits](../M9-performance-and-QA.md). Historical milestone counts above describe their original delivery, not an instruction to remove later content.
