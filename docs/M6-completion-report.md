# AR0XIA — M6 Completion Report

**Version:** 0.6.0 · **Date:** 2026-11-28\
**Status:** Living-world foundation implemented and verified. M1–M5 preserved. Stopped at M6 pending approval.

## 1. Living World architecture

Added `LivingWorldEngine`, registered in the existing ECS rather than replacing the runtime. It coordinates independent clock/weather, actor, navigation, event, streaming, persistence, presentation and audio modules. Shared serializable state and typed events connect the systems. Simulation stays fixed-step; render/animation work remains in postUpdate. The approved M0 64m chunk, ref-counted asset, tiered simulation and versioned IndexedDB principles are reused.

Detailed architecture: [M6 living world](architecture/M6-living-world.md).

## 2. NPC functionality

Six named noncombat residents now inhabit Aurelia: **Mira, Oren, Lumi, Tavi and Sena** around Windchime Hamlet, plus **Elio** near the starting courtyard. Original humanoid GLBs integrate locomotion and Talking/Working/Looking/Sitting clips. NPCs support idle, walking, running, talking, working, sitting, looking, investigating, reacting and returning states.

Bounded local A* and Rapier KCC capsules respect static collision and walkable ground. Proximity/LOS exposes **F to greet**, publishes interaction events, and displays a short identity-aware greeting. Nearby residents can converse and gather. This is interaction readiness, not a full dialogue, quest or relationship system.

![NPC greeting in Windchime Hamlet](M6-verification/02-npc-greeting.png)

## 3. NPC routine system

Configurable hour/location/activity schedules cover morning departure, daytime work/social activity, evening meeting/return and nighttime rest. Sena remains working at night. Heavy rain redirects inhabitants toward designated home/rest points. Interruptions recover through reaction/investigation into the current routine. The browser run verified four hamlet residents sitting at night, Sena working and Elio sitting. Rest/shelter locations are outdoors; no enterable-house interiors are claimed.

## 4. Wildlife behavior

Added **eight Aurelia Moonharts** and **ten Crested Skyfinches**, using original animated multi-bone GLBs. They wander within loose group home ranges, idle/feed, rest at night/heavy rain and flee nearby players/combat disturbances. Moonharts walk on navigable terrain, gather at dry riverbank goals and drink after arrival. Skyfinches fly above terrain with wing animation. Eight fleeing animals were captured in the actual browser disturbance check.

![Moonharts gathering at the riverbank](M6-verification/06-moonhart-habitat.png)

## 5. Day/night implementation

One configurable clock defaults to a **24-minute day**. Smooth sunrise/day/sunset/night drives solar direction, sky/haze colors, ambient/hemisphere fill, environment brightness, settlement emissive lighting, routines, wildlife and ambience. Existing T mood selection now selects clock presets; the toolbar reports live hour/weather. Development-only time acceleration is available. Browser inspection confirmed nighttime sunlight reaches zero and settlement windows/lamps brighten.

## 6. Weather implementation

Implemented **clear, cloudy, rain, heavy rain and fog** with a stable weather manager, seeded selection, multi-minute holds and gradual blends. A preallocated 1,000-segment local rain curtain renders in one batch. Actual heavy-rain and fog screenshots were captured with compiled/rasterized WebGL2 shaders; the rain check recorded 1,928 active vertices, not just a changed weather enum.

![Heavy rain](M6-verification/04-heavy-rain.png)

## 7. Environmental reactions

Existing grass responds to wind intensity. Terrain darkens/changes roughness with wetness and dries slowly. Water wave/foam parameters respond to rain; sky/light/fog and ambient mixes change smoothly. NPC activity and wildlife rest react to weather/time. These use uniforms and bounded local effects, not expensive physical weather simulation.

## 8. World events implemented

Three functional daily ambient events:

1. **Mirrorpool drinking herd:** morning and suitable weather → deer gather/drink; 100-second active period.
2. **Windchime evening circle:** evening and suitable weather → residents gather/socialize; 80-second period.
3. **Storm shelter:** heavy precipitation → shelter/rest response with a 60-second event record.

Events have triggers, active/completed records, duration cleanup, daily recurrence and persisted completion history. They do not introduce quest chains or narrative campaigns.

## 9. Streaming functionality

Living simulation, visual and physics lifetimes are separate:

- **Within 65m:** full tier, decisions at 10Hz, fixed movement, ground KCC bodies.
- **Within 135m:** simplified 1Hz decisions/movement, smoothed visuals and 4Hz animation.
- **Farther:** inactive simulation with preserved state; 10m tier hysteresis prevents allocation churn.
- **155m:** asynchronous visual preparation, maximum two in-flight living loads.
- **185m + 12s grace:** release living instances/model references; shared resources unload after the final reference.
- Memory threshold, retry backoff and chunk visual/loading/physics diagnostics are implemented.

Actual browser transition: **24 loaded living visuals → 0 → 24** on leaving/re-entering the inhabited area. State survives unloading.

**Boundary:** M4 material-batched static world, terrain collider and vegetation remain resident. Existing five combat enemies keep their M5 lifecycle. This is real **living-content streaming**, not completed terrain tiling, worker decode, full static-region eviction or new geography.

## 10. World persistence

Versioned, checksummed and strictly validated snapshots save world time, blended weather/hold/seed, NPC/wildlife positions/activity/goals/routine phases, event history and historical activation metadata. IndexedDB updates current/backup slots atomically. Writes are coalesced; autosave is every 30 simulation seconds plus selected state/lifecycle checkpoints. Invalid current saves can fall back to backup; blocked storage is nonfatal.

Actual browser save → reload produced **exactly equal saved/restored snapshots**. Activation is recalculated from player proximity after load. Player/combat/quests/inventory persistence is deliberately outside M6. Hard process termination before a write commits cannot be guaranteed safe beyond the last checkpoint.

## 11. Ambient audio integration

Ten original procedural ambience categories cover forest, wind, birds, wildlife, river, waterfall, rain, settlement, day and night. Differentiated synthesized chirps/chimes/crickets/noise use bounded voices, smoothed normalized gains, distance attenuation, view-relative stereo placement, volume/mute and visibility lifecycle. Generated PCM buffers are AssetManager-tracked. Existing M4 biome weights and M5 combat audio are reused/preserved.

Browser verification captured a **running AudioContext, ten voices and ten tracked PCM handles** after real gesture unlock. This is a functional audio foundation, **not final recorded natural ambience or subjective listening approval**.

## 12. Files created and modified

### Created

- `src/world/living/`: `WorldState.ts`, `LivingTypes.ts`, `WorldEvents.ts`, `WorldStreaming.ts`, `LocalNavigation.ts`, `NpcBehavior.ts`, `WildlifeBehavior.ts`, `ActorResources.ts`, `LivingActorSystem.ts`, `LivingPersistence.ts`, `WeatherPresentation.ts`, `LivingWorldEngine.ts`.
- `src/persistence/WorldSaveStore.ts`.
- `src/audio/WorldAmbientAudio.ts`.
- `src/ui/LivingWorldHud.ts`, `src/debug/LivingWorldDevTools.ts`.
- `scripts/generate-m6-living-assets.mjs`, `scripts/verify-m6-browser.cjs`.
- `public/assets/models/windchime-civilian.glb` (**491,584 bytes**, 20 bones / seven clips).
- `public/assets/models/aurelia-moonhart.glb` (**417,196 bytes**, six bones / three clips).
- `public/assets/models/crested-skyfinch.glb` (**232,524 bytes**, three bones / two clips).
- `tests/world/living/WorldSimulation.test.ts`, `LivingWorld.integration.test.ts`.
- M6 architecture, verification notes/results/screenshots and this completion report.

### Modified

`EngineApp.ts`, `EngineEvents.ts`, `EngineConfig.ts`, `ExplorationSystem.ts`, `LightingAndAtmosphereSystem.ts`, `MaterialLibrary.ts`, `VegetationSystem.ts`, `WaterMaterial.ts`, `AnimeEnvironmentScene.ts`, `RendererService.ts`, `UIShell.ts`, `PerfDebugOverlay.ts`, `main.css`, `index.html`, `package.json`, `package-lock.json`, `README.md`, `CHANGELOG.md`.

No new runtime dependencies. Optional browser tooling/binaries remain outside the repository.

## 13. Actual test results

- **Strict TypeScript:** passed, zero errors.
- **Vitest:** **21 suites / 58 tests passed** (all 47 M1–M5 tests + 11 M6 tests).
- **Production build:** successful, 82 modules transformed.
- **Rendered Chromium/WebGL2:** no captured page/console errors; NPC greeting, movement/attack initiation, night routines/light, rain/fog, wildlife, events, streaming and real IndexedDB reload checked.
- **Production smoke:** living environment and M1 calibration both reach `running`; new developer panel absent and `__AR0XIA_DEV__` undefined.
- **Tracked teardown:** integration tests leave zero AssetManager residents/accounted bytes.

Four SwiftShader driver performance warnings are recorded in browser JSON. An earlier deprecated shadow warning was fixed. A screenshot timed out under concurrent software-browser/CPU load; the serial rerun completed successfully and is the reported result. No failed attempt is represented as passing.

Evidence and reproduction: [verification notes](M6-verification/README.md), [browser data](M6-verification/browser-results.json), [production data](M6-verification/production-results.json).

## 14. Performance measurements

**Warmed full-game-world browser CPU probe**, High preset, player + five combat enemies + all 24 living visuals loaded, five living actors full tier / nineteen simplified, 600 fixed+postUpdate samples:

| Metric | Actual result |
| --- | ---: |
| Mean | **0.905 ms** |
| p95 | **1.50 ms** |
| Maximum | **9.20 ms** |
| Rapier colliders | **910** |
| Tracked residents / accounted bytes | **89 / 4,371,087** |

Rendering, GPU work, app-level HUD updates and audio hardware processing are excluded; the reloaded CPU fixture had not unlocked audio PCM. This is not FPS, measured VRAM, a worst-case crowd, or a cross-device guarantee.

A separate Node/Vitest High-world + 24 loaded living actors fixture measured a representative **0.540ms mean / 0.776ms p95**, excluding player/combat enemies. Details and caveats are in verification notes. No hardware GPU benchmark is invented.

## 15. Known issues

- Resident base terrain/static geometry and legacy combat enemies are not fully migrated to chunk streaming.
- Lightweight local navigation may need authored waypoints/navmesh/clearance improvements for complex obstacles. NPCs use outdoor rest/shelter points.
- Wildlife is simple group home-range behavior, not advanced flocking or ecological simulation.
- Local rain has no roof/indoor occlusion or physical droplet collision. Night sky has no production moon/star content.
- Character/animal art and social/sitting animations are original prototypes; civilians reuse the humanoid base.
- Procedural ambience requires natural stems and mix review; stereo spatialization is lightweight, not a full HRTF acoustic model.
- Actual rendered verification used software **WebGL2**, not hardware WebGPU parity or target-device/mobile performance testing.
- Storage failure degrades gracefully but cannot make unsaved changes survive blocked storage or an abrupt process kill.

## 16. Remaining asset requirements

Production civilian outfits/identity variation, artist-authored social/work/sitting transitions, polished wildlife meshes/locomotion/feeding/landing clips, natural recorded/licensed ambience and creature calls, rain/wetness polish and production night-sky assets remain desirable. Current models and sound synthesis are original and functional, explicitly labeled prototypes rather than missing-content claims hidden behind static primitives.

## 17. Recommended next milestone and stop

After explicit approval, proceed to **M7: dialogue/quest/UI and player-save foundations**, using the new NPC interaction events and versioned persistence adapter. Before geographic expansion, schedule hardware rendering/audio acceptance and continue static-world tile extraction/navigation improvements.

Use the active development preview on **port 5173**. Visit Windchime Hamlet, approach a resident and press **F**; expand **Living World · DEV** to accelerate time/change weather or checkpoint. Production preview is also available on **port 4173** without the new development controls.

**M6 work is complete at this foundation scope. No M7 implementation, commit, push or PR has been started. Waiting for approval.**
