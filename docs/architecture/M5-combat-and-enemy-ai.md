# M5 — Combat Engine, Player Attacks & Enemy AI

Version: `0.5.0` · Date: 2026-11-28 · Status: implementation and automated verification complete; browser visual/audio acceptance pending.

## 1. Scope and integration

M5 adds a reusable melee combat foundation to Region 01 without introducing quests, inventory, networking, character switching, or a general skill system. The M1 calibration scene and M2–M4 environment, exploration, locomotion and camera remain available. `EngineApp` creates combat systems only for the playable environment and owns their teardown. No new runtime dependencies are required.

## 2. Module boundaries

| Module | Responsibility |
| --- | --- |
| `src/gameplay/combat/CombatTypes.ts` | Attack, dodge, faction, damage, combatant ECS and future ability contracts |
| `WeaponTypes.ts` | Data-driven moves, weapon categories, test shortsword and bone socket attachment |
| `HealthComponent.ts` | Shared player/enemy health, grace, i-frames, shields, resistances, poise, defeat, regeneration |
| `HitDetectionService.ts` | Rapier sphere broadphase, directional/vertical/faction filtering, swing deduplication, reaction callback |
| `PlayerCombatSystem.ts` | Buffered attacks, cancel rules, dodge charges, hit reactions, death/revive and telemetry |
| `TargetingSystem.ts` | Soft assist, optional lock-on, target cycling, LOS, range/death release and camera target |
| `src/ai/enemy/EnemyTypes.ts` | Archetype tuning and regional spawn placements |
| `src/ai/enemy/EnemySystem.ts` | Kinematic movement, nine-state FSM, animation, HUD snapshots and instance cleanup |
| `src/vfx/CombatVfxSystem.ts` | Preallocated GPU slash/ring/impact effects |
| `src/audio/CombatAudioService.ts` | Gesture-unlocked procedural WebAudio combat cues |
| `src/ui/CombatHud.ts` | Player/enemy bars, lock-on reticle, combo and floating damage pools |

## 3. Timing and event flow

Authoritative movement/damage is fixed-step at 60 Hz. Priority order: player combat `8` → character controller `10` → enemies `14` → Rapier `20`. Rendering uses interpolation: character visual sync, enemy visual sync (`18`), targeting (`25`), camera and VFX. Input is captured through the existing `InputManager` snapshot.

Combat publishes typed `combat:attack-started`, `combat:damage-dealt`, `combat:attack-evaded`, `combat:dodge-triggered`, `combat:entity-defeated`, `combat:health-changed`, `combat:target-changed`, and `combat:combo-updated` events. VFX, sound and HUD consume these rather than owning damage decisions. Animation clip overrides are presentation; move time and active windows are gameplay data, not mesh collision or browser animation callbacks.

## 4. Weapon and attack data

`AETHER_ASTRAL_BLADE_WEAPON` is a temporary sword archetype, explicitly `isTemporaryTestWeapon: true`. Base power is 28. `WeaponDefinition` separates model/socket offsets from attack tuning; categories include swords, greatswords, dual blades, spears, ranged weapons, catalysts and construct glaives. Only the test sword has playable moves in M5.

| Move | Total seconds | Active window seconds | Damage multiplier |
| --- | --- | --- | --- |
| Light I | 0.44 | 0.11–0.25 | 1.00 |
| Light II | 0.46 | 0.11–0.26 | 1.18 |
| Light III | 0.62 | 0.18–0.36 | 1.55 |
| Heavy | 0.78 | 0.27–0.44 | 1.92 |
| Enemy glaive | 0.98 | 0.44–0.62 | 1.00 (enemy base power 22) |

Each move carries combo-ready/end, dodge/movement cancel, lunge timing, hitbox radius/offset/arc, max targets, element, poise damage, knockback and hitstop parameters. Finisher cooldown is weapon data. Buffered attacks advance the three-stage chain; recovery restores ordinary locomotion. Hitstop slows the attacker action timer slightly; it does not pause the entire simulation.

## 5. Damage and hurtboxes

Rapier character capsules register entity IDs as hurtboxes using dedicated collision masks. Active attack code alone invokes `evaluateActiveMeleeWindow`; the service assumes its caller has validated the timing window. Windup/recovery do not query for damage.

Sphere intersections produce candidates, then reject the attacker, allies, defeated/untargetable entities, unreachable vertical offsets and entities outside the directional arc. Each swing has a fresh ID and `Set<EntityId>`: a target cannot be processed repeatedly over adjacent active frames. Multi-target cleaves are capped by move data. This is authored melee volume detection, **not continuous swept-blade collision or triangle collision**.

`HealthSystemService` rejects invalid/dead/friendly targets, checks dodge i-frames then post-hit grace, applies clamped resistance, absorbs shields, reduces HP and poise, and reports stagger/defeat. Defeat marks targets untargetable and emits one defeat transition. Shields/resistances are foundation fields, not an equipment/stat progression system.

## 6. Dodge, hit reaction and revive

Wayfarer starts at 120 HP. Directional dodge uses camera-relative input, falling back to facing when stationary. Default dash duration is 0.38 seconds, speed decays from 11.4 to 4.2 m/s, and i-frames run from 0.02 through 0.28 seconds. Two charges, 0.55-second single-dash cooldown and 0.85-second chain recovery prevent indefinite spam. Enemy hits during active i-frames emit `combat:attack-evaded` without HP loss. Knockback/stagger and death use controller/animation overrides; `[R]` clears combat state and revives at the established spawn pad.

## 7. Input and targeting

| Action | PC binding |
| --- | --- |
| Light attack | Left mouse / J |
| Heavy | E / K |
| Dodge | Q / X |
| Lock-on | Short right click / middle click / U |
| Cycle target | Tab / N |
| Revive/reset | R |

Bindings are centralized and configurable. Shift remains sprint; F remains exploration interaction. Tab prevents browser focus traversal during game input. Unlocked RMB is deferred until release: under 250 ms and under 7 pixels of accumulated drag toggles lock-on; longer holds/drags only orbit. Blur/reset clears pending mouse gestures. Pointer-locked RMB acts immediately. Left click can both request pointer lock and attack; J is the keyboard-only alternative.

Targeting acquisition is 16.5m, maintenance 21m and soft melee assistance 5.2m. Living enemy candidates support optional hard lock, Tab cycling and automatic handoff/release after death or range loss. Camera lock framing is passed through `ThirdPersonCameraSystem`; free diagnostic camera remains separate. Mobile combat bindings are not implemented by this milestone.

## 8. Enemy AI

The Hollow Aether Construct is a temporary original rigged prototype (`isTemporaryPrototypeModel: true`), 170 HP / 54 poise, with a 15-bone skeleton and integrated arm-glaive. Required states:

1. `idle`: pause and look for a player.
2. `patrol`: follow configured anchor-relative offsets.
3. `detect`: short recognition delay (0.28s).
4. `alert`: readable alert animation (0.38s).
5. `approach`: KCC pursuit, turn-to-face, combat spacing and simple obstacle steering.
6. `attack`: 0.44s preparation before the active glaive window; animation/emissive/UI telegraph.
7. `recover`: 0.48s recovery and cooldown gating (attack cooldown 1.5s).
8. `staggered`: interrupt on poise break/heavy impact, 0.46s stagger.
9. `defeated`: untargetable collapsed pose, then respawn after 14s at anchor.

Detection is 13.5m; lose-aggro range is 22m; anchor leash is 26.5m; melee entry range is 2.35m. Leaving combat returns enemies to patrol; no navmesh, behavior tree, squad coordination or ranged intelligence is claimed. KCC steering can require future production navigation work in dense world geometry.

## 9. Arena and regional encounters

**Sunbreeze Proving Ring** centers at `(44, 2.35, -16.5)` with radius 15.5m in the grasslands, northeast of spawn. Terrain is flattened, vegetation/rocks excluded, and stone ring geometry merged into the existing landmark material batches. A named scenic camera vista is appended, preserving prior vista order.

Three constructs patrol the ring. A fourth guards the Astral Citadel causeway (`-43.5, -28` in X/Z); a fifth guards the Helios ramp (`93, -29`). All spawn placements are data in `DEFAULT_REGION_01_ENEMY_SPAWNS`. The diagnostic vista moves the camera, not the character.

## 10. Asset provenance

All added/updated models are original deterministic generator output; no external character, franchise or marketplace assets are bundled.

| File | Bytes | Content |
| --- | ---: | --- |
| `ar0xia-wayfarer-prototype.glb` | 550,856 | 20-bone playable rig, now 14 skeletal clips (7 locomotion + Attack1/2/3, HeavyAttack, Dodge, HitReact, Defeat) |
| `aether-astral-blade.glb` | 13,548 | Temporary original sword, mounted under `HandR` using `WeaponVisualAttachment` |
| `hollow-aether-construct.glb` | 135,860 | 15-bone construct with 7 clips |

Regenerate with `npm run generate:assets`; M3 generator produces Wayfarer and M5 generator produces weapon/enemy. `EnvironmentAssetPipeline` and the ref-counted `AssetManager` own source assets. `SkeletonUtils.clone` creates separate skinned instances. Procedural fallbacks are defensive loading behavior, not a claim that final production art is complete.

## 11. Feedback and lifecycle

TSL character material includes a per-instance emissive uniform for hit flashes and enemy attack preparation. VFX uses preallocated slash/ring/impact geometry and an instanced particle pool (up to three active effect batches). HUD preallocates five enemy panels and twelve damage/evade popups, with player HP/lag, two dodge pips, combo counter, projected enemy HP/poise/telegraph bars and diamond target reticle.

Combat sound uses gesture-unlocked WebAudio oscillator sweeps for attack/impact/dodge/evade/defeat. **No recorded OGG/WAV foley stems are bundled.** Environment ambience stems remain pending as documented in M4. Unsupported audio environments no-op safely.

`EngineApp` tears down HUD/audio subscriptions, VFX, enemies, blade attachment, rig/controller, physics and asset pipeline. Tests assert `AssetManager.residentCount === 0` and `accountedBytes === 0` after disposal. This proves tracked-asset teardown, not an instrumented browser heap/GPU leak audit.

## 12. Automated verification

Run:

```sh
npm run typecheck
npm run test
npm run build
# Focused M5 logic + reproducible headless scene/CPU telemetry:
npx vitest run tests/gameplay/M5CombatAndHitWindows.test.ts tests/ai/M5EnemyAIAndWorldCombat.integration.test.ts
```

M5 adds seven tests across two files (total 19 suites / 47 tests):

- Configurable combat mappings while preserving movement/interact bindings.
- Actual event-listener RMB click/drag/long-hold/blur handling and Tab prevention.
- Shield/resistance ordering, grace and friendly-fire rejection, single defeat emission.
- Three-stage buffered combo, zero early windup damage, per-swing deduplication, two-target cleave, heavy impact and clean recovery.
- Directional dodge i-frame evasion against a real Rapier melee query, two-charge spam limit, defeat and revive.
- Real GLB parsing: non-fallback Wayfarer combat clips, HandR attachment and 15-bone construct; all nine AI states, enemy hits after telegraph, lock/cycle/handoff/range release, aggro escape and tracked teardown.
- Full High world initialization, five regional enemies, CPU step budget and tracked teardown.

Fallback rig warnings in the two offline gameplay tests are expected; the separate integration test explicitly requires real GLBs and no Wayfarer fallback.

## 13. Headless telemetry

Representative focused run in this sandbox (120 fixed+postUpdate steps, High world + five patrolling enemies):

| Metric | Result |
| --- | ---: |
| Mean CPU simulation/animation step | 0.674 ms |
| p95 step | 0.916 ms |
| Visible mesh batches | 46 |
| Instanced batches (included above) | 14 |
| Skinned meshes (included above) | 5 |
| Effective geometry triangles | 674,456 |
| Rapier colliders | 904 |
| AssetManager residents / accounted bytes before teardown | 71 / 2,770,591 |
| Residents / accounted bytes after teardown | 0 / 0 |

This fixture intentionally has no playable character, renderer, HUD or audio, and enemies patrol rather than fight a player. The other integration test exercises actual player/enemy combat. Timing varies by host and is not FPS. Scene graph batch estimates omit shadow passes, renderer culling/material grouping and GPU costs, and therefore **are not measured renderer draw calls**. The test prints `M5_HEADLESS_WORLD_METRICS` and enforces mean <4.5ms as a coarse regression guard, not a cross-device guarantee.

## 14. Manual browser acceptance checklist

The Vite server binds `0.0.0.0:5173`, allows preview hosts and serves HTML/assets successfully. No Chromium binary is installed; an actual browser-rendered playtest was not performed here.

- Check WebGPU and `?backend=webgl2` shader parity, sword alignment, clip blending, camera lock framing, and UI projection on a GPU-capable browser.
- Play through all three light stages, heavy/stagger, dodge timing, charge regeneration, enemy telegraphs, death/respawn and `[R]` revive.
- Check all five regional encounters, obstructions/LOS, patrol return, walls/slopes and camera occlusion.
- Verify gesture-unlocked sound, mute/lifecycle behavior, visual hit feedback and accessibility/readability.
- Measure real render calls, GPU frame time and browser memory after repeated boots/teardown, including low/ultra presets and resize.
- Recheck M1 calibration, movement course, landmarks/F interaction and mobile layout. Mobile combat controls remain future work.

## 15. Extension boundary and stop point

Weapon/move/archetype data, ability interfaces, health service, bone sockets and combat events are the intended extension surfaces. Future production work can add authored models/foley, more weapons/enemies, navigation, ranged attacks and abilities without moving damage authority into visuals/UI. These are not implemented features. M5 stops here pending user review; do not advance to the next milestone automatically.


## M9 integration note (current runtime)

M9 reuses EnemySystem/health/hit detection/dodge/targeting for three distinct configurable prototype archetypes, an elite and the Flood Warden deterministic pattern list. Collision-residency dormancy and source-before-instance cancellation protect streaming. Actual combat/defeat persistence evidence is in M9 verification.

See [connected region/content architecture](M9-connected-regions.md), [complete world catalogue](../M9-world-content-catalogue.md), [M8 report](../M8-completion-report.md) and [M9 evidence/limits](../M9-performance-and-QA.md). Historical milestone counts above describe their original delivery, not an instruction to remove later content.
