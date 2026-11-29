# AR0XIA — M5 Completion Report

## 1. Milestone status

**M5 — Combat Engine, Player Attacks & Enemy AI**, version **0.5.0**, implemented on 2026-11-28. Automated checks pass. Browser visual/audio acceptance is pending; this is not a production-art or GPU-performance sign-off. Work stops at M5 for review.

## 2. Combat architecture

Added `src/gameplay/combat/` with typed combat/damage contracts, weapon data, shared health service, Rapier hit detection, targeting and player combat. Combat runs in the existing 60 Hz ECS; presentation receives typed events. Damage authority is not in animation callbacks, UI or visual mesh triangles.

## 3. Player attacks

Implemented a buffered three-stage light combo and a distinct heavy strike. Each move defines windup, active/recovery timing, lunge, cancel windows, damage, poise, knockback and hitstop. Tests verify all three stages, heavy damage/stagger, two-target cleave, per-swing deduplication and recovery to idle.

## 4. Weapon integration

The original **Astral Resonance Shortsword** is a clearly flagged temporary test weapon. `WeaponDefinition` separates tuning/model/socket offsets. A real GLB is attached to Wayfarer's `HandR` bone; other weapon categories are contracts, not implemented playable arsenals.

## 5. Hit detection and health

Dedicated Rapier capsule hurtboxes plus sphere/directional/height filtering drive melee. Only active attack windows invoke damage queries; each swing tracks processed entity IDs. Shared health supports HP, poise, grace, i-frames, shields, elemental resistances, friendly-fire rejection, regeneration and single defeat transitions. Shields/resistances are foundation data, not a completed RPG equipment system.

## 6. Dodge and player defeat

Camera-relative directional dodge has two charges, configured cooldowns and a 0.02–0.28s i-frame interval within a 0.38s dash. A real enemy melee query during dodge produces an evade event without HP loss. Stagger/knockback, defeat and `[R]` revive/reset are wired to character/animation overrides.

## 7. Enemy archetype and AI

Five Hollow Aether Constructs use a genuine 15-bone rig with seven clips. The nine required states are implemented and exercised: **idle, patrol, detect, alert, approach, attack, recover, staggered, defeated**. Features include 0.44s attack preparation, KCC pursuit/steering, spacing, aggro/leash limits and timed respawn. This is simple local AI, not navmesh pathfinding or squad intelligence.

## 8. Targeting and camera

Optional hard lock-on, Tab/N target cycling, soft melee assist, LOS filtering, death handoff/range release and lock-on camera framing are integrated. Keyboard bindings remain configurable; Shift sprint and F interaction are preserved. Real listener tests verify short unlocked RMB clicks versus long holds/drags and Tab default prevention. A discovered blur/reset edge case was fixed so stale RMB gestures do not toggle lock-on.

## 9. Combat world content

Added the **Sunbreeze Proving Ring**, centered at `(44, 2.35, -16.5)`, radius `15.5m`: flat terrain, vegetation/rock exclusions, batched stone ring and named diagnostic camera vista. Three constructs patrol the clearing; two more guard the Astral Citadel causeway and Helios ramp. Existing world landmarks remain intact in regression tests.

## 10. Feedback and HUD

Added TSL hit/telegraph flashes, pooled slash/ring/impact VFX, player HP/lag bar, two dodge pips, combo counter, diamond lock reticle, five projected enemy HP/poise/telegraph panels and twelve reusable floating damage/evade popups. Combat sound is gesture-unlocked procedural WebAudio, **not recorded foley**; final audio stems remain pending.

## 11. Original assets

| Asset | Size | Rig/animation |
| --- | ---: | --- |
| `ar0xia-wayfarer-prototype.glb` | 550,856 bytes | 20 bones; 14 clips, including seven added combat clips |
| `aether-astral-blade.glb` | 13,548 bytes | HandR-mounted test blade |
| `hollow-aether-construct.glb` | 135,860 bytes | 15 bones; seven clips |

All are original deterministic AR0XIA generator output. Run `npm run generate:assets`. Player/enemy visuals are prototypes, not final artist-authored character assets.

## 12. Verification results

Final checks completed successfully:

- `npm run typecheck`: zero TypeScript errors.
- `npm run test`: **19 suites / 47 tests passing** (40 prior tests + seven M5 tests).
- `npm run build`: successful production build, 66 modules transformed.
- Live Vite process listens on `0.0.0.0:5173`; preview-host HTML, transformed EngineApp/player combat modules and all three combat GLBs return HTTP 200.
- Real GLB integration requires non-fallback Wayfarer, combat clips, HandR socket and a skinned 15-bone enemy.
- Integration disposal leaves **zero AssetManager residents and zero accounted bytes**. This is tracked-resource verification, not a browser heap/GPU leak audit.

## 13. Headless performance evidence

Representative focused benchmark: High-preset world plus five **patrolling** enemies, 120 fixed/postUpdate steps:

| Metric | Measured |
| --- | ---: |
| Mean CPU step | 0.674 ms |
| p95 CPU step | 0.916 ms |
| Visible mesh batches / instanced batches / skinned meshes | 46 / 14 / 5 |
| Effective triangles | 674,456 |
| Rapier colliders | 904 |
| AssetManager residents / accounted bytes before teardown | 71 / 2,770,591 |

Fixture excludes player, renderer, HUD and audio. CPU timing varies by host; mesh batch counts exclude renderer passes/culling and are **not GPU draw-call measurements**. The separate integration scenario exercises actual player/enemy combat. Reproduce with the focused test command in the architecture document; telemetry prints as `M5_HEADLESS_WORLD_METRICS`.

## 14. How to test and remaining limits

Open the live preview, walk northeast to the ring, and use:

- **Left Mouse / J:** light combo; **E / K:** heavy.
- **Q / X:** directional dodge; **R:** revive/reset.
- **Short RMB / Middle Mouse / U:** lock-on; **Tab / N:** switch target.
- **WASD / Shift / Space / F:** movement, sprint, jump, interaction remain available.

No Chromium binary is installed, so browser-rendered visuals, audio quality, real WebGPU/WebGL2 parity, GPU timings, repeated browser teardown, camera/animation polish and device testing remain manual acceptance work. Mobile combat controls, final foley, production navigation and additional enemies/weapons/abilities are not claimed complete.

## 15. Documentation and handoff

Updated `README.md`, `CHANGELOG.md`, application title/configuration and package/lockfile version. Architecture, contracts, test commands, telemetry scope and manual checklist are in [M5 combat and enemy AI](architecture/M5-combat-and-enemy-ai.md). No commit, push, PR or next milestone was performed. **Stopped at M5 pending review.**
