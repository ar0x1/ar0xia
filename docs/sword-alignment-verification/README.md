# Dark Night Samurai — forward-grip correction

> Superseded by the [front/outside carry-pose correction](../sword-carry-verification/README.md). Direction-only checks below did not detect the grip-behind-hip / blade-between-legs problem.

The previous socket fit mapped the source +Y blade onto socket +Z. On Sasha's actual `Sword_Idle` wrist pose this points **behind** the character. Correct only this weapon's model transform to **X = -π/2** (source +Y → socket -Z). The model pivots around the already-normalized grip; position stays `[0,0,0]`, scale stays `1`, and no character skeleton, animation, texture, combat or save data changes.

## Verified

- `npm run typecheck` — pass.
- `npm run test` — 30 files / **233 tests passed**. The socket-axis regression now requires -Z instead of the erroneous +Z; the zero-offset grip/material/re-equip tests still pass.
- `npm run build` — pass.
- `LD_LIBRARY_PATH=/tmp/al2023/lib node scripts/verify-sword-alignment.cjs` — pass on production preview, Chromium WebGL2/SwiftShader.
- In actual idle pose, dot(blade direction, character forward) changes from **-0.671** to **+0.671**. Character forward is `(sin(yaw),0,cos(yaw))` (+Z local), not the camera's -Z convention. Return from the light attack remains forward (+0.662). During the attack the blade follows the authored swing rather than being forcibly held forward.
- Grip origin error **0m** in idle, during `Attack1`, and on return. All **5 texture maps / 5 surfaces** remain present on the single HandR-attached weapon. No browser errors; shutdown leaves **0 resident assets / 0 ECS entities**.

Screenshots: `01-forward-idle.png`, `02-forward-attack.png`. Raw checks: `results.json`. Older samurai screenshots in `docs/rendering-optimization-verification/` predate this correction; the rendering-cost measurements there are unaffected by a model rotation.
