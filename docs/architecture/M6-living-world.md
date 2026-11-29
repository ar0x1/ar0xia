# M6 — Living World Engine

Version `0.6.0` · 2026-11-28

## Design and ownership

`LivingWorldEngine` is an ECS coordinator, not a replacement engine. It owns independent clock, weather, event, streaming, actor, persistence and presentation services. `EngineApp` constructs it only in the playable environment and disposes it before physics/assets. M1 calibration, M3 locomotion, M4 geography/exploration and M5 combat remain intact. No new runtime dependency is added.

The approved M0 contracts guide this increment: 64m chunk IDs; separate visual/physics/simulation/persistence lifetimes; asynchronous ref-counted assets; hysteresis and a 12-second release grace; IndexedDB primary storage with version/checksum/backup; fixed simulation and interpolated rendering. This is the **initial living-content streaming foundation**, not completion of the M0 terrain-clipmap, worker-decoding or multi-region roadmap.

## Central time and world state

`WorldState.ts` supplies the only world clock. Default day duration is 1,440 real simulation seconds (24 minutes); speed can be paused or accelerated to 120×. World days, hour and smoothly eased daylight drive all consumers. No subsystem keeps an unrelated game-hour clock. Weather uses a reproducible PRNG and multi-minute hold times (240–480 seconds), plus exponential transitions: 12s atmosphere, 25s wetting and 80s drying. Clear, cloudy, rain, heavy rain and fog are selectable. Saved target **and current blend** resume without a jump; developer speed/forced auto-weather mode are not persisted.

`LivingWorldEngine` runs at fixed priority 5, before player/character/enemy/physics. NPC/wildlife decisions are throttled; full-tier movement remains fixed-step. Its postUpdate system at priority 40 animates/interpolates living visuals, updates rain and proximity interactions, and applies lighting/audio parameters at 4Hz. The existing event bus carries NPC prompt/greeting events and combat disturbances. Actor records are plain serializable data, while ECS `LivingIdentity` connects runtime entities to stable IDs.

## NPC identity, states and interaction

Six configured residents: Mira the cartographer, Oren the chimewright, Lumi the herb keeper, Tavi the courier, Sena the night watch, and Elio the basin surveyor. Five live around Windchime Hamlet; Elio provides an encounter near the initial courtyard. Each has a stable identity, home, group, schedule, current action/goal, random seed and routine phase. They are noncombat inhabitants, not targetable enemies.

States include idle, walking, running, talking, working, sitting, looking, investigating, reacting and returning. `NpcBehavior` selects goals from configurable hour/activity entries, rather than embedding a single global routine. Routines cover morning departure, work/social activity, evening return and designated outdoor resting areas; Sena remains a night worker. Houses are not enterable interiors in M6. Heavy rain redirects residents to home/resting locations. Combat disturbances interrupt behavior, then lead through a short investigation and back to the current schedule.

Nearby residents can greet and hold short conversations when close and not sheltering/resting. The evening-circle event supplies a shared meeting location. There is no relationship model or dialogue tree. Player proximity and world LOS expose `[F] Greet <identity>` via typed events. Pressing F triggers a brief greeting and Talking pose; landmark interaction is suppressed while an NPC has priority. Existing F exploration bindings are reused. Greeting UI is presentation only, with no quests/rewards or branching dialogue.

## Navigation and collision

`LocalNavigation` uses a bounded 2m-grid A* (up to 600 nodes within a local 120m box) with direct-route fast path. It rejects unwalkable slopes, river interiors, outer boundaries and blocked static-geometry LOS edges. Full-tier ground actors use Rapier KCC capsules for authoritative collision/sliding and ground snapping. NPC paths are periodically replanned; there is no teleport-through-wall fallback. Mid-tier movement samples navigable paths without keeping live physics bodies. Birds are intentionally airborne, not ground KCC actors.

This is lightweight local navigation, not a production navmesh. Narrow fences, blocked endpoints and complicated geometry may require better route authoring/clearance tests later. Night rest points are outside homes; indoor navigation is not claimed.

## Wildlife

Eight **Aurelia Moonharts** and ten **Crested Skyfinches** form two distinct behavior/model types. Both use original generated multi-bone skinned GLBs with animation. They are not permanent static primitive placeholders. Moonharts have body/neck/ears/muzzle/eyes/legs and a feeding clip; skyfinches have articulated wings, crest/body/beak/tail. These remain deliberately simple original prototype art.

`WildlifeBehavior` supports idle, wandering, grazing/feeding, dry-bank drinking, resting and fleeing. Configured home ranges/groups provide loose herd/flock cohesion; seeded headings/radii and varied hold times avoid synchronized straight-line rails. Birds move faster and fly above ground with wing animation; deer use walkable routes/KCC. Both reduce activity at night and rest in heavy rain. Player proximity or combat-start events provoke flight. The morning drinking-herd event gathers deer at dry west-bank targets; drinking starts after arrival. This is a lightweight ecosystem, not predator/prey ecology or sophisticated flocking.

## Day/night, weather and environmental reaction

The existing `LightingAndAtmosphereSystem` gains live world-state parameters instead of a duplicate sky/light rig. A continuous solar trajectory and daylight curve update sun direction/intensity, sky/horizon/halo colors, ambient/hemisphere/rim fill, fog and environment brightness. Night suppresses sunlight while preserving a cool readable fill. The M4 lantern/window emissive shader receives a shared daylight-controlled glow uniform. The existing T lighting button acts as a clock preset once M6 is active.

Weather gradually adjusts cloud appearance, fog/visibility, light softness/intensity, wind and wetness. Existing grass wind strength responds without rebuilding geometry; terrain darkens and lowers roughness with wetness. Water wave/foam parameters respond to rain. A local fixed-capacity rain curtain uses 1,000 segments in one LineSegments draw, no particle entities or per-drop object allocation. It follows the player and uses fixed buffers. Rain is stylized local precipitation, not expensive physical weather or roof collision/indoor occlusion.

## Functional ambient events

`WorldEventSystem` implements three daily events:

| Event | Trigger | World effect | Completion/persistence |
| --- | --- | --- | --- |
| Mirrorpool drinking herd | 07:00–10:00, light/no rain | Moonharts gather at dry riverbank and drink after arrival | 100s active period; daily completion delta |
| Windchime evening circle | 17:00–19:00, not heavy rain | Hamlet residents gather/socialize | 80s active period; daily completion delta |
| Storm shelter | Rain blend >0.75 | Shelter/rest behavior accompanies storm | 60s active record; once/day |

Records carry stable event ID, day, active/completed state and remaining seconds. They resume from saves; completed events do not immediately retrigger on reload. Recent two-day history is retained; no quest chains are implemented.

## Streaming and simulation tiers

`WorldStreaming` reuses M4 `worldToChunkCoord` (64m cells centered on the origin). It tracks all 81 identifiers, regional identity, base visual/physics residency and independent living simulation tier. Living actor visual and capsule lifetimes are independent of durable actor records:

- **0–65m:** full tier; decisions at 10Hz, fixed-step movement, nearby animation and ground KCC physics.
- **65–135m:** simplified tier; decisions/movement at 1Hz, smoothed presentation and animation at 4Hz; no live ground capsules.
- Tier transitions have an additional 10m hysteresis band, preventing repeated capsule allocation near thresholds.
- **Beyond 135m:** inactive simulation; state retained, no routine/wildlife decisions or animation.
- **Within 155m:** visual preparation through asynchronous GLTF fetching/ref-count cache, capped at two in-flight instance loads.
- **Beyond 185m:** visual release after 12s grace, with end-of-grace shrink-out. Shared geometry/model source handles unload after the last instance reference releases. Missing assets retry after 30s rather than every frame.
- **Memory pressure:** 48MiB accounted-asset threshold blocks new living loads and evicts non-near living resources after grace. Base-world resources are not silently destroyed.

At M6 density the starting region can have all 24 living visuals resident because the groups fit within 155m; this is not every actor being fully simulated. Moving to the distant basin corner unloads all living model instances/capsules while stable actor records remain available for re-entry/save. Re-entry re-evaluates schedules from central time.

**Explicit boundary:** M4's monolithic terrain collider and material-merged world/vegetation batches remain resident. M6 does not falsely label those assets as unloaded. Terrain/landmark tile extraction, per-chunk static physics removal, predictive region-neighbor loading and worker GPU upload queues remain future work. Existing five M5 combat enemies retain their prior combat lifecycle; new NPC/wildlife actors use M6 tiering. No additional geography is introduced.

## World persistence

`LivingPersistence` serializes schema version 1, region ID, world time/day duration, weather target/blend/hold/PRNG, stable NPC/wildlife state and goals/seeds, event records and historical active chunks. `WorldSaveStore` provides an injectable backend: real IndexedDB in browsers and memory for tests. Current+backup slots update in one transaction; envelopes have FNV-1a checksums and strict domain validation (version, bounds, states, finite numbers, IDs/counts). Load tries current then valid backup. Future versions must add explicit migration functions; unknown schemas are rejected safely rather than guessed.

Checkpoint interval is 30 simulation seconds, plus weather-selection and visibility-hidden/shutdown requests. Writes are serialized/coalesced, not per-frame entity position saves. IDB failure/quota/corruption is nonfatal and visible in diagnostics. Reload resumes simulation time, not elapsed wall-clock time. Historical activation is restored as metadata but live activation is recomputed from actual player proximity. M6 does not persist player/combat/quests/inventory; full player save remains a later milestone. Async unload writes cannot be guaranteed if a process is killed before transaction commit, so periodic/hidden checkpoints are primary.

## Ambient audio

`WorldAmbientAudio` reuses M4 `EnvironmentAudioPrep` for biome/location weights and adds river, waterfall, rain, birds, wildlife, day and night channels. Generated PCM buffers are tracked/ref-counted through `AssetManager`. A bounded bank of ten procedural WebAudio voices has gesture unlock, smoothed gains, distance attenuation, view-relative stereo positioning, differentiated synthesized chirps/chimes/crickets/noise, volume/mute controls and visibility suspension. Mix normalization prevents simultaneous ambience layers from accumulating unbounded gain. Weather/time modulate the mix; rain quiets birds and night shifts the ambience.

Audio is original procedural synthesis, not imported licensed recordings. Final natural forest/bird/wildlife/river/waterfall/rain/settlement stems and production mixing remain required. This foundation makes sound in supported browsers; headless intent tests are not listening-quality approval. M5 combat SFX remain independent and functional.

## Debugging, testing and limitations

`PerfDebugOverlay` adds world hour/weather, NPC/wildlife counts, loaded visuals and living-step time. `LivingWorldDevTools` exists only under `import.meta.env.DEV`: set hour, speed, weather, checkpoint and visit the hamlet. `window.__AR0XIA_DEV__` exposes the living engine and inspection/teleport helpers for reproducible development/browser checks, never installed in production. F3 continues to control normal diagnostics. Controls are not permanent player-facing UI.

Automated and rendered verification results, screenshots, CPU measurements and known issues are recorded separately in `docs/M6-verification/` and the M6 completion report. Software-rasterized headless browser frame rates are not hardware GPU benchmarks. No claim is made that WebGPU parity, mobile combat, natural audio quality, final art or production-scale massive-world streaming is complete.


## M9 integration note (current runtime)

M9 extends the same registry to 243 cells and adds eight regional actor records (six NPCs, two habitat wildlife). Living schema 2/global region marker still reads historical schema 1. Central clock/weather/ambience and existing simulation tiers remain authoritative; only extension terrain/props/encounters truly stream while the basin shell stays resident.

See [connected region/content architecture](M9-connected-regions.md), [complete world catalogue](../M9-world-content-catalogue.md), [M8 report](../M8-completion-report.md) and [M9 evidence/limits](../M9-performance-and-QA.md). Historical milestone counts above describe their original delivery, not an instruction to remove later content.
