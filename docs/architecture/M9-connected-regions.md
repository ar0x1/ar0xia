# M9 — Connected regions and content-production contract

## Delivered geography (metres, world X/Z, north = −Z)

| ID | Territory | Bounds minX,minZ → maxX,maxZ | Natural connection |
|---|---|---|---|
| region-01-aurelia-basin | Aurelia Resonance Basin | −288,−288 → 288,288 | Existing seven-zone basin, preserved |
| region-02-nacre-highlands | Nacreveil Highlands | −288,−864 → 288,−288 | Northern river road at X=24; graded outer-rim pass |
| region-03-tidemark-frontier | Tidemark Frontier | 288,−288 → 864,288 | Eastern relay road at Z=−44; graded rim cutting |

Three finite 576×576m territories: **995,328 m² (~0.995km²), three times the original authored footprint**. This is a connected expansion foundation, NOT the M0 aspirational 16km world. Negative-space map quadrants are not playable terrain. New distant perimeters are raised natural terrain, not teleport portals or invisible blocking colliders. No world-map fast travel was added; map focus and bearings are navigation aids only.

The basin's inner landmarks, geography, combat and settlement are retained. Only the outer pass corridors and the overlapping distant decorative skirt change. `TerrainHeightfield.sampleHeight` remains authoritative for characters, camera, wildlife, navigation, visuals and collision. Expansion sampling blends exactly into the existing boundary over 80m. Terrain has hand-guided roads, settlement pads, a leveled boss court, ridge/valley profiles and depressed shelter floors. New perimeters and vegetation are deterministic, not unlimited procedural generation.

## Hybrid activation / ownership

`WorldStreaming` registers the original 81 resident-base cells plus 162 extension cells in the same 64m registry. `RegionalWorldSystem` is a small engine adapter, not a replacement world engine:

- Pre-update: sort absent cells within 210m by distance; mount at most two per call; stop after elapsed work exceeds 3ms **between cells**. Individual cells are not preemptible: measured spikes exceed 3ms (see performance report).
- Extension terrain: 16×16 subdivisions per 64m cell, shared world-space derivative normals and hidden 3m skirts. Skirts seal differing subdivision rates at the basin edge; they are not physics walls.
- Matching Rapier top-surface trimeshes plus modular structure colliders. `removeStaticCollider` removes both the Rapier collider and the owning registry reference.
- Unmount beyond 280m: object-instance disposal, hierarchy removal, terrain-handle release, static collider removal. Shared kit geometry/materials release only after the last extension cell is gone.
- Encounter groups load within 235m of their content centroid, release beyond 290m. Only existing `EnemySystem` instances are used. An enemy without a resident collision tile is dormant, invisible and untargetable; its kinematic state is frozen. This fixes the actual fall-through defect found in browser combat QA.
- Enemy source fetch finishes **before** creating ECS/physics/instance state. Pending encounter systems are owned immediately and cancellable during shutdown/unload. Late source handles release safely.
- `ensureAt` synchronously mounts a safety ring for initial saved-position restoration and diagnostic positioning before physics resumes. This is a boot/tooling path, not a hidden fast-travel feature. Measured cold restoration work ~200–240ms is not ordinary per-frame streaming cost.
- Base basin shell intentionally remains resident. Do not claim the entire world shell streams or that M0 worker/CDLOD/rebasing has been implemented.

Living actors use existing full/simplified/inactive tiers, visual grace periods, two-load concurrency, collision-aware local navigation and schedules. Only lightweight records remain when unloaded. Region-specific foliage uses shared instanced batches, central wind, and real preset count changes. No new texture downloads, audio engine, weather engine, combat engine or RPG database.

## Runtime/domain boundaries

- `WorldRegions.ts`: identities, bounds, connections, entry coordinates, palettes, atmosphere offsets, asset manifests/provenance; pure coordinate queries.
- `ExpansionContent.ts`: typed biomes, paths, settlements, NPC/wildlife schedules, interactive landmarks and complete quests. Landmark `visual` selects a reusable recipe (bell, array, shelter, sluice, grounding key, record), not a custom engine system per object.
- `ExpansionTerrain.ts`: authored profile and road/pad/cut-and-cover sculpting. No ECS/DOM/storage access.
- `RegionalTerrainGeometry.ts`: pure top/skirt/normal/color mesh construction; no lifecycle side effects.
- `RegionalWorldSystem.ts`: mounts those recipes, coordinates existing enemy adapters, reports resource/mount diagnostics.
- `RegionalEnemies.ts`: archetype stats, hit windows, deterministic pattern lists, placements. The Flood Warden alternates slam → sweep → thrust through the existing attack state/hit detection/dodge rules.
- Existing `ExplorationSystem` sends real F interactions. `RpgRuntime` receives them and real enemy defeat events. No UI button directly completes a quest.
- `world:region-transition` explicitly reports from/to on geographic crossings. Existing zone entry updates regional banners. Weather/time remain centralized; highlands add mist, coast adds wind. Existing synthesized ambience gains/spatial anchors follow actual settlements, forest, falls and shoreline.

## Persistent state and migration

RPG schema **2** accepts schema-1 saves, normalizes to 2, keeps inventory/quest/reward/choice/discovery data, validates positions against actual L-shaped world bounds, and stops clamping positions into the basin. Existing `ar0xia-rpg` IndexedDB current/backup/checksum format is retained.

Living snapshot schema **2**, `regionId: ar0xia-world`, keeps the existing database and accepts historical schema-1/aurelia-basin snapshots. Old actor records merge by stable ID with eight new regional defaults. Bounds/chunk validation accommodates the expansion; existing time/weather/events survive. The actual historical 24-actor fixture restored with all old identities and eight additions (32 total).

Discoveries include stable landmark IDs and `region:<id>` records. Cache inventory items, mechanism states and landmark colors reconstruct from discoveries on mounting. Quest progress/history and one-time claim keys persist. `boss:nacre-warden` is a guaranteed XP-only claim (not blocked by a full consumable stack), prevents respawn after unloading/reload, and the boss side quest awards the unique Rainkeeper edge. Ordinary enemies reset on region reactivation; their rewards remain one-time. Partial ordinary-enemy combat HP is not saved.

## Creating the next region (no engine rewrite)

1. Author a finite adjacent definition/bounds/entry/connection in `WorldRegions`; keep 64m-aligned boundary edges and provide original asset provenance.
2. Author a profile in the isolated terrain module; preserve exact shared-edge heights. Add seam/grade/normal tests and physically walk the connection.
3. Add biome/path/landmark/settlement records, stable IDs, NPC schedules and reusable visual recipes. Keep interaction points outside walls and reachable from a public route. New architectural kit types belong in reusable recipe builders, not new world coordinators.
4. Add enemy archetypes/placements to existing modular enemy definitions. Give different commitment/recovery/range/speed, not just a palette. Author and acquire replacement rigs/clips separately when production art exists.
5. Add quest records and dialogue to the existing libraries; validate every objective target, item ID, reward and coordinate. Complete every advertised quest through real gameplay.
6. Preserve saves through additive IDs/migration; test pre-accept discoveries, repeat claims, boss re-entry, historical saves and reload in the new territory.
7. Profile matched basin fixtures plus new content. Render screenshots, traverse on foot, repeat unload cycles, test pending-source cancellation, check all asset and console errors, run build and production regression.

## Known production limits

No worker-generated terrain, horizon impostor replacement, floating-origin rebasing, full underground portal cells, seamless interior houses, ocean/swimming system, cinematic campaign or bespoke boss animation set. Shelters are small walk-in cut-and-cover spaces beneath solid roofs, not large dungeons. Most new architecture/flora and all enemy variants are replaceable original prototypes. M0 architectural ceilings remain planning, not shipped capabilities. See the catalogue, performance evidence and known issues before describing these territories as production-complete.


## Waterline Archive interface integration

The later [menu/settings architecture](menu-and-settings.md) adds the live-world title gate, unified Pause hub, versioned settings and checkpoint presentation without changing these gameplay schemas or content services. Simulation-only pause now keeps rendering alive; Title alone advances clock/weather presentation. Existing inventory/quest/map/portrait/dialogue panels remain in `RpgInterface`. Historical descriptions of a fully stopped render loop or session-local settings above are superseded by that integration. See the [menu report](../menu-completion-report.md) for actual tests and remaining prototype/hardware gates.
