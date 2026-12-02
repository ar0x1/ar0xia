> Superseded by `../elbow-hinge-verification`: the user still observed elbow pinching and blade tilt after this attempt. Retained as historical evidence.

# Neutral wrist and sword grip correction

## Why the prior attempt failed

The previous carry layer solved the arm from each animated pose, then **forced the hand to a world-space orientation** to keep the blade exactly forward. This could force a severe wrist bend and concentrate twist at the arm joints. Checking blade direction and zero grip detachment did not check whether the hand/arm anatomy looked correct. The user's close-ups exposed that omission.

## Current correction

- Removed the forced world-space hand rotation and its offset compensation.
- Recover neutral local bone rotations from the skin's actual inverse-bind matrices, not whatever animation happens to be playing at equip time. Solve the arm consistently from that neutral reference instead of from changing retargeted wrist poses.
- **Keep the wrist at its neutral hand-to-forearm relation** during settled carry. The skin/fingers remain attached; there is no independent hand pivot to chase a sword direction.
- Present the palm with a forearm-axis roll **bounded to 1.2rad (~69°)**. Do not use an unrestricted 180° forearm turn to compensate for a reversed blade.
- Fit the sword source +Y to socket **+Z**, around the existing grip origin. This is paired with the corrected anatomical arm fit; swapping the model sign alone was not a solution.
- Wrist target is farther outside/in front of the right hip, with an elbow pole in front/outside rather than an inward-collapsed arm. Reach still clamps to bone lengths. The sword is allowed a natural upward carry angle instead of forcing an exact direction at the expense of the wrist.
- Existing animation ownership/restore and equip toggle are retained. During attack/action transitions the carry weight fades out, handing back to the authored pose. No physics, damage, hitbox, save-schema, source mesh, scale or texture changes.

## Executed checks

- `npm run typecheck`, `npm run build` — pass.
- `npm run test` — **31 files / 237 tests passed**. Added explicit neutral-wrist regression even when the incoming animation wrist changes. Existing restore/no-drift, unarmed/attack handoff, length, grip, material and cleanup tests pass. Socket-axis regression now matches the +Z fit.
- `LD_LIBRARY_PATH=/tmp/al2023/lib node scripts/verify-sword-carry.cjs` — pass against production preview, Chromium WebGL2/SwiftShader. This harness now saves here, not over the historical carry attempt. Actual skinned Sasha, sword and mixer, six locomotion/crouch states, 120 sampled frames per state after settling.
- **Wrist bend from neutral: 0rad** in every sampled settled carry frame. Applied forearm roll <=1.2rad. Grip separation **0m**. Sampled sword geometry stayed in front of the hips and off the ground, without passing through the leg gap. Exact values are retained in `results.json`.
- Blade forward component varies naturally (minimum ~0.727 vs prior forced ~0.982). The angular acceptance now allows the upward palm-compatible carry, while adding the previously missing wrist-neutrality and bounded-roll checks. This change deliberately prioritizes anatomy over a rigid world-direction target. It does not claim every action pose is collision-free.
- Rear/side idle, walking, crouching and **close-up hand/wrist views from both sides** were captured and inspected: `01-idle-rear.png` through `06-grip-other-side.png`.
- `SWORD_VERIFICATION_DIR=.cache/sword-alignment/wrist-attack node scripts/verify-sword-alignment.cjs` — pass (with sandbox Chromium library path); actual keyboard light attack, return to carry, all five texture maps/meshes still on HandR. Results copied to `attack-regression.json`.
- Browser errors `[]`; both harnesses shut down to **0 resident assets / 0 ECS entities**.

These are software-rendered visual/structural regressions, not a hardware FPS benchmark or a general skeletal/mesh collision guarantee. Earlier alignment/carry directories document prior attempts and are not evidence for the current wrist pose.
