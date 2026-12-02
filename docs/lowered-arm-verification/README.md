# Lowered shoulder / anatomical elbow carry

User images 18/19 rejected the prior palm/finger revision: the whole sword arm still looked broken. Prior wrist, elbow-frame and palm verification directories are historical evidence, not acceptance of those poses.

## Debug finding

The wrist-target solver demanded that every sword vertex, including the pommel behind the fist, stay ahead of the hip plane. It put wrist and elbow at the same forward depth, up to 94% of the upper-arm length ahead of the shoulder. This produced a nearly raised/horizontal upper arm and an abrupt hanging forearm. Neutral wrist and correct finger/hilt alignment did not address this arm posture.

The new fit no longer solves for a forward wrist target or independently aims the lower arm. It lowers the upper arm (direction `(-.12,-.26,.035)` in character coordinates) and bends the lower arm only about its local elbow hinge by -0.4 rad from bind. It aligns the whole arm frame, keeps the wrist neutral and retains the fitted cylindrical finger grip. Original mixer-owned rotations are still restored each frame; attacks and unarmed animation retain ownership after the carry blends out.

No model, texture, combat, physics, controller, save or world-generation changes. No dependencies added.

## Regression criteria corrected explicitly

Keeping the *pommel* in front of the hips was causing the bad pose, so the browser now classifies the cutting blade using model-local Y > .16m rather than forcing all vertices forward. It still checks the entire sword remains outside the legs and above ground. This is not a weaker version of the same intended pose: new shoulder/elbow anatomy constraints explicitly reject the previous fit.

Actual six-state, 120-frame-per-state measurements:

- Elbow 0.2172m **below** shoulder, shoulder elevation 25.68 degrees from down, elbow bend 21.07 degrees.
- Measured axial elbow twist approximately 0 (below 0.000001 rad), not merely a hardcoded roll flag.
- Neutral wrist, no detached grip, palm-width axis dot 1, all 15 fitted finger joints retained through animation.
- Cutting blade minimum root-local forward depth >= .1195m; all sampled sword vertices remain outside the legs. Lowest sampled sword vertex across crouch cycles .3657m above the character origin.
- Blade forward dot >= .99915, absolute vertical component <= .03726 (about 2.14 degrees).

## Executed verification

- `npm run typecheck`: pass.
- `npm run test`: 32 files / 242 tests pass.
- `npm run build`: pass.
- Red/green regression: ran the new `comfortably below` unit test against the prior solver. It FAILED: elbow drop .0501m, expected > .23m on the synthetic rig. Restored the new solver; all six carry tests PASS. Other headings are checked too. The synthetic straight bind permits up to seven degrees of blade elevation; real Sasha retains the stricter .08 vertical-component browser limit.
- `node scripts/verify-sword-carry.cjs`: PASS, all six full mixer cycles, unequip release, cleanup and no browser errors (`results.json`).
- `node scripts/verify-sword-alignment.cjs` with an isolated output directory: PASS, actual keyboard J emits `sword-light-1`, authored Attack1/return, plus actual W movement and W+C crouch-walk. Both controller movement samples satisfy lowered shoulder/elbow and grip constraints. See `attack-and-input-regression.json`.
- Screenshots visually inspected: rear/side locomotion and crouch, opposite grip close-ups, full front/profile matching the user's problem views, and a night profile. Night capture applies atmosphere explicitly because changing the clock alone does not update paused lighting.
- Browser environment: Chromium WebGL2 / SwiftShader; no hardware FPS certification. Shutdown zero assets/entities.

Main comparison views: `07-idle-front.png`, `08-idle-profile.png`, `09-idle-night-profile.png`. The raised-elbow/hanging-forearm posture seen in the user's screenshots is no longer present in these captures. Visual judgments are not an exhaustive certification of every authored animation frame.
