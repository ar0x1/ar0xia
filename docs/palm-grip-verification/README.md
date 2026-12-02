> Superseded by `../lowered-arm-verification` after user images 18/19: the whole arm posture remained wrong despite correct palm/finger metrics. Historical captures/results retained.

# Palm / finger grip correction

Follow-up to user image-17: the hand still looked broken after the elbow-frame fit. Prior `../elbow-hinge-verification` is historical, not acceptance of that revision.

## Root cause and scope

The old art fit aimed the blade along wrist-local +Z (palm normal) instead of across the fingers (+X). Neutral wrist quaternions and forward blade metrics cannot detect this physical grip mismatch. In addition, the retargeted finger joints flexed by roughly 77 degrees at *each* phalanx, giving an overclosed fist, with an unsuitable thumb pose.

- Keep the same sword asset, original textures, hand hierarchy and wrist bind relation.
- Correct only Samurai's art/socket offsets: model blade +Y still maps to socket +Z; the socket now maps it to hand +X. Hilt center in hand coordinates is (.008, .092, -.025) m, inside the curled fingers. The 8mm width-axis offset also retains existing pommel clearance in front of the hips.
- New `SwordGripPose` fits the 15 right-hand finger joints in their local bind frames: distributed flexion, opposed thumb. No wrist/bone-position edits or geometry swaps. Left-hand animation is untouched.
- Restore incoming finger animation before every mixer update; blend the fitted grip while equipped, including attacks, and release when unequipped. Dispose restores source quaternions.
- Existing upper/lower-arm fit is unchanged. Combat timing, hitboxes, controller, physics, saves and world generation are unchanged. No new dependencies.

## Executed checks

- `npm run typecheck`, `npm run test` (32 files / 241 tests), `npm run build`: pass.
- Unit tests: distributed finger curl, thumb opposition, neutral wrist/untouched left hand, fixed bone lengths, inverse-bind reference even with a posed input, no accumulated curl, source-pose restore and equipment handoff.
- Attachment regression now includes Sasha's actual tilted HandR socket; validates full model-to-palm width axis and hilt center, not merely model-local +Y to socket +Z.
- `node scripts/verify-sword-carry.cjs` (browser libraries supplied via `LD_LIBRARY_PATH`): six locomotion states × 120 mixer frames. `results.json`: palm-width axis dot 1, hilt-center error < 0.000001 m, 15 finger joints, fitted-pose error < 0.000001 rad; neutral wrist, zero detached grip. Blade forward dot >= .99972 and vertical component <= .02055. Existing clearance thresholds unchanged.
- Actual keyboard J regression: `sword-light-1`, authored Attack1/return, five textured meshes/maps, stable palm-axis/finger fit; see `attack-regression.json`.
- Real rig unequip: finger override releases fully after settling. No browser errors; shutdown zero resident assets/entities.
- Rear/side and close-ups 05/06 captured and visually inspected. The fist now wraps around a widthwise hilt rather than presenting the hilt through the palm. User visual confirmation is still pending; these checks do not certify every anatomical/skin detail or hardware FPS (Chromium WebGL2 / SwiftShader).

Run the carry harness with `SWORD_VERIFICATION_DIR` to place future evidence elsewhere without overwriting these screenshots.
