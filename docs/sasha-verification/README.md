> Historical evidence only. Sasha and its runtime/source files and textures were removed at the user’s request. The current avatar and reproduction steps are documented in [Kawaii verification](../kawaii-verification/README.md).

# Sasha playable character — import and verification

## Shipped

The playable avatar now uses **Sasha**, from the FBX selected by the user, with the **three actual PNG textures uploaded by the user**. The game loads a locally vendored, self-contained GLB, not remote FBX/images or an external animation service. No framework, engine or runtime dependency was added. Controller/physics, hitboxes, equipment stats, RPG IDs and save schemas are unchanged.

- Runtime: `public/assets/models/sasha.glb`, **8,086,796 bytes**, SHA-256 `2a1a4ce8f9a8dd40cd6990b76c9a41101a5b3c8ea439e5c1c4d99e02c34c32c2`.
- **140 joints**, **4 indexed skinned surfaces**, **46,798 position vertices**, normalized **1.72m bind-pose height**, +Y up, existing game-facing convention.
- All three uploaded textures are embedded: **Body**, **Face** and **Jacket**. Body/face are reduced from 4096² to 2048² for the runtime; jacket remains 2048². Original PNG bytes remain under `assets/source/sasha/`. Color maps use sRGB, alpha cutout is retained, black outline geometry is retained. A small texture-colored emissive fill keeps painted details readable in shade.
- The katana follows a normalized **HandR** socket parented to **J_Bip_R_Hand**, with a palm-space grip/orientation correction. This avoids inheriting FBX centimetre scaling and keeps shared sword combat definitions unchanged.
- Source/credits are recorded in the in-game Credits and [`sasha.source.json`](../../public/assets/models/sasha.source.json).

## Animation research and source

Searched for humanoid animation/retargeting options and selected **Quaternius — Universal Animation Library, Standard** rather than redistributing arbitrary Mixamo mirrors with uncertain rights. The [author's pack page](https://quaternius.com/packs/universalanimationlibrary.html) explicitly identifies CC0 and humanoid retargeting support.

A source GLB containing the free Standard animation rig/clips is downloaded **only by the offline import tool** from this pinned [GitHub mirror](https://github.com/opencodepers/FPS/blob/1ce9abfb8d44463e3ce70b8577839e001aaa9ddb/game-ready/quaternius_mannequin.glb):

- Commit `1ce9abfb8d44463e3ce70b8577839e001aaa9ddb`; blob `6368d3202b91c3c5b2f2a7afd935f2e3e5aff989`.
- Source GLB SHA-256 `edaea2b693bee711d48de108326cb199ff02ec2b28e26d7561c81a45a9ce9499`.
- CC0 legal text is retained at `assets/source/sasha/ANIMATIONS-CC0.txt` (from the mirror's `tools/anim-src/quaternius/LICENSE.txt`).
- The mannequin mesh is **not** included in the runtime avatar. Only retargeted motion is used.

### Baked clip mappings

| Game clip | Quaternius source |
| --- | --- |
| Idle | Sword_Idle |
| CrouchIdle / CrouchWalk | Crouch_Idle_Loop / Crouch_Fwd_Loop |
| Walk / Run / Sprint | Walk_Loop / Jog_Fwd_Loop / Sprint_Loop |
| JumpStart / Airborne / Land | Jump_Start / Jump_Loop / Jump_Land |
| Dodge | Roll (in-place) |
| Attack1 / Attack2 / Attack3 / HeavyAttack | Sword_Attack, four timing variants matching existing move durations/playback rates |
| HitReact / Defeat | Hit_Chest / Death01 |
| Interact / Skill / Swim | Interact / Spell_Simple_Shoot / Swim_Fwd_Loop |

**19 clips** are included (including the later crouch extension). The four sword aliases are **timing variants of one source sword motion**, not four unique mocap attacks. JumpStart/Land are shortened to suit the existing state holds; unrelated placeholder traversal systems were not activated.

## Offline preparation and smooth playback

The FBX contains **no embedded animation or images** and produces duplicated per-mesh bone chains when loaded directly. Simply swapping the URL would leave texture requests unresolved and cause ambiguous bone animation bindings.

`scripts/import-sasha.cjs` + `scripts/asset-tools/convert-sasha.mjs` therefore:

1. Verify source hashes, map the three texture filenames to the uploaded PNGs, and fail if a required image cannot load.
2. Reconstruct one canonical skeleton using the FBX inverse bind matrices, rather than its posed/duplicated node transforms. Preserve source skin weights and secondary hair/face bone hierarchy.
3. Normalize mesh/bone units, add the palm socket and retarget world-space quaternion deltas from the reference T-pose onto Sasha's different bone axes, including fingers.
4. Keep horizontal root motion out of all clips: Rapier/controller remain authoritative. Correct the pelvis height against sole contacts for grounded clips; use whole-body contact for roll/defeat. Bake at **60 samples/s**, normalize quaternion signs, and copy exact loop endpoints.
5. Consolidate the original **14 surfaces into 4** by material, index duplicate vertices, embed the color textures and write the runtime/provenance record.

Runtime blending retains the existing AnimationMixer/state architecture, with phase-matched walk/run/sprint transitions and damped playback rates. Gait reference speeds are estimated offline from the target rig's heel excursion: **walk 1.0243 / run 2.5998 / sprint 3.2838 m/s**. Playback is capped at **2×** to avoid excessive cadence; this reduces sliding but does not claim exact foot locking at every gameplay speed. Clearing an attack/reaction override now crossfades its action out rather than leaving a clamped pose influencing locomotion.

## Actual verification

- `npm run typecheck`: passed.
- `npm run test`: **28 suites / 222 tests passed**, **23.27s**.
- `npm run build`: passed, **128 modules / 5.55s**.
- `LD_LIBRARY_PATH=/tmp/al2023/lib node scripts/verify-sasha.cjs`: **passed / errors []** against the actual production preview, Chromium WebGL2/SwiftShader.
- Actual HTTP 200 responses for both local Sasha and katana GLBs. **No fallback avatar or weapon**.
- All three image bitmaps decode as **2048×2048**; 64² downsample checks contain **440 Body / 295 Face / 634 Jacket** distinct pixel colors, not blank texture objects. Actual front/face captures below show the result.
- Actual keyboard **Z+W → Walk**, **W → Run**, **Shift+W → Sprint**, **Space → JumpStart/Airborne → Idle**, **Q → Dodge**, **J/K → unchanged light/heavy move IDs**.
- Completed attack actions return to **zero contributing weight**, then Idle. All sampled skinned poses remain finite; sampled grounded body bounds stay within ~3.1cm below the local ground plane in the fast roll, with ordinary grounded gaits/attacks within ~0.6cm. This is sampled regression evidence, not full contact certification.
- Unequip/re-equip preserves the katana's HandR parent and visibility behavior.
- Shutdown: **0 resident assets / 0 ECS entities**.
- Unit tests include the real GLB parse/skin/material ownership (with an explicitly labeled Node bitmap stub), exact source/runtime hashes, loop seams, state bindings, moving wrist, async-dispose safety, fallback, attack fade-out and gait phase/rate smoothing. Actual PNG decoding is covered by Chromium, not that stub. Historical M3/M5 tests now explicitly request their original Wayfarer fixture instead of accidentally relying on the default avatar.

[Raw results](results.json) · [equipped](01-sasha-equipped.png) · [sword attack](02-sasha-light-attack.png) · [front textures](03-sasha-textures.png) · [sprint](04-sasha-sprint.png) · [jump](05-sasha-jump.png) · [face detail](06-sasha-face-detail.png)

The fixed cameras/manual deterministic simulation steps in the capture harness are test fixtures only, not shipped gameplay camera/timing changes.

## Reproduce

Runtime/build/test require only the existing `npm ci` toolchain. Regeneration additionally uses local Playwright/Chromium from `AR0XIA_BROWSER_TOOLS` (default `/tmp/ar0xia-browser`, with `playwright` and `@sparticuz/chromium` installed there). Linux Chromium shared-library setup may vary by environment. No browser tools are added to game dependencies.

```sh
# Original FBX and uploaded PNGs are retained under assets/source/sasha/.
# gh is only needed if the pinned animation source isn't already cached.
LD_LIBRARY_PATH=/tmp/al2023/lib node scripts/import-sasha.cjs
npm run typecheck
npm run test
npm run build
npm run preview -- --strictPort
# Separate terminal, isolated browser profile:
LD_LIBRARY_PATH=/tmp/al2023/lib node scripts/verify-sasha.cjs
```

The importer verifies the pinned animation hash, rebuilds the GLB and updates its sidecar hash/report. `SASHA_URL` and `SASHA_VERIFICATION_DIR` override the browser target/output directory. Regeneration should use the same Three.js/browser versions for byte-identical texture encodings.

## Rights and remaining limits

- Sasha FBX source: [user-selected file](https://github.com/ar0x1/ar0x-assets/blob/a3350068c528d425d87868474fd990917de1c5b9/3D%20models/Sasha.fbx), commit `a3350068c528d425d87868474fd990917de1c5b9`, blob `89ce0d0b5ba35a6c02da565349446db780544f24`. The PNGs are direct user uploads. **No license for the character or textures was provided/verified; confirm distribution rights before public/commercial release.** CC0 applies to the separately sourced animations, not automatically to Sasha or the katana. The imported avatar is not claimed to be original project-generated art.
- Runtime avatar payload is ~7.4MiB. Three 2048² RGBA color maps are approximately **64MiB with full mip chains**, before driver overhead; this is an estimate, not measured GPU residency. The old generated avatar is retained for historical fixtures/fallback development. `generate:assets` does not overwrite Sasha.
- No terrain-aware foot IK, two-hand sword IK, secondary hair physics or bespoke four-attack set is claimed. Finger/sole/body contact and fast gait sliding still need broader human/device review; transitions and sampled poses are verified, not an all-pose guarantee.
- No hardware FPS, native WebGPU, mobile, controller or licensing certification. Physics/gameplay remain unchanged.

## Later crouch extension

The original screenshots/results in this directory document the initial 17-clip import. The current runtime adds two CC0 crouch loops through the same retargeter; [new browser evidence](../scenery-crouch-verification/README.md) verifies both. Current runtime bytes/hash above and `sasha.source.json` include that extension.
