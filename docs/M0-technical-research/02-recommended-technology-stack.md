# Document 02 — Recommended Technology Stack

> Final selection for AR0XIA, with rationale, alternatives considered, and known limitations.
> All choices obey the confirmed decisions: guided architecture, PC-first/mobile-ready, hybrid streaming world, hybrid handcrafted+procedural, stylized anime visuals, modular milestone development.

---

## 2.1 Selected Stack

| Layer | Technology | Version policy | License |
| --- | --- | --- | --- |
| Language | **TypeScript** (strict) | latest 5.x | MIT/Apache |
| Build/dev | **Vite** (esbuild dev, Rollup prod) | latest 5/6/7 | MIT |
| 3D engine | **Three.js** via `WebGPURenderer` + automatic `WebGLRenderer` fallback | r17x–r18x | MIT |
| Shader authoring | **TSL** (Three.js Shading Language) | bundled w/ three | MIT |
| Physics | **Rapier** `@dimforge/rapier3d-simd` (WASM+SIMD) | latest 0.1x | Apache 2.0 |
| Animation | glTF skeletal + Three.js `AnimationMixer` | native | MIT |
| IK (targeted) | `CCDIKSolver` (three examples) / `three-ik` | as needed | MIT |
| Assets | **glTF/GLB** + **Meshopt** + **KTX2/Basis** | pipeline tooling | MIT |
| Asset tooling | `gltf-transform` CLI, `gltfpack` | latest | MIT |
| UI | **DOM/CSS + TypeScript** HUD over canvas | native | — |
| Audio | **Web Audio API** (spatial via PannerNode) + lightweight loader | native | — |
| Architecture | In-house **ECS** + **event bus** (no game-logic framework) | custom | — |
| Testing | **Vitest** (unit) + **Playwright** (headless smoke) + manual GPU runs | latest | MIT |
| Source / CI | Git (this repo) + GitHub Actions | — | — |

---

## 2.2 Reasons for Selection

### TypeScript + Vite
- Long-term maintainability is a hard requirement (master prompt §10). TS strict mode catches a class of bugs that would otherwise surface only at runtime in a 20-subsystem codebase.
- Vite gives near-instant dev startup (native ESM) and Rollup production builds with code-splitting/tree-shaking. The 2026 consensus: **never `tsc`-bundle for production** — transform with esbuild/swc, type-check separately in CI [ref 13].
- Vite's manual chunks let us split engine / world / gameplay so a streaming region can pull only what it needs.

### Three.js + TSL + automatic WebGL2 fallback
- **Automatic fallback is the single most important property** for "PC-first, mobile-ready." ~85.7% of sessions have WebGPU in 2026; the rest (older/Linux-Firefox/Android-Firefox) need WebGL2 [refs 1–5]. `WebGPURenderer` does this with zero config; Babylon's `WebGPUEngine` requires a manual startup branch and a separate WebGL path [refs 1, 5].
- Largest ecosystem and talent pool (~34.6M weekly npm downloads late 2026) — matters for hiring and for third-party helpers (Rapier bindings, post-processing, BVH). [ref 2]
- Smaller, tree-shakeable core than Babylon/PlayCanvas → smaller initial bundle, faster first paint. [refs 1, 2]
- TSL lets us author shaders once and run on both backends, so the fallback is not a second maintenance cost. [ref 1]
- Battle-tested open-world primitives exist: `InstancedMesh`, `BatchedMesh`, `THREE.LOD`, automatic frustum culling, `ComputeInstanceCulling` (10–100× gains on large instance counts), `EffectComposer` post-processing. [refs 8, 9]

### Rapier
- Fastest web physics in 2026 (WASM+SIMD, 2–5× its 2024 self), with everything AR0XIA needs: character controller, heightfield/trimesh terrain colliders, CCD, ray/shape casting for combat hit detection, triggers via intersection queries, and an optional deterministic mode for future netcode. [refs 6, 7]

### glTF + Meshopt + KTX2
- `.glb` = one request, simpler caching. Meshopt decode is fast and also compresses animations/morphs; KTX2 keeps textures GPU-compressed in VRAM (4–8× less memory, vital for mobile). `gltf-transform` makes this a deterministic CI step. [refs 8–12]

### DOM/CSS UI
- Zero 3D overhead, fully responsive, simplest path to future mobile touch controls, no framework lock-in. Satisfies "avoid unnecessary framework complexity." [master prompt §4/H]

---

## 2.3 Alternatives Considered (and why not)

| Alternative | Why rejected |
| --- | --- |
| **Babylon.js** | Larger bundle (~1.8 MB gzip full), TypeScript-first but opinionated, and WebGPU requires an explicit engine choice + manual WebGL fallback rather than automatic. Its built-in GUI/Inspector/physics are nice but would couple us to one vendor's framework and inflate the baseline. [refs 1, 2, 5] |
| **PlayCanvas** | Strong mobile focus but smaller ecosystem and editor-centric model; less fit for a custom PC-first AR0XIA engine we wholly own. [ref 1] |
| **Raw WebGL2/WebGPU** | Maximum control, maximum cost; reinvents renderer, math, asset loading. Not justified for a long-term studio project where Three.js already provides the primitives. |
| **Cannon-es** | Pure-JS simplicity but ~500-body ceiling and no SIMD; insufficient for AR0XIA's world scale. [ref 6] |
| **Ammo.js** | Bullet port, broad features, but heavier and less actively maintained than Rapier for web. [ref 6] |
| **Havok** | Excellent but tied to Babylon; not applicable since we chose Three.js. [ref 6] |
| **React + R3F + Drei** | Powerful but adds a reconciler and mixes UI/render concerns; overkill for a DOM HUD and risks coupling gameplay to React lifecycle. Deferred. |
| **Webpack / tsc-bundle** | Slower dev, and `tsc` should type-check only, not bundle. [ref 13] |

---

## 2.4 Known Limitations (must be designed around)

1. **WebGPU not universal.** ~14% of 2026 sessions lack it (Linux/Android Firefox, very old GPUs). The WebGL2 fallback must be a *real, tested* path, not a stub. [refs 1–5]
2. **`WebGPURenderer` still partly "experimental" in places**; some scenes run faster on `WebGLRenderer`. Mitigation: abstract the renderer behind our Core Engine so we can switch per-device, and profile both backends. [refs 2, 5]
3. **No free WebGPU speedup.** Gains are real only for compute/draw-call-heavy work (particles, vegetation culling, terrain). Must profile. [ref 4]
4. **Rapier async WASM init** adds a boot step; WASM debugging is harder than JS. Mitigation: init at boot behind a loading screen; keep a JS-side gameplay sim decoupled enough to test without physics. [refs 6, 7]
5. **Browser memory caps.** Tab VRAM/DOM memory is bounded (especially mobile). Mitigation: strict streaming budgets, disposal discipline, KTX2 + Meshopt. (See Doc 04/05.)
6. **No local GPU in the dev sandbox.** M0 could not run visual benchmarks; all performance numbers in Doc 05 are *estimates*. Real measurement happens in M2/M3 on actual hardware.
7. **Single-threaded main thread.** Heavy JS (streaming decode, AI, animation) can stall the frame. Mitigation: Web Workers for decode/terrain, offload compute to GPU where WebGPU is present.

---

## 2.5 Decision Record (ADR-style)

| ID | Decision | Status |
| --- | --- | --- |
| ADR-01 | Three.js + automatic WebGL2 fallback | Adopted |
| ADR-02 | TSL for all custom shaders | Adopted |
| ADR-03 | TypeScript strict + Vite | Adopted |
| ADR-04 | Rapier (SIMD) physics | Adopted |
| ADR-05 | glTF/GLB + Meshopt + KTX2, `gltf-transform` in CI | Adopted |
| ADR-06 | DOM/CSS HUD, no UI framework | Adopted |
| ADR-07 | In-house ECS + event bus (no game-logic framework) | Adopted |
| ADR-08 | Babylon/PlayCanvas/R3F explicitly not selected | Adopted |

> These ADRs are frozen for M1–M2. Per master prompt §10 rule 15, they must not be silently changed; any revision requires a new ADR and explicit approval.
