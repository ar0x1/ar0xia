# M9 performance and verification evidence

## Method and limits

Actual Chromium / SwiftShader WebGL2, 960×600 CSS/DPR1 for profiling; 1280×800 for gameplay verification. PC hardware, hardware WebGPU, mobile and GPU timestamps **not measured**. Native RAF can report either throttled software work or 60Hz callback delivery; FPS is observation, not proof that GPU execution met a frame budget. No marketing speedup claim.

`profile-m8.cjs` ran before M9 edits with M8_LABEL=m9-baseline. `profile-m9.cjs` repeats Low/High basin fixtures and adds four new-area fixtures, warms simulation and records 24 RAF intervals, per-system JS call totals, render submission time, calls/triangles, objects/mixers, resource timing, geometry attributes, heap and renderer estimates. JSON contains raw values, not only favorable summaries.

Baseline boot 2924ms; expanded boot 3277ms. These are single software-browser observations, not statistically established load-time differences. New regions are unloaded at initial basin spawn.

## Rendered fixtures

| Preset | Fixture | Calls | Triangles | RAF mean ms | Observed FPS | Extension cells | CPU geometry attribute/index bytes |
|---|---|---:|---:|---:|---:|---:|---:|
| low | hamlet | 75 | 270,384 | 361.10 | 2.77 | 0 | 3,430,600 |
| low | grassland | 68 | 267,512 | 102.77 | 9.73 | 0 | 3,430,600 |
| low | loomrest | 232 | 97,087 | 98.61 | 10.14 | 31 | 4,042,900 |
| low | bell | 170 | 95,861 | 16.67 | 60.00 | 42 | 4,250,272 |
| low | driftglass | 172 | 269,765 | 118.05 | 8.47 | 31 | 4,040,644 |
| low | meridian | 160 | 123,603 | 118.05 | 8.47 | 42 | 4,248,016 |
| high | hamlet | 138 | 956,507 | 399.98 | 2.50 | 0 | 4,938,184 |
| high | grassland | 134 | 948,926 | 93.05 | 10.75 | 0 | 4,938,184 |
| high | loomrest | 472 | 471,995 | 203.46 | 4.91 | 31 | 5,550,484 |
| high | bell | 384 | 213,321 | 16.67 | 60.00 | 42 | 5,757,856 |
| high | driftglass | 377 | 698,459 | 51.39 | 19.46 | 31 | 5,548,228 |
| high | meridian | 341 | 288,733 | 18.05 | 55.39 | 42 | 5,755,600 |

Pre-M9 basin counters: Low hamlet 75 / 270146 triangles, Low grassland 68 / 267256; High hamlet 122 / 919691, High grassland 126 / 930938. The expanded Low fixtures retain call counts with a small grass/path submission difference. The High fixtures are visited after regional traversal, unlike the baseline sequence: existing 12s living-visual release grace/retained shadow casters means they are **not a strict steady-state AB comparison**. We do not conceal the higher calls or attribute timing differences to a speedup. Base geometry/texture assets and inner region remain intact. Extension content is bounded, not free.

## Streaming / simulation observations

Production on-foot tests hold W from (24,−248) and D from (248,−44), 1000 fixed ticks each; end positions (21.09,−338.46) and (342.30,−44.00), both grounded. These crossings do not teleport across the boundary. Content-tour positioning uses ports/diagnostic teleports explicitly and is not a claim of a continuous human playthrough.

- Actual crossing maximum budgeted mount batch: 17.20ms. The nominal 3ms check is between cells, not a hard preemptive budget. This exceeds a 60FPS frame and is remaining optimization work; no flawless-frame-time certification.
- Largest safety-ring restoration in the content profiler: 240.00ms; crossing fixture initial safety restore 168.60ms. Save restoration happens while boot is still initializing; not an ordinary walking-frame cost.
- New region fixtures retain 31–42 cells due hysteresis. At basin center: 0 extension cells, 0 encounter groups. Original basin shell remains resident intentionally.
- Existing living tiers/navigation budget/source sharing remain authoritative. New archetypes use the existing AI/state/hit-window system. Dormant boss before approaching: Y=31.05 at ground 31, invisible, rather than falling through unloaded terrain.
- No reliable GPU execution timestamps. Render submission/system means are JS CPU observations only; raw totals/call counts are in expanded.json. Workers/geometry-job preemption and a bespoke horizon LOD are not delivered by this milestone.

## Eight production unload/re-entry cycles

Each cycle visits both new regions, returns to the basin, advances the existing living visual grace, requests GC where the browser exposes it, and renders. Returned resources:

| Cycle | Asset records | Accounted asset bytes | Renderer-accounted GPU bytes | Event listeners | Used JS heap bytes |
|---|---:|---:|---:|---:|---:|
| 0 | 89 | 3,135,567 | 16,980,196 | 38 | 64,861,005 |
| 1 | 89 | 3,135,567 | 16,980,196 | 38 | 42,822,341 |
| 2 | 89 | 3,135,567 | 16,980,196 | 38 | 42,304,925 |
| 3 | 89 | 3,135,567 | 16,980,196 | 38 | 42,289,341 |
| 4 | 89 | 3,135,567 | 16,980,196 | 38 | 42,318,817 |
| 5 | 89 | 3,135,567 | 16,980,196 | 38 | 42,427,709 |
| 6 | 89 | 3,135,567 | 16,980,196 | 38 | 42,436,393 |
| 7 | 89 | 3,135,567 | 16,980,196 | 38 | 42,518,877 |

Renderer GPU bytes are bookkeeping estimates, **not physical VRAM measurements**. Resource/listener counts return to a fixed baseline. JS heap shows initial collection/warmup, then small residual drift; eight cycles are not an hours-long leak-freedom proof. Full shutdown: 0 resident/in-flight assets/bytes/entities, 944 loaded = disposed. Immediate shutdown during pending regional source initialization also returns all assets to zero. No page/console errors in browser.json or combat.json.

## Functional evidence (production + dev)

- Both region stories and two request side quests completed through real F interactions and UI dialogue, then saved/reloaded at an extension position.
- Sluice channels/gate and grounding key change rendered state; unique cache items persist. Atlas shows real world bounds/positions, region focus and recorded state.
- All three new ordinary archetypes execute their distinct attacks in the production browser. Boss executes its three patterns, takes real heavy-attack damage, can damage the player, responds to existing dodge input, and is defeated. Elite is defeated. No health/stat/damage writes in the harness; navigation positioning isolates encounters.
- Boss side quest completes, one-time claims survive unloading/re-entry and a full navigation reload; boss does not respawn.
- Regional atmosphere: clear baseline haze 0.0029, highland 0.00522, coast 0.003364; measured canopy-wind uniforms 0.197/0.2146/0.263. Central rain target reaches ~0.389 rain at 22:00; actual night/rain capture included. Existing synthesized ambience gain snapshots confirm regional mix changes. Not a listening-quality certification.
- Existing M7 original story, real combat/stats/heal/reload/reward-idempotence/pause/menu flow rerun: errors[]. Historical M6 production save restores all original 24 actor IDs plus 8 additions. Production dev bridge/control panel absent; calibration scene runs.
- Strict typecheck; **24 suites / 93 tests pass**. Production build: 105 transformed modules, no shipped source maps. Application JS ~374.81kB (116.09kB gzip), Three ~1011.54kB (284.17kB gzip), Rapier ~4614.56kB (1643.82kB gzip). Build output remains ignored.

## Reproduction

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run dev -- --host 0.0.0.0
# Optional Playwright tooling lives separately, not in game dependencies:
AR0XIA_BROWSER_TOOLS=/path/to/browser-tools node scripts/profile-m9.cjs
AR0XIA_BROWSER_TOOLS=/path/to/browser-tools node scripts/verify-m9-browser.cjs
AR0XIA_BROWSER_TOOLS=/path/to/browser-tools node scripts/verify-m9-combat.cjs
# Set M9_URL to the production preview URL to rerun the same content checks there.
```

Tools expect Playwright plus @sparticuz/chromium when using this sandbox's serverless binary; shared-library setup (`LD_LIBRARY_PATH=/tmp/al2023/lib`) is sandbox-specific, not a user runtime dependency. M7 scripts also accept AR0XIA_SERVERLESS_CHROMIUM, AR0XIA_VERIFICATION_DIR, M7_PRODUCTION_URL. The performance harness uses the dev positioning bridge intentionally; the content/combat harnesses work against production.

Untested: real hardware FPS/VRAM/WebGPU, mobile/touch/thermal behavior, long human visual traversal of every perimeter, hours-long soak, final audio/animation/art quality, production hosting/network variability. Counter-based and software-browser acceptance does not replace those gates.
