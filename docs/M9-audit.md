# M9 pre-implementation inspection / baseline

Reviewed M0 world architecture/performance strategy, M4 region/terrain/flora/landmarks, M5 enemy/combat/hit detection, M6 streaming/navigation/routines/weather/events/save, M7 journal/dialogue/inventory/map/save, M8 audit and real browser stability evidence. Source tree and build/dependencies inspected. No replacement engine or region-01 rebuild justified.

Actual baseline: `M9-verification/m9-baseline.json`, from `M8_LABEL=m9-baseline node scripts/profile-m8.cjs` before M9 runtime edits. WebGL2 SwiftShader 960x600; Low hamlet 75 calls/270146 triangles, Low grassland 68/267256; High hamlet 122/919691, High grassland 126/930938. Software FPS 2.73/28.80/2.83/2.82 varies wildly; NOT a hardware target or usable speedup denominator. Strict typecheck, 23 suites/85 tests and production build passed before M9. M7 dev and production regressions passed, errors[].

M8 follow-through: streamed clone leak was fixed with Three r187 Object3D.dispose (shared source assets preserved). Eight cycles now constant renderer-accounted GPU bytes and ~30.64MB backing storage vs pre-fix +1.67MB combined heap/cycle. Small remaining JS warmup drift is not zero-leak proof. Source results retained in M8-verification. M8 final narrative documentation was unfinished at M9 authorization; do not rewrite history to imply hardware certification.

## Constraints / treatment
- Resident 576m terrain, 224-cell Rapier mesh; outer rim and horizon skirt block extension. Preserve inner region, open two narrow graded corridors, keep skirt below new terrain where it overlaps.
- WorldStreaming's 81 basin records are living activation metadata, not terrain streaming. Extend that registry; add bounded 64m terrain mounting, shared materials/instanced foliage and deterministic unload. Keep base resident explicitly, not falsely claim full-world unloading.
- LocalNavigation and both saves clamp to ±280/288. Expand bounds with versioned backward-compatible RPG validation and broader living validation. Never silently teleport persisted extension positions back to basin.
- EnemySystem already supports configurable spawns and timed telegraphs. Reuse per active region; independent materials/source handles must release on region unload. Boss uses a small deterministic pattern sequence through the same melee hit windows, not a parallel combat engine.
- RPG quests are pure data/event-fed; register complete objectives/rewards/dialogue. Discoveries and claimed reward keys persist unique activities/boss defeats. No fake journal completion.
- Map currently basin-only. Expand to exact region bounds and allow region-focused navigation while retaining player/quest/NPC/discovery layers.
- Budget: distant extension chunks/physics/enemies zero; near terrain 64m chunks with fixed seam sampling, mounting budget; no additional texture payload. Existing shader/SwiftShader timing unstable, profile counters and mount costs, not invented GPU time.
- M0 2048m regions/workers/rebasing are aspirational design, NOT implemented runtime. Deliver finite authored 576m region additions (<1km coordinates), not 'massive world complete'. Final production art, underground portal streaming and hardware GPU profiling remain content/engineering debt.
