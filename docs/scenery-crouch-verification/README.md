# Imported scenery + hold-C crouch

> Historical import evidence. Current tree materials/LOD and equipped weapon are documented in [the rendering correction](../rendering-optimization-verification/README.md).

## Delivered

- Replaced the gameplay basin's old decorative tree, regional flower/shrub/log and scattered-boulder layers with **23 selected meshes from the supplied `tree.fbx`**. The same shared kit replaces procedural decoration in streamed regions. Cheap, root-anchored basin meadow grass remains as ground cover; authored buildings, bridges, cliffs, landmarks, quest/combat content and terrain remain intact.
- Seeded global jittered lattices and broad density patches vary position, rotation, scale and density without tile seams. Existing terrain, path, water, slope, landmark and settlement samplers/exclusions keep routes and story spaces clear. Roots use footprint height sampling and slight burial rather than lifting flowers above the soil.
- Forest: broadleaf/conifer mix; highlands: conifers and autumn trees; hamlet/grassland: blossom and broadleaf; coast: palms and sparse broadleaf; ruins: bare trees. Bushes, rocks, flowers, mushrooms and grass clumps are mixed by biome, with reeds in waterways and cacti on the mesa. This is a deterministic art-placement heuristic, not an ecological simulation or a new terrain generator.
- Shared indexed vertex-colored geometry, one source-colored material, instanced per variant; streamed cells own/release only instances and colliders. Trees and large rocks retain visibility/collision across presets; small details scale to 45/70/88/100%. Basin ford stones use imported rocks while preserving the existing crossing's collision proxies.
- **Hold C:** crouch (1.2m capsule vs 1.72m standing), **1.6m/s** crouch-walk. Feet stay in place on capsule resize. Standing checks solid geometry, excludes the player's own body and sensors, and waits if blocked. Crouch prevents sprint gait; jump/attack/dodge request standing first, and blocked crouch cannot start a standing combat action. Releasing/focus-reset clears the input; a blocked character remains crouched until there is space. Camera pivot smoothly lowers by 0.46m.
- Sasha has real retargeted **CrouchIdle / CrouchWalk** loops, using the already-vendored **CC0 Quaternius Universal Animation Library** and the existing blend system. Textures, katana attachment and other animation clips are preserved.
- **Caps Lock** now toggles walk; **Alt/Z** hold-walk remains. Ctrl was deliberately avoided because Ctrl+W is a browser tab-close shortcut. Controls are rebindable. Legacy settings with the old C walk-toggle default migrate without replacing unrelated preferences. No save-schema change, framework, engine or runtime dependency added.

## Source and offline conversion

- Requested source: <https://github.com/ar0x1/ar0x-assets/blob/main/3D%20models/tree.fbx>
- Exact source Git blob: `9446b1456cb19bb0651dbbf358d82356fce821ba`; original file retained at `assets/source/scenery/tree.fbx` (7,274,508 bytes).
- Runtime: `public/assets/models/scenery-kit.glb`, **5,972,952 bytes**, SHA-256 `a54bd8f51e8cecea295ea12e9f10d52c00881fc4f26b9d0a5f46a5f6c18a440c`.
- `scenery-kit.source.json` contains source/runtime hashes and the complete selected-mesh inventory. `node scripts/import-scenery.mjs` regenerates from the local source using existing Three tooling. It preserves the source's material colors as linear vertex colors, normalizes individual models to meter-scale rooted meshes, indexes geometry and exports one GLB. There are no external texture fetches or placeholder textures.
- Two unrelated gallery meshes (`Plan`, `Plane007`) reference absent Bobs/Foot/List images and are excluded, as are empty meshes and the display floor. Nonfatal unsupported FBX property warnings are expected during import. Source names are not semantic labels: visual inspection established `_027` as conifer, `_003` as palm and `_023` as bare tree before final verification.
- **Rights caveat:** the scenery FBX was selected by the user; no model license/distribution permission was independently verified. Confirm rights before public/commercial release. The existing CC0 animation license applies to the separate motions only, not Sasha/textures/scenery/katana. Credits include the source and caveat.

Regenerate Sasha (needs the existing browser-tools setup documented in its importer):

```sh
LD_LIBRARY_PATH=/tmp/al2023/lib node scripts/import-sasha.cjs
```

Current Sasha runtime is 8,086,796 bytes with 19 clips; hashes/provenance are in `sasha.source.json`.

## Executed verification

- `npm run typecheck` — pass.
- `npm run test` — **29 files / 229 tests passed**. New checks cover source hashes and texture-free geometry, deterministic/tile-continuous biome palettes and clear paths, shared asset cleanup, preset stability, C/reset/UI input and settings migration, real Rapier capsule height/headroom/foot preservation, crouch speed/state transitions, and smooth camera height changes. Existing environment fixtures now load the actual scenery GLB; the static draw-object bound changes from the old procedural `<45` to `<60` to reflect the larger authored palette (not a claim of better performance).
- `npm run build` — pass.
- `LD_LIBRARY_PATH=/tmp/al2023/lib node scripts/verify-scenery-crouch.cjs` — pass against the production preview at port 4173, entering through the real title menu. `results.json` stores requests, state/clip/capsule checks, biome/streaming inspection, quality counts and shutdown counters.
- Actual keyboard C selected `CrouchIdle`, C+W+Shift selected `CrouchWalk` at <=1.6m/s, release returned to `Idle` and standing height. Temporary test ceiling refused standing until removed. No browser errors; scenery/Sasha requests returned 200; shutdown left **0 resident assets / 0 ECS entities**.
- Basin: **277 trees** retained at low and ultra. Imported small-detail instances: **1,548 low / 3,429 ultra**. No retired procedural tree/flower/rock layer was found in the live gameplay graph. Streamed highland/coast imported variants were present after travel and unloading.
- Screenshots: `01-whisperwood-forest.png`, `02-sasha-standing.png`, `03-sasha-crouching.png`, `04-nacre-highlands.png`, `05-tidemark-coast.png`. Camera is deliberately positioned by the harness; simulation is manually stepped while the production renderer remains live.

**Limits:** browser checks used Chromium **WebGL2 / SwiftShader**, not a hardware performance benchmark. No WebGPU/mobile/FPS certification. This run restores the streaming safety ring via test teleports; it does not establish continuous traversal frame-time budgets. Cold restoration reached ~434ms in this software-rendered sample, so no “stutter-free” claim is made. Existing prototype terrain/architecture, flat-color art and biome lighting remain visible in the screenshots. Tree/rock colliders are coarse navigation proxies, not exact per-triangle mesh collision or foliage wind simulation.
