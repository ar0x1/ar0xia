# Anime Girl Kawaii — playable character replacement

## Source and removal

The requested [Anime+Girl+Kawaii.glb](https://github.com/ar0x1/ar0x-assets/blob/563b945f6fa05674f1db212051ca86af6f36ce83/3D%20models/Anime%2BGirl%2BKawaii.glb)
is pinned to commit `563b945f6fa05674f1db212051ca86af6f36ce83`, Git blob
`0f98c4e4e38ae45ba674b4f010cd7c380732a167`. The unchanged 8,202,324-byte input
is retained at `assets/source/kawaii/anime-girl-kawaii.glb` for reproducible import.
SHA-256 input/runtime hashes and animation provenance are recorded in
[`kawaii.source.json`](../../public/assets/models/kawaii.source.json).

Removed Sasha's source FBX, all three original uploaded PNG textures, runtime GLB,
provenance file and obsolete importer/converter/browser harness. The manifest,
character loader, Credits, current README and relevant QA now use Kawaii. Historical
screenshots/reports remain historical evidence, not shipped assets or active models.
The Quaternius CC0 license moved to `assets/source/kawaii/ANIMATIONS-CC0.txt`.

**Rights:** the model/textures were selected by the user; no redistribution license
was verified. Confirm those rights before public/commercial distribution. CC0
covers the separately sourced Quaternius animation pack, not the character.

## Rig and animation work

The supplied file has **115 weighted bones, 12 skinned surfaces, three embedded
textures and no animation clips**. It also includes three unskinned presentation
planes which are excluded from the playable export.

- Rebuilt a normalized skeleton from actual inverse binds; mesh and skeleton use
  the same normalization. Visual rest height is **1.72m**; controller/capsule,
  gameplay movement and combat definitions are unchanged.
- Converted the A-posed reference to a T-reference for world-space retargeting;
  did not apply T-pose deltas directly to A-posed shoulders. Bind geometry and
  inverse binds remain consistent.
- Retained weighted hair, eyes, clothing/bag and authored facial morph targets.
  Morph position/normal deltas are transformed correctly along with geometry.
  No invented facial or hair-physics system; these are preserved source features.
- Baked **19 in-place clips at 60Hz**: Idle, CrouchIdle, CrouchWalk, Walk, Run,
  Sprint, JumpStart, Airborne, Land, Dodge, Attack1–3, HeavyAttack, HitReact,
  Defeat, Interact, Skill, Swim. Existing controller blends and one-shot handling
  remain active. The attack variants are timing variants of one source sword
  motion, **not four separately authored attacks**.
- Copied exact loop endpoints, kept horizontal movement controller-owned, and
  grounded nonairborne clips using shoe vertices (whole mesh for roll/defeat).
  Measured target-rig gait metadata covers crouch/walk/run/sprint. Playback can
  reach 3.5× for the shorter legs at unchanged gameplay speeds; this is not a
  claim of terrain-adaptive foot IK or zero foot sliding on arbitrary slopes.
- Reoriented right palm/finger joint frames without moving their bind positions:
  the new model's source palm lies in **YZ**, unlike the prior avatar. This lets
  the existing local finger curl flex toward the palm rather than sideways.
  Added a normalized `HandR` socket (116th joint); hilt center is wrist-local
  **(0, .072, -.015)m**. No Sasha-specific wrist-space placement is carried over.
- Preserved original **Body/Hair/Clothes**, including unlit material appearance,
  double-sided surfaces and three embedded **2048²** color maps. Merged only
  morph-compatible surfaces: **6 draws, 33,594 vertices / 58,104 triangles**.
  No extra runtime dependencies or conversion/retargeting during gameplay.

## Executed validation

- `npm run typecheck`: PASS.
- `npm test`: **34 files / 250 tests PASS**. Real GLB parse/materials, hashes,
  removed-Sasha assertions, morphs/aliases/seams, fallback/load-disposal lifecycle,
  bone motion and smooth override return covered. The actual imported rig also
  runs **six 120-frame** carry/gait checks: stable hilt center, preserved limb
  lengths, lowered elbow, and fingertips curling toward palm near the hilt.
- `npm run build`: PASS.
- Khronos `gltf-validator` **2.0.0-dev.3.10**: **0 errors**, six
  `NODE_SKINNED_MESH_NON_ROOT` warnings. The six meshes and skeleton share an
  identity grouping parent; actual runtime transforms/movement are tested.
  Full diagnostic report: [`gltf-validation.json`](gltf-validation.json).
- Production browser WebGL2/SwiftShader: [`results.json`](results.json) **PASS**,
  no page/console errors. All three images actually decoded and sampled with
  nonblank colors; no fallback model. Real W/Z/Shift/Space/Q and J/K inputs
  exercise walk/run/sprint/jump/dodge/light/heavy attacks and return to Idle.
- Sampled **all six skinned meshes in all 19 clips at 12 times per clip** for
  finite/bounded vertices. Grounded sample minima stay within 3.3cm of the local
  floor (rolling is not terrain-aware contact correction). Swims/jumps are
  intentionally airborne.
- Actual sword follows `HandR`; unequip/re-equip works. Shutdown releases **all
  tracked assets and entities (0 remaining)**. No combat/save-schema/world changes.

Screenshots in this directory are actual production browser captures. Reviewed
idle, gait, crouch, sprint, attack, face and grip captures. `pose-*`/face/grip
shots hide only the DOM HUD for review; scene rendering and character skinning
are unchanged. No hardware-FPS, WebGPU, mobile-device or full anatomical
certification is claimed.

## Reproduce

```sh
# Restore pinned source if needed; the file is already vendored.
gh api repos/ar0x1/ar0x-assets/git/blobs/0f98c4e4e38ae45ba674b4f010cd7c380732a167 \
  -H 'Accept: application/vnd.github.raw+json' > assets/source/kawaii/anime-girl-kawaii.glb

# Offline importer uses external Playwright/@sparticuz/chromium tooling.
# Set AR0XIA_BROWSER_TOOLS to its directory, default /tmp/ar0xia-browser.
LD_LIBRARY_PATH=/tmp/al2023/lib node scripts/import-kawaii.cjs
npm run typecheck
npm test
npm run build
npm run preview # port 4173, separate terminal/process
LD_LIBRARY_PATH=/tmp/al2023/lib node scripts/verify-kawaii.cjs
```

The importer verifies pinned input and animation hashes, downloads the pinned CC0
animation source to ignored cache, converts using Three's loaders/exporter in an
offline Chromium page, and updates runtime hash/metrics. No Blender or new game
runtime packages are required. The browser harness runs in isolated storage and
enters gameplay through the real title menu. Optional output override:
`KAWAII_VERIFICATION_DIR`; optional production URL override: `KAWAII_URL`.
