# M9 verification index

Actual game renders, not generated/promotional artwork. Current `browser.json` and `combat.json` were produced against the **0.9.0 production preview**; dev runs also passed. Original quest dev regression and historical-save production checks are under `regression/`.

## Evidence
- `m9-baseline.json` + four captures: pre-M9 actual game baseline.
- `expanded.json` + twelve `expanded-{low,high}-*.png`: measured new-world/basin fixtures; [interpretation and limitations](../M9-performance-and-QA.md).
- `browser.json`: two regional stories/two request side quests, six location tours, F dialogue/world interactions, mechanism changes, caches, map, clear regional atmosphere and central night/rain, extension save/reload, eight load/unload cycles, teardown and pending-source shutdown.
- `combat.json`: actual grounded W/D boundary crossings, dormant-enemy safety, all three boss patterns, real keyboard damage/dodge/defeat, boss side quest/reward and no-respawn persistence, coastal elite defeat, ordinary lancer/keeper/skimmer attack behavior.
- `loomrest.png`, `driftglass.png`, `bell.png`, `meridian.png`, `hushroot.png`, `archive.png`: rendered prototype content; high overview screenshots are not proof of final art or large underground dungeons.
- `boss-encounter.png`: real in-game prototype boss encounter and existing combat HUD.
- `world-map.png`: real coordinate-based region atlas and recorded states.
- `coastal-night-rain.png`: actual centralized night/rain presentation in the new coastal settlement.
- `regression/browser-results.json`: original M7 story, stats/combat/healing/equipment/reload/idempotence/menu regression, errors[].
- `regression/production-results.json`: original historical M6 fixture restored with 32 actor identities (all old 24 + new 8), inventory works, debug bridge/controls absent, calibration running, errors[].

## Commands used

```sh
npm run typecheck
npm test
npm run build
# Development server / production preview bind 0.0.0.0 and accept the Arena proxy.
npm run dev
npm run preview -- --port 4174

# Browser tooling is optional and outside game dependencies.
LD_LIBRARY_PATH=/tmp/al2023/lib AR0XIA_BROWSER_TOOLS=/tmp/ar0xia-browser node scripts/profile-m9.cjs
LD_LIBRARY_PATH=/tmp/al2023/lib M9_URL='http://127.0.0.1:4174/?backend=webgl2&preset=low&debug=0' node scripts/verify-m9-browser.cjs
LD_LIBRARY_PATH=/tmp/al2023/lib M9_URL='http://127.0.0.1:4174/?backend=webgl2&preset=low&debug=0' node scripts/verify-m9-combat.cjs
LD_LIBRARY_PATH=/tmp/al2023/lib AR0XIA_BROWSER_TOOLS=/tmp/ar0xia-browser AR0XIA_SERVERLESS_CHROMIUM=1 AR0XIA_VERIFICATION_DIR=docs/M9-verification/regression node scripts/verify-m7-browser.cjs
LD_LIBRARY_PATH=/tmp/al2023/lib AR0XIA_BROWSER_TOOLS=/tmp/ar0xia-browser AR0XIA_SERVERLESS_CHROMIUM=1 M7_PRODUCTION_URL=http://127.0.0.1:4174 AR0XIA_VERIFICATION_DIR=docs/M9-verification/regression node scripts/verify-m7-production.cjs
```

The 127.0.0.1 URLs above are sandbox-local test driver destinations, **not browser-facing app service URLs**. The actual game uses relative asset URLs and is served through the Arena live preview. Local desktop test setups need their own Playwright executable/library configuration, not the sandbox `/tmp` paths.

No real GPU/device/mobile/browser-matrix/hour-soak or final audio/art certification. Tour/encounter navigation uses explicit positioning; boundary tests use actual movement. See remaining gates before interpreting 'pass' as commercial production readiness.
