# AR0XIA — M0 Technical Research & Architecture

**Project:** AR0XIA — Anime Open-World Action RPG
**Phase:** M0 — Technical Research and Architecture (RESEARCH ONLY — no implementation yet)
**Branch:** `arena/176109a2-ar0xia`
**Date of research pass:** 2026-11-28
**Status:** Approved & baseline active — M1 (Project Foundation & Core Runtime) implemented; awaiting approval for M2.

---

## What this folder contains

| Document | Title | Purpose |
| --- | --- | --- |
| [01](01-technology-comparison.md) | Technology Comparison | Engine, rendering, physics, animation, UI, asset-pipeline comparisons with verified facts and citations |
| [02](02-recommended-technology-stack.md) | Recommended Technology Stack | Final selection, rationale, alternatives considered, known limitations |
| [03](03-system-architecture.md) | System Architecture | The 20-subsystem design, responsibilities, dependencies, data flow |
| [04](04-world-architecture.md) | World Architecture | Massive-world strategy, streaming, terrain/biome, procedural generation, memory |
| [05](05-performance-strategy.md) | Performance Strategy | Hardware targets, rendering budgets, optimization, mobile compatibility |
| [06](06-development-roadmap.md) | Development Roadmap | M0–M9 milestones, deliverables, acceptance criteria, risks |
| [07](07-technical-risks.md) | Technical Risks | Major risks, browser/engine limits, mitigations |
| [08](08-first-implementation-specification.md) | First Implementation Specification | Exact M1 scope, project architecture, setup, tasks, verification |
| [references.md](references.md) | References | Verified sources used in this research (with URLs) |

---

## How to read this report

- **Verified facts** are grounded in the sources listed in `references.md` (official docs, MDN/caniuse, 2026 industry surveys). Where a claim depends on a source, it is cited inline.
- **Estimates** (performance budgets, draw-call ceilings, VRAM figures) are clearly marked as estimates. They are engineering planning numbers, **not** measured benchmark results. No benchmarks were run in M0; the sandbox has no browser/GPU.
- **Decisions** follow the confirmed constraints from the master prompt: guided architecture, PC-first/mobile-ready, hybrid streaming world, hybrid handcrafted+procedural generation, high-quality stylized anime visuals, modular milestone-based development.

## Verdict summary (detail in each document)

- **Engine:** Three.js (`WebGPURenderer` with automatic WebGL2 fallback) + TSL.
- **Language/build:** TypeScript + Vite (esbuild dev / Rollup prod).
- **Physics:** Rapier (`@dimforge/rapier3d-simd`, WASM+SIMD).
- **Assets:** glTF/GLB, Meshopt geometry + KTX2/Basis textures, `gltf-transform` pipeline.
- **Architecture:** Lightweight in-house ECS + event bus; no unnecessary framework dependency for game logic/UI.
- **UI:** DOM/CSS (TypeScript) layered over the canvas; no heavy UI framework.

> **STOP condition:** M0 deliverables are complete. Do not begin M1 until explicitly approved.
