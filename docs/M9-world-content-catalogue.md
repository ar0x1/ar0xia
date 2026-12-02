# AR0XIA world content catalogue — M9

All coordinates are actual world X/Z metres, not fabricated map positions. Both new territories contain playable quests/encounters/interactions. **Playable prototype does not mean final production art or a fully populated commercial region.** Every decorative location below is labeled separately from F-interactive content.

## Regions and settlements

| Region | Identity | Settlement | Location and inhabitants |
|---|---|---|---|
| Aurelia Resonance Basin (existing) | Seven-zone river basin, Star-Singer stone and later Helios technology | Windchime Hamlet | 76,104; Mira, Oren, Lumi, Tavi, Sena; Elio at the crossroads |
| Nacreveil Highlands (new) | Elevated cedar valleys, pale rain-channel stone, misty slopes, evacuated houses and the Inverted Bell | Loomrest | −40,−435; five slate-roof stone houses, window lights, raised stoops, public ledger, benches, connected north/west paths; Vesna, Ruel, Cassi |
| Tidemark Frontier (new) | Coastal shelf/beach, broad salt-canopy plants, alloy cabins and broken elevated infrastructure | Driftglass Anchorage | 440,28; five alloy cabins, public listening court, lamps, salvage props, connected array/lowtide roads; Ilyan, Nen, Pella |

Each new region is 576×576m. Walk north through X=24,Z=−288 or east through X=288,Z=−44; use Y to focus a region or set bearings. No arbitrary region-selection teleport or disconnected scene swap.

## Interactive landmarks / activities

| Stable ID | Location | Physical representation / functional result |
|---|---|---|
| landmark-sunbreeze-stele | 13.5,4.2 | Existing crossroads stele, attunement/lore |
| landmark-astral-altar | −54,−36 | Existing sanctuary tablet |
| landmark-whisperwood-shrine | −132,92 | Existing spirit-blossom shrine |
| landmark-crownpeak-cairn | −95,−146 | Existing summit overlook |
| landmark-silverveil-crest | 24.5,−132 | Existing waterfall overlook |
| landmark-helios-terminal | 109,−42 | Existing relay console and Unsent Seed story interaction |
| landmark-windchime-well | 76,104 | Existing belfry/well interaction |
| nacre-ledger | −46,−435 | Loomrest's evacuation ledger; rain-names objective, discovery/reward |
| nacre-sluice | 48,−542 | Three stone channels; F lifts the physical gate and reveals water channels; saved/open on re-entry |
| nacre-cave | −118,−586 | Hushroot walk-in shelter, depressed floor/solid roof; F recovers unique **Dry pages of Loomrest** inventory collectible; persistent, nonrepeatable reward |
| nacre-bell | −48,−650 | Large inverted bell, 30m support frame and colonnade; real survey interaction/discovery |
| tide-switch | 510,−80 | Grounding pylon and key ring; F turns key into grounded orientation, drives two quest objectives and persists |
| tide-cache | 566,112 | Lowtide cut-and-cover archive; F recovers unique **Lowtide civilian record**, persistent reward |
| tide-array | 650,−44 | Broken Meridian: three differently aligned rings, pylons and alloy deck; F aligns the rings toward the highland bell and records its survey objective |
| tide-plaza | 440,28 | Driftglass shell register/listening court, lore and discovery |

The named sluice/key/cache activities have actual state/inventory/quest effects, not decorative prompts. The bell uses attunement feedback/lore; the meridian rotates all rings toward the bell. Neither is a musical instrument simulation or multi-step puzzle. This is not a working global water simulation.

### Additional scenic geography (not falsely interactive)

- Nacre stone crossing at −92,−508: walkable physical upper slab/pillars; short ancient roadside structure.
- Nacre cascade at 70,−600: rock face, small waterfall sheet and pool, positional ambience.
- Evacuated frames at 120,−736: three roofless frames, low stone walls and visible flood lines; no fake resident/dialogue interaction.
- Flood Warden court around −20,−710: leveled combat ground south of the bell's northern road.
- Broken elevated coastal maintenance viaduct at 600,−132: five pylons, missing span and illuminated conduit strips; gaps are real, no invisible walkway.
- Eastern shoreline/water from roughly X=704 toward 830, shaped beach and perimeter cliffs. No swimming/ocean traversal claim.
- Ten total path polylines (six original + four expansion) connect actual locations. High-ground roads, woodland branch, settlement squares and coastal low road give alternative bearings; outer terrain is less content-dense than these authored corridors.

## Major and supporting characters

Existing named characters: **Wayfarer** (player), **Mira** (cartographer, original story), **Oren** (chimewright, well survey), **Lumi**, **Tavi**, **Sena**, **Elio** (existing routines/dialogue). Their systems/assets remain intact.

| New identity | Affiliation / personality / background | Design direction and implementation |
|---|---|---|
| **Vesna, Keeper of Rain Names** | Loomrest; patient, precise and suspicious of heroic histories. Descends from the families who kept flood/evacuation records. Main highland survey, dry-pages request and Warden encounter briefing. | Muted lilac slate-traveler layers, broad record-keeper headpiece. Existing replaceable rigged civilian prototype plus original colored accessory; NOT a bespoke production character model. |
| **Ilyan, Salvage Listener** | Driftglass; curious, gently self-critical former metal scavenger who now preserves civilian records. Main coastal survey and grounding request. | Brass instrument band, marine-blue salvage cloth direction. Existing rig plus original accessory; final costume/model/voice pending. |
| Ruel, Stone Mender | Loomrest; pragmatic builder, explains drainage gaps | Shared civilian prototype, original dialogue and local work/shelter schedule |
| Cassi, Thread Courier | Loomrest; observant guide to Hushroot | Shared civilian prototype, original dialogue and local schedule |
| Nen, Tide Gardener | Driftglass; sees useful ecology in obsolete machines | Shared civilian prototype, original dialogue and local schedule |
| Pella, Lamplighter | Driftglass; treats failing lamps as repair requests, not omens | Shared civilian prototype, original dialogue and local schedule |

All six have regional home/work/conversation positions, use central time/rain reactions/local navigation/F dialogue, and unload through existing living tiers. One regional Moonhart and one regional Skyfinch reuse original wildlife rigs/behavior; they are habitat placements, not falsely advertised new creature species.

## Enemies and boss

All new combatants use the original skinned M5 construct prototype, source animation clips, per-instance flash, and replaceable silhouette attachments. No unacquired animation or model is claimed.

| Archetype | HP / role | Behavior / silhouette | Placement(s) |
|---|---|---|---|
| Hollow Aether Construct (existing) | 170; basin melee | Existing glaive and nine-state AI | 42.5,−15;49.5,−18.5;41,−24.5;−43.5,−28;93,−29 |
| **Reed Lancer** | 145; narrow committed thrust | Tall reed standard, 0.62s windup, 24° half-arc, 8m/s lunge, moderate approach | nacre-lancer 45,−506; tide-lancer 600,100 |
| **Cairn Keeper** | 260; slow area guardian | 2.35m heavy mantle/crown, 0.85s windup, broad 130° sweep, slow 2.25m/s approach and long recovery | nacre-keeper −82,−618 |
| **Shore Skimmer** | 125; mobile harrier | Short 1.5m hydrofoil silhouette, 5.6m/s approach, 10m/s committed dash, narrow arc | tide-skimmer 496,−34 |
| **Breakwater Custodian · Elite** | 390 | 2.8m mantle, more poise, alternating sweep/thrust, longer punish window | tide-elite 672,−94 |
| **Flood Warden · Bell of Departure** | 650; regional boss | 3.4m bell-yoke silhouette, 180 poise; deterministic slam → sweep → thrust. Slam telegraph 1.2s/active 1.2–1.4s/total 2.25s, then 1.3s recovery. Existing dodge iframes, damage, stagger/defeat engine. | nacre-warden −20,−710; no respawn after saved defeat |

Boss reward: guaranteed one-time 180 XP, normal one-time enemy reward, and **Let the Bell Be Silent** completion (240 XP + unique Rainkeeper edge) when accepted. Existing slash clips are prototypes; animation timing is not bespoke motion-capture/animation production. Simple deterministic patterns, no unrequested cinematic/multiphase system.

## Complete new quest catalogue

| ID / title | Giver / completion | Real objectives | Reward |
|---|---|---|---|
| rain-names / **The Names Below the Rain** | Vesna; return dialogue | Inspect ledger, open sluice, sound bell | 160 XP + 3 infusions |
| quiet-shore / **A Shore That Listens** | Ilyan; return dialogue | Ground relay, recover archive, inspect meridian | 180 XP + Driftglass mantle |
| dry-pages / **Pages Above the Flood** | Vesna; return dialogue | Recover Hushroot case | 70 XP + 2 infusions |
| grounded / **Lights Without Lightning** | Ilyan; return dialogue | Reset grounding key | 65 XP + 3 alloy |
| bell-warden / **Let the Bell Be Silent** | Vesna's Warden briefing; automatic valid completion | Defeat actual nacre-warden | 240 XP + Rainkeeper edge |

Previously discovered/collected content reconciles on acceptance; no need to lose or counterfeit earlier exploration. Repeat conversations cannot duplicate rewards. The original M7 quest catalogue/story branches remain in `RpgContent.ts` and are regression tested.

## Asset inventory / licenses

- Nine existing original project-generated GLBs, **1,949,184 bytes total**, no whole-file duplicates or embedded model images in the M8 audit. See `M8-verification/asset-audit.json` for exact per-file hashes, bytes and clips; existing architecture docs list the original generators.
- M9 adds **no downloaded external art, GLB binaries or texture payloads**. New stone/alloy/vegetation/shelter/landmark modules, vertex colors, accessories and enemy attachments are original runtime geometry in source. Shared kit handles, instanced flora and terrain all have deterministic ownership/disposal.
- Regional manifest/provenance entries: `WorldRegions.ts` `REGIONAL_ASSET_CATALOGUE`; character/wildlife source manifest remains `ActorResources.ts`, enemy source references remain `EnvironmentAssetPipeline.ts`.
- Audio remains original procedural synthesis and existing adaptive mixers. Recorded regional ambience/music/voices are not bundled or claimed licensed.
- Engine dependencies retain their own licenses: Three MIT, Rapier Apache-2.0; existing Basis Universal transcoders are third-party tooling, not original artwork. M9 does not change their provenance or grant a new license to them. Repository/project ownership terms still govern original project content; this catalogue is not a substitute for legal clearance before commercial distribution.
- Replacement backlog: final region kit art/textures, differentiated civilian costumes, enemy/boss rigs and authored clips, polished cave interiors, shoreline effects and licensed/original recorded ambience. Keep stable content IDs and port contracts when replacing them.


## Post-M9 user-supplied weapon replacement

The original M9 inventory/provenance above is historical. The main playable sword now uses a separately vendored **Azure Dragon Katana** from `ar0x1/ar0x-assets`, imported at the user’s request. Its 536,460-byte GLB is unchanged, with original PBR materials, a local art-space HandR correction and existing sword combat data. Exact source commit, SHA-256, licensing uncertainty, performance caveats and verification are recorded in [the katana report](katana-verification/README.md) and `public/assets/models/azure-dragon-katana.source.json`. This asset is not claimed to be project-generated M9 art.


## Post-M9 user-supplied playable avatar

The main avatar now uses **Sasha**, from the user-selected `ar0x1/ar0x-assets/3D models/Sasha.fbx` and three uploaded PNGs. Source files are preserved, while an offline-repaired, normalized GLB embeds the textures and 17 retargeted clip aliases from **Quaternius Universal Animation Library Standard (CC0)**. This imported character/texture art is **not** claimed to be original M9/generated art, and its distribution rights remain unverified. CC0 covers the animation source only. See [source hashes, preparation, actual movement/texture evidence and limits](sasha-verification/README.md). Gameplay content/save schemas remain unchanged.
