> Superseded by `../palm-grip-verification` after user image-17: elbow-frame metrics missed the palm-axis and finger-grip problem. Retained unchanged screenshots/results as historical evidence.

# Elbow-frame carry correction

Supersedes the neutral-wrist / limited-roll attempt in `../wrist-grip-verification` (user still reported tilted blade and pinched arm).

The prior independent shortest-arc bone fits plus forearm roll aligned the sword but twisted the elbow skin. The carry now matches whole bone frames against a common root-forward reference, solves an outside elbow branch, and holds the source clavicle and wrist at bind relation while carrying. The wrist and elbow share forward depth. There is no additional axial-roll correction to aim the blade. The original animated quaternions, including the clavicle, are restored before the next mixer tick. Attack/unarmed handoff remains blended; gameplay and socket/model assets are unchanged.

This is a projected-frame carry fit, not a claim of zero anatomical twist: measured bind-relative elbow swing/twist decomposition is about 0.20133 rad on Sasha, checked below 0.25 rad. The synthetic straight-bone fixture has different bind geometry and a separate 0.8 rad ceiling. Merely checking neutral wrist or a hardcoded roll property was insufficient, so the browser now measures the actual lower-bone quaternion relative to its bind frame.

## Executed verification

- `npm run typecheck`: pass.
- `npm run test`: 31 files / 238 tests pass, including frame fit, neutral wrist, stable lengths, mixer restore and handoff.
- `npm run build`: pass.
- `LD_LIBRARY_PATH=/tmp/al2023/lib node scripts/verify-sword-carry.cjs`: pass, six states × 120 mixer frames. Full metrics in `results.json`.
- Near-level blade: forward dot >= 0.99757; absolute vertical component <= 0.06122 (about 3.51 degrees). Wrist deviation zero; independent roll zero; grip detachment zero.
- Idle grip minimum forward depth 0.1411 m; all six cycles retain blade clearance outside/in front of legs.
- Actual keyboard J attack regression: `sword-light-1`, authored attack and return to carry, five weapon meshes/maps, no detached grip; `attack-regression.json`.
- Rear, side and both grip closeups captured and inspected. Screenshots 05/06 show the elbow and wrist from opposite sides; blade is near-horizontal rather than pointing upward.
- No browser errors; shutdown reports zero assets/entities. Chromium WebGL2/SwiftShader checks are structural/visual, not hardware performance certification.

Prior evidence remains unchanged. User visual confirmation of this revision is still needed.
