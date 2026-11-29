# M9 completion report — The Waterline Territories

**Delivery status:** two new **playable prototype-content territories**, integrated with the existing game. Not final commercial region/art completion; not a claim that the M0 massive-world architecture is fully implemented. M9 ends here; no next phase started.

## 1. New regions created

**Nacreveil Highlands** and **Tidemark Frontier**, each 576×576m, join the unchanged inner Aurelia Basin. Combined finite footprint 995,328m² (~0.995km²), 3× the previous area. This is actual sampled/collidable world terrain, not disconnected scene mockups.

## 2. Region identities and geography

Nacreveil extends north across the river pass: raised cedar valleys, mist, rain-channel stone, evacuated frames, a small cascade and the Inverted Bell. Tidemark extends east through the relay road: coastal shelf/beach, alloy cabins, ring architecture, broken maintenance infrastructure, salt-canopy flora and the Lowtide Archive. Original lore links both through civilian water-warning records, not copied maps/stories/assets.

## 3. Fully playable versus architecturally prepared

Both additions have reachable settlements, quests that can be completed, persistent interactions and combat. **Neither is merely a region-data placeholder. Neither is final-art/production-complete.** Outer terrain is less authored/content-dense than the principal routes. Shelters are small cut-and-cover spaces, not fully streamed underground dungeons. No geography-expansion claim beyond the finite bounds in the architecture document.

## 4. New settlements

**Loomrest (−40,−435):** slate roofs, stone homes, stoops, ledger square, benches, lamps and cedar-road connections. **Driftglass Anchorage (440,28):** alloy cabins, listening court, salvage lighting, tide register and roads to array/shore. Five building shells and three scheduled residents per settlement. Houses are not explorable interiors or falsely interactive doors.

## 5. Major landmarks

The Inverted Bell (−48,−650) and Broken Meridian (650,−44) are tall, recognizable actual 3D structures. Six additional F locations include the sluice, two shelters/caches, two settlement records and grounding pylon. Old crossing, cascade, evacuated frames, broken viaduct and boss court provide physical environmental storytelling. See the [complete coordinate catalogue](M9-world-content-catalogue.md).

## 6. Original characters introduced

**Vesna, Keeper of Rain Names:** Loomrest's patient evacuation-record keeper, lilac/slate visual direction, two surveys and Warden briefing. **Ilyan, Salvage Listener:** former scavenger turned archivist, brass/marine design direction, coastal story and lamp request. Ruel, Cassi, Nen and Pella have original dialogue and local routines. Shared rigged civilian prototypes plus accessories are explicitly replaceable, not claimed bespoke finished models/voices.

## 7. New enemy archetypes

Reed Lancer: narrow long committed thrust. Cairn Keeper: slow heavy broad sweep. Shore Skimmer: short mobile dash/hydrofoil silhouette. Different health, poise, detection, approach speed, attack range, commitment and recovery—not just recolors. All three execute attacks in the actual production-browser test. Shared original prototype source rig/clips remain an asset-production limitation.

## 8. Elite and boss encounters

Breakwater Custodian elite at (672,−94): 390 HP, larger heavy mantle, alternating sweep/thrust. Flood Warden boss at (−20,−710): 650 HP/180 poise, large bell yoke, slam → sweep → thrust, red telegraphs/committed windows and punishable recovery through the existing combat engine. Real attacks/dodge/damage/defeat tested, no health/stat/damage cheats. Guaranteed one-time boss XP, quest reward and saved no-respawn state verified through unload/re-entry/full reload. Patterns are simple/modular; no fake cinematic phases or unacquired clips.

## 9. Regional quests

**The Names Below the Rain** (Vesna) and **A Shore That Listens** (Ilyan) are completed in actual dialogue/F gameplay and returned for rewards. Side quests: **Pages Above the Flood**, **Lights Without Lightning**, **Let the Bell Be Silent**. Stable objective IDs, real world markers, pre-accept discovery reconciliation, quest history and idempotent rewards reuse M7's services. Testing found/fixed an invalid reward item reference instead of marking a blocked quest complete.

## 10. Exploration activities

Recover two unique inventory records from Hushroot/Lowtide, open the three-channel sluice (physical gate rises and water appears), ground the breakwater key, align the meridian rings, and record regional lore. State reconstructs on streaming/reload. These are modest functional activities, not an unimplemented complex puzzle campaign or global hydraulic simulation.

## 11. World map updates

Y opens the actual L-shaped three-region atlas with exact bounds, names/recorded state, settlement positions, real paths, discovered landmarks, NPC positions, player, tracked quest marker and personal bearings. Region-focus buttons change framing, not player location. Journal layout/labels were adjusted after viewing real screenshots. No fabricated map coordinates or fake fast-travel control.

## 12. Streaming improvements

Existing registry now covers 243 cells; new terrain/collision/props/encounters genuinely mount/unmount. Nearest-first two-cell mounting, 210m load/280m release radii, shared instanced kits, source handle sharing and explicit disposal preserve the approved hybrid approach. Base basin shell remains resident. A real QA defect—enemies falling through unloaded cells—was fixed with collision-residency dormancy. Source loads now precede instance allocation and pending encounters cancel safely. No engine rewrite/worker/rebasing claim.

## 13. Asset sources and licenses

No new downloaded art, external integration, texture payload or dependency. New geometry, content, accessories and dialogue are original project-authored prototypes. Existing original character/construct/wildlife GLBs and clips are reused through replaceable manifests. Existing nine GLBs total 1,949,184 bytes in the M8 audit. Three/Rapier/Basis retain their own license obligations; no final recorded music/ambient/voice asset is claimed. [Catalogue provenance](M9-world-content-catalogue.md#asset-inventory--licenses).

## 14. Files created and modified

New runtime: `WorldRegions.ts`, `ExpansionContent.ts`, `ExpansionTerrain.ts`, `RegionalTerrainGeometry.ts`, `RegionalWorldSystem.ts`, `ai/enemy/RegionalEnemies.ts`. Tests/tooling: `tests/m9.test.ts`, `scripts/profile-m9.cjs`, `scripts/verify-m9-{browser,combat}.cjs`; evidence under `docs/M9-verification`.

Integrated edits: `EngineApp`, `EngineEvents`, `EnemySystem`/`EnemyTypes`, `PhysicsWorld`, `TerrainHeightfield`/`AnimeEnvironmentScene`, `RegionConfig`, living types/navigation/streaming/persistence/engine/actor resources, RPG content/dialogue/service/runtime/types/persistence, ambient audio prep/mixer, UI shell/interface/combat HUD/CSS. Updated M4 regression assertions to identify the original seven basin entries rather than reject legitimate new entries. Production legacy-save verifier checks all historical identities plus eight additions. Version 0.9.0 metadata/README/changelog/docs updated. Existing untracked project files retained; no commit/push/PR requested or performed.

## 15. Performance measurements

Measured baseline before M9 edits; Low/High real browser fixtures and resource counters after. Expanded boot single sample 3277ms vs baseline 2924ms, not a statistically established regression/speedup. New Low scenes 160–232 calls/~95.9k–269.8k triangles; High 341–472/~213.3k–698.5k. GPU timestamps/hardware FPS unavailable. Actual boundary walk observed **17.5ms maximum cell-mount batch**—a remaining production hitch risk, not a 3ms hard-budget success. Cold safety-ring restoration ~200–240ms is a boot/tooling path. Full [raw-backed performance/QA report](M9-performance-and-QA.md) includes unfavorable samples and CPU/heap limitations.

## 16. Actual testing results

Strict typecheck; **24 suites/93 tests pass**; 105-module production build succeeds with no shipped source maps. Actual dev and production browser tours, F dialogue, all five new quest completions across content/combat harnesses, three archetype attacks, boss patterns/defeat, elite defeat, map, weather/night and original M7 story/stat/menu regression pass. Northern/eastern boundaries crossed using W/D while grounded. Tour/encounter positioning elsewhere uses explicit navigation teleports, not a claim of a fully human traversed map. errors[]; software-driver warnings retained. Screenshot/JSON index: [verification README](M9-verification/README.md).

## 17. Persistence verification

Reload in an extension retains position, two story/two request completions, unique cache/discovery/region state. Boss completion/claim survives return and full reload; no boss respawn. Historical M6 fixture restores original 24 actors and merges eight new defaults. RPG schema 1 migrates to 2 with actual world-bound validation; living schema 1 remains readable. Eight region unload/re-entry cycles return to fixed asset/listener/renderer baselines. Full shutdown returns all tracked assets/entities to zero, including a pending-source cancellation case. Small JS warmup/drift remains; not an hours-long leak-freedom certificate.

## 18. Remaining issues

Measured occasional cell-mount spikes above 16.7ms; no preemptible/worker geometry pipeline. Basin shell remains resident, new horizon/LOD fades are basic, perimeter density and terrain/structure contact need human art QA. Prototype enemy/civilian models and timing-matched reused clips are not finished animation production. No hardware WebGPU/mobile/thermal/VRAM certification, long human soak or final audio listening review. See [known issues](known-issues.md). No critical console/asset error in the exercised flows is left knowingly unresolved.

## 19. Remaining content requirements

Production biome/architecture kits and richer hand-placed encounters; differentiated final NPC/creature/enemy/boss art and clips; refined coast/waterline/vegetation/interior detail; deeper environmental puzzle choreography; authored cave/dungeon streaming only if approved; recorded/original licensed ambience. Existing streets/building shells do not imply full interior/city systems. This delivery establishes an extensible playable slice, not a full commercial world's content volume.

## 20. Recommended next direction / stop

First review the playable prototype and measured limits. An approved next phase should prioritize profiling/preemptible cell construction on target hardware, authored art/density/contact polish and a longer end-to-end content playtest before further map growth. Keep stable content IDs and existing system ports. **M9 work stops here. No multiplayer, online services, monetization/gacha, infinite generation, cinematic campaign or next-phase implementation was started. Explicit approval is required to continue.**
