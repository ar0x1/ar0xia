# References & Epistemic Notes

> Sources consulted during the M0 technical research pass (research date: **2026-11-28**).
> Inline `[ref N]` markers in Documents `01`–`08` map directly to the numbered entries below.

---

## Verified External Sources (2026)

1. **[ref 1] Utsubo — *Three.js vs Babylon.js vs PlayCanvas Comparison (2026)* & *Frontier Web APIs 2026***
   - URLs: `https://www.utsubo.com/blog/threejs-vs-babylonjs-vs-playcanvas-comparison` · `https://www.utsubo.com/blog/frontier-web-apis-2026`
   - Verified takeaways: Engine bundle comparisons (Three.js ~185 KB core / ~300 KB `three/webgpu` gzip vs Babylon.js ~1.8 MB full `@babylonjs/core` vs PlayCanvas ~615 KB); TSL transpiling single shader definitions to WGSL and GLSL; WebGPU reaching Baseline status in January 2026 (Chrome/Edge 113+, Safari 26+, Firefox 141+ Windows / 145+ macOS ARM64); ~85.7% full + 1.6% partial browser support (caniuse, Aug 2026); Firefox on Linux and Android not yet fully stable in 2026.

2. **[ref 2] Peter Csipkay — *Three.js vs Babylon.js (Late 2026 Comparison)***
   - URL: `https://petercsipkay.com/blog/threejs-vs-babylonjs`
   - Verified takeaways: Late-2026 release baselines (Three.js ~r187 / `0.187.0`, Babylon.js ~`9.35` following v9.0 in Mar 2026); npm adoption (~34.6M weekly downloads for Three.js vs ~376k for Babylon.js); Three.js `WebGPURenderer` automatic WebGL2 fallback vs Babylon `WebGPUEngine` explicit startup selection.

3. **[ref 3] ByteIota — *WebGPU in 2026: Adoption, Compute Gains & Native Gap***
   - URL: `https://byteiota.com/webgpu-2026`
   - Verified takeaways: 15–30× speedup on GPU compute workloads vs CPU/WebGL workarounds; ~80% of native API throughput (~20% honest browser abstraction overhead); ~15–30% of real-world device/browser sessions still requiring a working WebGL2 fallback.

4. **[ref 4] Playfox — *WebGPU in Practice (2026)* & Web3DSurvey — *WebGPU Hardware/Adapter Telemetry***
   - URLs: `https://playfox.org/news/webgpu-practice` · `https://web3dsurvey.com/webgpu`
   - Verified takeaways: ~83% working WebGPU adapter availability on surveyed clients; WebGPU performance wins concentrate heavily on compute-shader and draw-call-bound scenes rather than granting an automatic universal speedup; maintaining a first-class WebGL2 fallback remains mandatory for production web games.

5. **[ref 5] ICS Media & WPDean — *Three.js WebGPURenderer & Babylon WebGPUEngine Operational Notes***
   - URLs: `https://ics.media/en/entry/250501/` · `https://wpdean.com/what-is-babylon-js/`
   - Verified takeaways: Three.js manual caveats noting experimental surfaces in `WebGPURenderer` and scenarios where `WebGLRenderer` remains faster on certain scenes/drivers; TSL→WGSL/GLSL ES 3.00 compilation workflow; Babylon `WebGPUEngine.initAsync()` explicit initialization model.

6. **[ref 6] Abratabia — *Best Web Physics Engine in 2026***
   - URL: `https://abratabia.com/game-physics/best-web-physics-engine`
   - Verified takeaways: Rapier (Rust compiled to WASM with SIMD) evaluated as top web 3D physics engine in 2026 (2–5× faster than its 2024 release); 2,000+ rigid bodies at 60 FPS vs ~500 for pure-JS Cannon-es and ~1,000 for Ammo.js; ~500 KB–1.4 MB WASM footprint; built-in `KinematicCharacterController`, Continuous Collision Detection (CCD), ray/shape casting, and optional cross-platform deterministic simulation; Havok noted as tightly coupled to Babylon.js.

7. **[ref 7] Cinevva — *Game Physics Libraries for Browser 3D Games***
   - URL: `https://cinevva.com/tutorials/game-physics-libraries`
   - Verified takeaways: Rapier collider support (`heightfield`, `trimesh`, capsule, convex hull, primitives), sensor intersection queries, swept shape casts for melee/projectile hit detection, and engineering tradeoffs (async WASM initialization and harder WASM stack-trace debugging).

8. **[ref 8] Utsubo — *Three.js Best Practices: 100 Optimization Tips (2026)***
   - URL: `https://www.utsubo.com/blog/threejs-best-practices-100-tips`
   - Verified takeaways: Meshopt geometry/animation compression (~8 KB decoder, fast SIMD decode) vs Draco (smaller payload, heavier CPU decode); KTX2/Basis Universal GPU-compressed textures reducing VRAM usage 4–8×; `InstancedMesh` and `BatchedMesh` for draw-call collapse; `gltf-transform` pipeline usage.

9. **[ref 9] Cinevva — *Landscape & Open-World Generation in the Browser***
   - URL: `https://cinevva.com/guides/landscape-generation-browser`
   - Verified takeaways: Browser open-world rendering architecture combining CDLOD quadtree heightfield terrain, `THREE.LOD`, bounding-sphere frustum culling, `InstancedMesh` foliage, WebGPU `ComputeInstanceCulling` (10–100× vegetation culling speedup), Cascaded Shadow Maps (CSM), Hi-Z occlusion concepts, and 60 FPS browser frame-budget partitioning.

10. **[ref 10] Skills.lc & MCPMarket — *glTF Optimization & Automated LOD Pipelines***
    - URLs: `https://skills.lc` · `https://mcpmarket.com`
    - Verified takeaways: Automating `gltf-transform optimize` (`--compress meshopt --texture-compress ktx2`), `simplify` (per-asset LOD generation), `resize`, `flatten`, `dedup`, and `prune` as deterministic CI steps rather than manual artist export toggles.

11. **[ref 11] Aetumi — *Web 3D Asset Compression: Meshopt, Draco, and KTX2***
    - URL: `https://aetumi.app`
    - Verified takeaways: KTX2 block compression staying compressed directly in GPU VRAM (avoiding full RGBA8 decompression spikes and mobile thermal throttling); Meshopt pairing cleanly with HTTP Brotli/gzip transport compression.

12. **[ref 12] glTF 2.0 Binary (`.glb`) Delivery Conventions**
    - Takeaway: Binary `.glb` packaging consolidates JSON scene description, quantized vertex/animation buffers, and embedded/referenced KTX2 payloads for predictable caching, single-request chunk fetching, and immutable CDN cache headers.

13. **[ref 13] Frontend Build Tooling in 2026 — *Vite, esbuild, Rollup & TypeScript***
    - URLs: `https://techinterview.org/post/frontend-build-tools` · `https://adhdecode.com` · `https://aicoolies.com`
    - Verified takeaways: Vite as standard modern TypeScript web build tool (instant native-ESM dev server backed by esbuild transforms, Rollup/Rolldown code-splitting production builds); `tsc --noEmit` strictly separated for static type verification rather than bundling.

---

## Verified Environment Facts vs. Unverified Runtime Estimates

| Category | Status | Notes |
| --- | --- | --- |
| **Workspace repository & hardware** | **Verified directly** | Git repo `/home/user/ar0xia` on branch `arena/176109a2-ar0xia` (branched from `eca4df7`); Linux container (`2 vCPUs`, `3.8 GB RAM`), Node `v22.22.3`, npm `10.9.8`, Python `3.11.2`, no local browser/GPU inside sandbox. |
| **Engine capabilities, WebGPU coverage & compression ratios** | **Verified via 2026 sources** | Grounded in `[refs 1–13]` above; exact minor package versions on `registry.npmjs.org` will be locked during M1 setup. |
| **Frame-time ms breakdowns, draw-call caps & VRAM budgets (Doc 05)** | **Engineering Estimates (Unmeasured)** | Clearly labeled throughout Doc 05 as planning budgets. Empirical GPU measurements begin in M2–M4 via live browser telemetry. |
