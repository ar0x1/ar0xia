# Sword carry — in front, clear of the legs

> Historical attempt: the world-targeted wrist introduced hand/arm twisting. Superseded by the [neutral-wrist grip correction](../wrist-grip-verification/README.md), including close-up evidence and wrist-angle/forearm-roll regressions.

The rotation-only correction was insufficient: `Sword_Idle`'s retargeted right-hand grip sits about **0.35m behind the hips**, and free-arm walk/run clips turn the wrist differently. A fixed model rotation could point the tip generally forward while still running the blade inward through the leg gap. Those older screenshots/results are not clearance acceptance tests.

## Correction

A small **visual-only right-arm two-bone carry fit** runs after the existing animation mixer for equipped Sasha locomotion:

- Palm target is in front of and outside the right hip (root-local -X is the right side, +Z is forward). Reach is clamped to arm lengths rather than stretching joints.
- Upper arm, forearm and wrist keep the existing normalized weapon grip attached; the sword points forward, slightly up/out, not diagonally down between the knees. The weapon is not independently floated in front of the avatar.
- Covers idle, walking, running, sprinting, crouch-idle/walk and landing. Weight damps out for attacks/other action states so authored swings remain in control. Unequipping disables the carry layer.
- Restores the mixer-owned quaternions before the next animation step to avoid accumulated corrections/drift. Bone lookups are cached at equip; vector/quaternion/matrix workspaces are reused. No new textures, geometry, dependencies, physics queries, hitbox changes, save data or combat timing changes.

This is a hand-art/locomotion fit, not general sword/environment collision, a reworked animation library or a guarantee against every possible attack-pose mesh intersection.

## Executed verification

- `npm run typecheck`, `npm run build` — pass.
- `npm run test` — **31 files / 236 tests passed**. Added tests for front/outside positioning under translated/rotated roots, no limb stretching/detachment, restoring the original mixer pose without drift, and handing control back to attack/unarmed poses.
- `LD_LIBRARY_PATH=/tmp/al2023/lib node scripts/verify-sword-carry.cjs` — pass in Chromium WebGL2/SwiftShader against the production preview. Uses the actual loaded Sasha, sword, mixer and carry layer, sampling **120 frames per state** after transition settling for all six locomotion/crouch states. Not a hardware performance benchmark.
- Character-local sampled geometry: the entire sampled sword remained in front of the hip plane (minimum Z **0.093m**), outside the leg-gap corridor (maximum X **-0.235m**), and off the ground (lowest crouched blade point **0.545m**). The palm stayed at least **0.211m in front**, on the right side (X <= -0.287m). Blade forward component >= **0.982**; grip detachment error **0m**. These are sampled-cycle regressions, not continuous collision proofs.
- Rear idle/walk/crouch and side idle screenshots were visually inspected. `01-idle-rear.png`, `02-idle-side.png`, `03-walk-rear.png`, `04-crouch-rear.png` show the corrected stance instead of a blade crossing the legs.
- Existing actual-keyboard light-attack harness rerun with `SWORD_VERIFICATION_DIR=.cache/sword-alignment/carry-attack` — pass; `Attack1` remains authored, all five texture maps remain present, idle carry returns after attack. Results copied to `attack-regression.json`.
- Browser errors `[]`; shutdown leaves **0 resident assets / 0 ECS entities** in both harnesses.

Full cycle samples and assertions: `results.json`. Prior alignment documentation is historical; this carry-pose check supersedes the earlier tip-direction-only check.
