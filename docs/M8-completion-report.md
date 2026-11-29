# M8 — Performance, polish and production-readiness handoff

This narrative closes the M8 documentation handoff alongside the subsequent authorized M9 work. Evidence below is the **M8** snapshot, not a claim that M9 content was present then. M9 is documented separately.

## 1. Audit
`M8-audit.md` was written before runtime changes, covering core/render/world/terrain/physics/character/AI/living/RPG/UI/audio/assets/build. Baseline strict typecheck and 22 suites/73 tests passed.
## 2. Bottlenecks
Grass submitted shader-collapsed distant blades; calm AI ran unnecessarily; navigation repeated searches; UI replaced controls; clone disposal missed renderer instance ownership. Software render waits dominated wall time.
## 3. Implementations
Source-preserving grass compaction, cached chunk centers/NPC clips/records, route budgets/retry, calm distance cadence, hot-loop scratch/color reuse, ownership cleanup, persisted settings and UI/startup fixes.
## 4. Before/after
Baseline→M8 final triangles: Low hamlet 304445→270146, Low grassland 300709→267256, High hamlet 1052081→919691, High grassland 1049981→930938 (~11–12.6% less submitted). Calls unchanged 75/68/122/126. Boot single samples 2809→3082ms. FPS swings invalidate a speedup claim; ABBA rendered tests confirm lower triangles, not hardware frame-time gains.
## 5. Rendering
Immutable source matrices/colors, spatial grass cells, distance guard and threshold refresh preserve density, materials, one grass draw and authored samples. Source CPU copy overhead is explicit (~2.128MB at 28000 blades). No visual removal merely to claim FPS.
## 6. World
Cached chunk centers and existing terrain/collision retained; living activation remains independent of the resident basin shell. No new region or engine rewrite in M8.
## 7. Animation
Existing clip sharing/caches and near/medium/far animation scheduling; engaged combat remains immediate. Skeleton instance resources release independently from shared model geometry/materials. No fabricated final animation/art improvements.
## 8. Combat and AI
Calm idle/patrol distance cadence; engaged enemies use normal stepping. Scratch vectors reduce VFX allocations. Actual M7 real combat/dodge/damage/stats/heal regression rerun; gameplay domains retained.
## 9. Memory
Eight actual unload/re-entry cycles found a leak hidden by stable asset counts. Three r187 RenderObjects remained referenced until Object3D.dispose. Permanent clone hierarchy disposal fixed renderer/object retention without disposing shared source assets. Before: +~1.67MB combined forced-GC heap/cycle and +23040 renderer-accounted GPU bytes/cycle. After: constant renderer-accounted GPU bytes/backing storage, small residual JS warmup/drift. Full teardown zero assets/entities/canvases/listeners; audio contexts closed. Evidence retained, including the pre-fix report.
## 10. Assets
Nine original GLBs, 1949184 bytes, no whole-file duplicates/embedded model images. Existing Meshopt/KTX2 capability retained; no invented compression benefits or unacquired production art. Generated/procedural source provenance unchanged.
## 11. Visuals
Matching before/after screenshots retain scenery. Atmosphere color reuse, character portrait isolation and UI polish do not change the region's art direction. Production-quality asset/animation/weather/audio certification remains outside measured proof.
## 12. UI
Retained HUD/tracker identity, responsive compact layout, real-model isolated portrait, menu/input isolation and actual original-story regression. Screenshot evidence under M8-verification.
## 13. Settings
Validated persistent Low/Medium/High/Ultra, mute and actual internal resolution; URL preset override wins. Unsupported runtime AA changes are honestly startup-only, not a fake setting.
## 14. Mobile
PC keyboard/mouse primary. No Android port/touch scheme delivered. Browser/shader/memory/thermal and actual mobile GPU limits require target-device testing; M0 targets are planning, not guarantees.
## 15. Regressions
23 suites/85 tests passed at M8 handoff. Real M7 dev quest/combat/stats/equipment/heal/reload/idempotence/pause flow and production historical M6 save/inventory/calibration passed, errors[]. Settings/crowd/region/night/layout/streaming checks and renderer failure→reload / missing-character fallback exercised.
## 16. Build
Production 99 modules; typecheck/build pass; source maps profile-only. No major dependency or engine change. Large Rapier/Three payload remains documented, not hidden.
## 17. Files
Core/world/living/AI/render/VFX/asset/UI/settings adapters; `GrassInstanceBuffer`, `DistanceCadence`, `CharacterPreview`, `LoadingProgress`, `ClientSettings`, `tests/m8.test.ts`; profiling/ABBA/stability/startup/asset audit scripts and evidence.
## 18. Debt
Hardware GPU timestamps/FPS/VRAM, final production art/clips/audio, worker terrain jobs and extended human/device soaks remain unverified. Browser software queue warnings are recorded, not discarded or mislabeled proof of hardware speed.
## 19. Issues
Small residual JS heap drift is not zero-leak proof; stable resources plus eight cycles are bounded acceptance only. FPS/readiness claims must retain the software-browser limitation. Original M0 architectural aspirations are not all shipped systems.
## 20. Next milestone boundary
M8 stopped before world expansion. The user subsequently explicitly authorized M9; its separate report/catalogue identify new content and remaining production limits. No further phase is authorized by either report.
