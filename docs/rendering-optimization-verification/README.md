# Tree appearance, rendering-cost correction, and Dark Night Samurai sword

## What was wrong

The previous imported kit was instanced but **not actually cheap**: the full basin population was submitted inside a few enormous instance batches. A single meadow-flower source mesh has **12,285 triangles**. In the measured Low view its batch alone submitted **1,830,465 triangles**, with the whole view at **5,166,540**. Instancing reduces draw overhead; it does not remove vertex/triangle work.

The kit's solid-color source materials are very dark. A white `0.15` emissive fill overwhelmed their dark albedo and made trunks/leaves appear gray. The selected source tree meshes have **no original texture maps** to restore; only the excluded gallery extras reference unavailable external images.

## Changes

### Textured scenery and LOD

- Removed the white emissive fill. Lifted the very dark source palette while retaining green/brown distinctions, with a small pale-pink blend on blossom foliage.
- Added a deterministic, embedded **192×64 bark/foliage/stone detail atlas**, UV-mapped onto the source-colored meshes. This is **new supplemental texture detail**, not a claim to have recovered original bark/leaf image files. Generator: `scripts/asset-tools/scenery-detail.mjs`. No external runtime texture requests, giant textures or new dependencies.
- Offline meshoptimizer reduction via existing Three tooling: near trees <=1,500 triangles; far trees <=300; near bushes <=300; flowers/details generally <=180. The 12,285-triangle meadow flower becomes **157** triangles. There are 23 variants, each with a near/far source mesh (46 meshes in the GLB); only trees/rocks need a separate far instance batch.
- Compact instance buffers by camera distance, not just shader hiding. Low: detailed trees within 38m, far trees through 230m, rocks through 95m, bushes 48m, small details 34m. Medium/High/Ultra use larger ranges. Trees/large rocks close enough to interact with always remain visible; collision placement is independent of render culling. No terrain/quest/combat/save generation rewrite.
- Updates occur after 4m camera movement, mount/unmount, or quality changes—not full instance-buffer uploads every frame. Camera rotation does not need a rebuild. Bounds are recomputed for the compacted buffers; near/far distance ranges are exclusive. Far trees do not cast expensive shadow-map geometry.
- Basin and streamed tiles share the same geometry/materials. Tile unload explicitly unregisters its instance records; existing callers continue owning instance disposal and collider removal. Rendering/LOD remains live while paused.
- Scenery runtime GLB shrank from **5,972,952** to **2,447,400 bytes**. Exact hashes and per-mesh before/after triangle counts are in `public/assets/models/scenery-kit.source.json`. Original FBX unchanged.

### New weapon

- Only **Dark Night Samurai** is equipped/requested by gameplay. Azure Dragon is no longer loaded into the player's hand; its older files/tests remain as historical import artifacts, not a second equipped sword.
- Requested source: <https://github.com/ar0x1/ar0x-assets/blob/main/3D%20models/Dark%2Bnight%2Bsamurai-fbx.fbx>
- Original retained at `assets/source/dark-night-samurai/source.fbx`, 2,826,684 bytes. Git blob `0ef926893662476ff3e27e68725fcfb945774c31`, SHA-256 `378dfd1081b4bbfa9b5c84ea03dfefebc73b06e2fe49cf63a2f65083cd0bc379`.
- The FBX contains **five embedded painted albedo textures**. All are retained, capped at **512²** for the small on-screen weapon, embedded into the GLB, and used on five consolidated indexed surfaces (5,220 triangles total). There are no invented replacement weapon textures and no external texture URLs. Capping at 512² avoids spending ~28MB on five 1024² weapon maps; nominal mipmapped RGBA storage is ~7MB at 512².
- Runtime: `public/assets/models/dark-night-samurai.glb`, **556,680 bytes**; source/runtime hashes, inventory and modifications in `dark-night-samurai.source.json`.
- Normalized length **1.12m**. Grip center (source Y=44, below guard ~85) is moved to the model origin; +Y blade direction maps to HandR socket **+Z**, paired with the neutral-wrist carry layer. Earlier rotation-only and world-targeted-wrist fits were superseded: see `../wrist-grip-verification/` for current close-up evidence. Verified standing, during light/heavy attacks, and in the close-up screenshot. Existing palm/socket offsets and character animations remain intact.
- Existing sword attack timings, damage, equipment item ID `blade`, RPG bonuses and save schema stay unchanged. Item/HUD/Credits name now says Dark Night Samurai. Weapon re-equip also disposes clone-owned RenderObjects before releasing shared handles, instead of merely clearing children.

**Rights:** user-selected FBX; no independent redistribution/license permission verified. Confirm source-model rights before public/commercial release. The existing CC0 motion license does not grant rights to these models/textures.

## Executed checks

- `npm run typecheck` — pass.
- `npm run test` — **30 files, 233 tests passed**. Added real GLB/provenance/embedded-map checks, unchanged combat-data checks, new grip/axis/re-equip-disposal tests, offline topology budgets, exclusive LOD/distance compaction, stationary upload suppression, and streamed-buffer unregister tests. Node image stubs are structural tests only, not pixel decoding.
- `npm run build` — pass.
- `scripts/verify-rendering-optimization.cjs` — **pass** on production preview, entering through the actual title menu. All five sword maps and the scenery atlas decoded in Chromium; exactly one new weapon attached to HandR, no Azure model request, no procedural weapon fallback; actual J/K light/heavy attacks emitted the existing sword move IDs. Highlands/coast travel mounted/unloaded scenery without errors. Low basin scenery submitted **58,200** triangles at the fixture focus, Ultra **129,763**; a far-away focus submitted zero scenery triangles. Shutdown: **0 resident assets / 0 ECS entities**, browser errors `[]`. Raw results: `results.json`.
- Existing C-crouch browser harness rerun against the new kit/weapon — **pass**, with results retained here as `crouch-regression.json`. Idle/moving crouch, release, blocked headroom, streamed palettes and cleanup remain valid. The old scenery verification directory is historical; its screenshots predate this correction.

### Before/after render fixture

`profile-rendering.cjs` was captured before edits at `7511b8d`, and rerun after. Same isolated browser, WebGL2/SwiftShader, Low, 960×540/DPR1, camera snapped toward `(-24,52)`, simulation paused, renderer live, 20 warm-up + 30 observed animation frames. Requested hour is frozen; this diagnostic fixture does **not** advance simulation/pose/atmosphere after teleport. It is a reproducible rendering-load fixture, **not** gameplay traversal or a polished visual capture. Visual/animation captures use the separate manually stepped verification harness.

| Renderer counter | Before | After |
|---|---:|---:|
| Submitted triangles | 5,166,540 | 165,645 |
| Draw calls | 48 | 46 |
| Renderer geometry counter | 202 | 70 |
| Renderer texture counter | 11 | 17 |
| Renderer memory estimate | 91,121,106 B | 94,395,090 B |

This is a **96.8% reduction in submitted triangles** in that view, not “97% faster FPS.” Memory rises slightly because the new sword has five actual texture maps whereas Azure had solid-color materials. Raw frame intervals are retained in `before.json`/`after.json` (medians ~2574ms/~424ms on software rendering), but are extremely slow, noisy and **not representative of a real GPU**, and must not be translated into a promised FPS for the user's device.

No WebGPU, mobile, target-hardware, sustained-traversal or 60-FPS certification. Distant LOD silhouettes are deliberately simpler, small-detail range is finite, and transitions can pop at the range boundary. Coarse existing collision proxies are unchanged. If the user's device remains slow, its current graphics preset/resolution/GPU timing will still need testing rather than a blanket hardware-FPS claim.

## Reproduce

No new game dependencies are required. Import/browser tools use the previously provisioned local Playwright/Chromium setup (`AR0XIA_BROWSER_TOOLS`, default `/tmp/ar0xia-browser`; Chromium libraries in `/tmp/al2023/lib` in this sandbox).

```sh
node scripts/import-scenery.mjs
LD_LIBRARY_PATH=/tmp/al2023/lib node scripts/import-samurai.cjs
npm run typecheck
npm run test
npm run build
npm run preview
# Against production preview :4173, isolated browser profiles:
LD_LIBRARY_PATH=/tmp/al2023/lib node scripts/profile-rendering.cjs
LD_LIBRARY_PATH=/tmp/al2023/lib node scripts/verify-rendering-optimization.cjs
LD_LIBRARY_PATH=/tmp/al2023/lib SCENERY_VERIFICATION_DIR=.cache/crouch-regression node scripts/verify-scenery-crouch.cjs
```

Screenshots: `01-samurai-grip.png`, `02-textured-trees.png`, `03-samurai-texture-detail.png`, `04-samurai-attack.png`.
