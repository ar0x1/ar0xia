# AR0XIA — M4 Architecture: First Playable Open-World Region (*Aurelia Resonance Basin*)

**Version:** `0.4.0`\
**Milestone:** `M4 — First Playable Open-World Region`\
**Aligned M0 Specs:** `04-world-architecture.md` (`64 m` spatial chunk standard & regional budgets), `02-rendering-pipeline.md` (TSL node materials & instanced foliage), `05-asset-pipeline.md` (`GLTFLoader` + ref-counted `AssetManager`), `03-engine-architecture.md` (ECS + EventBus + InputManager)

---

## 1. Region Overview & Creative Direction

**Region 01 — Aurelia Resonance Basin** (`id: 'region-01-aurelia-basin'`) transforms AR0XIA's M2/M3 valley prototype into a cohesive, 100% original, continuously explorable anime open-world region inspired in environmental readability, sightlines, and ancient-meets-harmonic atmosphere by modern stylized open-world action RPGs while using zero proprietary maps, names, or external copyrighted assets.

- **Playable Region Footprint:** `576 m × 576 m` (`x, z ∈ [-288 m, +288 m]`), partitioned logically into **`9 × 9 = 81` M0-standard `64 m × 64 m` chunks** (`cx, cz ∈ [-4 .. +4]`).
- **Distant Backdrop Horizon:** `1,750 m` multi-peak alpine silhouette ring + `2,200 m` TSL atmospheric sky dome (`farPlane = 3,100 m` on Ultra).
- **Backward Compatibility:** Preserves 100% of M1 (`VerificationEnvironment` via `?scene=calibration`), M2 (`SANCTUARY_POS = (-34.0, 6.4, -20.0)`, `RIVERSIDE_RUIN_POS = (24.5, 1.45, 12.0)`, `WATER_LEVEL_Y = -0.18`), and M3 (`Wayfarer Ruin Training Grounds` `MovementTestCourse` + `(18.5, y, 4.0)` spawn pad).

---

## 2. Seven Interconnected Geographic Areas

All seven required areas occupy one continuous, walkable `TerrainHeightfield` (`224 × 224` Rapier 3D SIMD trimesh collider) connected by `6` authored multi-route pathways (`flagstone`, `dirt-trail`, `tech-alloy`), an arched stone bridge (`z = -2.2 m`), and two shallow stepping-stone river fords (`z = +4.5 m` and `z = +88.0 m`):

| # | Area Name (`BiomeZoneId`) | Focal Coordinates | Elevation | Key Composition & Landmarks |
| --- | --- | --- | --- | --- |
| **A** | **Sunbreeze Grasslands** (`sunbreeze-grasslands`) | `(8.0, +1.8, 16.0)` | `-0.2 m .. +6.5 m` | Rolling clover meadows, wildflower clusters, crossroads stele, flagstone causeway, Wayfarer training courtyard, panoramic sightlines to all surrounding landmarks. |
| **B** | **Whisperwood Forest** (`whisperwood-forest`) | `(-132.0, +4.8, 92.0)` | `+2.5 m .. +11.0 m` | Dense multi-species woodland (broadleaf crowns, highland pines, cyan/sakura spirit-blossom trees), understory shrubs, 5-frond ferns, mossy fallen logs with colliders, dirt loop trail, and Heartwood Spirit-Blossom Shrine glade. |
| **C** | **Crownpeak Highlands** (`crownpeak-highlands`) | `(-95.0, +24.4, -146.0)` | `+8.5 m .. +26.0 m` | Elevated northwest alpine massif, instanced jagged cliff crags, natural steep ridge boundaries, walkable switchback trail (`< 43°` grade throughout), and Crownpeak Sky-Cairn summit overlook. |
| **D** | **Silverveil Falls & Mirrorpool** (`silverveil-waterways`) | `(12.0, -0.18 .. +14.85, -152.0)` | `-1.8 m .. +15.2 m` | Northern `+14.85 m` headwater stream tumbling `15.03 m` down a dual-layer animated TSL waterfall (`createStylizedWaterfallMaterial`) into a foaming plunge pool, feeding the continuous meandering valley river, Mirrorpool Lake widening (`z ≈ +48 m`), stone bridge, stepping-stone fords, and invisible deep-water safety colliders. |
| **E** | **Astral Waystone Citadel** (`astral-ruins`) | `(-54.0, +8.6, -36.0)` & `(-34.0, +6.4, -20.0)` | `+1.4 m .. +9.2 m` | Multi-tier weathered limestone acropolis combining `3` `.glb` waystone sanctuary arches (`AncientWaystoneSanctuary_GLB`, `RiversideWaystoneShrine_GLBClone`, `UpperAstralCitadel_GLBClone`), circular star-compass dais, broken curtain walls, fluted columns, overgrown flora, and `2` ECS hovering resonance crystals. |
| **F** | **Helios Aether Relay Spire** (`helios-relay-mesa`) | `(118.0, +13.5, -48.0)` | `+8.0 m .. +14.0 m` | Mysterious pre-fracture futuristic stabilizer array (`helios-aether-spire.glb`) atop an eastern mesa reached via a graded tech-alloy ramp, featuring dark-titanium & white-ceramic pylons, cyan Aether conduits, `2` ECS counter-rotating gyro-rings, perimeter energy bollards, and a holographic relay console. |
| **G** | **Windchime Hamlet** (`windchime-hamlet`) | `(76.0, +3.2, 104.0)` | `+2.4 m .. +4.8 m` | Quiet abandoned riverside village with `5` multi-material anime timber-and-plaster cottages (`windchime-cottage.glb`), central flagstone plaza & roofed wishing-well belfry, warm glowing Aether lanterns, wooden fences, crates, and southern ford approach (static landmark settlement; NPC simulation deferred to M6/M7). |

---

## 3. World Module Architecture (`src/world/` & `src/rendering/`)

To keep world systems cleanly decoupled and forward-compatible with **M6 Hybrid Chunk Streaming**:

1. **`src/world/RegionConfig.ts`:**
   - Single source of truth for `REGION_01_CONFIG` (`576 m`, `64 m` chunks, `worldToChunkCoord`), `BIOME_ZONES` (`7`), `EXPLORATION_LANDMARKS` (`7`), and `EXPLORATION_PATHS` (`6` polylines).
2. **`src/rendering/environment/TerrainHeightfield.ts` & `src/rendering/MaterialLibrary.ts`:**
   - Deterministic continuous heightfield + river/waterfall/plunge-pool/ford carving + natural outer boundary rim escarpment (`r > 238 m` rising steeply to `+28 m` so players are guided naturally by topography rather than arbitrary box walls in the playfield).
   - Generates a `256 × 256` RGBA biome & pathway splat `DataTexture` (`R = Whisperwood moss`, `G = Crownpeak alpine scree`, `B = Windchime cobble`, `A = 6-route pathway blend`) sampled directly in the TSL terrain node shader alongside TSL futuristic alloy, settlement plaster/timber, and warm lantern materials.
3. **`src/rendering/VegetationSystem.ts` & `src/world/RegionFloraSystem.ts`:**
   - Multi-species GPU `InstancedMesh` foliage pipeline (`11` total vegetation/flora draw calls across the entire `576 m × 576 m` region):
     - Meadow grass tufts (`up to 28,000` instances)
     - Broadleaf valley trees (`trunk + foliage`, `up to 160` instances + Rapier trunk colliders)
     - Highland layered pine trees (`trunk + foliage`, `up to 190` instances + Rapier trunk colliders)
     - Spirit-blossom cyan/sakura trees (`trunk + glowing canopy`, `up to 85` instances + Rapier trunk colliders)
     - Wildflower clusters (`up to 4,000` instances with distance-LOD scale fade)
     - Understory shrubs (`up to 900`), 5-frond forest ferns (`up to 1,100`), and mossy fallen logs (`up to 95` + Rapier colliders)
   - Automatic clearing exclusion around all `6` pathways, Windchime Hamlet plaza, Helios Spire deck, Astral Sanctuary courtyards, and underwater riverbeds.
4. **`src/world/RegionLandmarksSystem.ts` & `scripts/generate-m4-world-assets.mjs`:**
   - Loads original binary glTF 2.0 assets (`helios-aether-spire.glb` `36.3 KB`, `windchime-cottage.glb` `55.7 KB`, plus M2 `ancient-waystone-arch.glb` `15.6 KB`).
   - Pre-merges static architectural geometry by material (`stone`, `alloy`, `settlement`, `lantern`, `crystal`) into **`5` batched meshes** and renders all **`7` interactive landmark beacons in `1` `InstancedMesh` draw call** (`InstancedLandmarkBeacons`), keeping total scene draw calls at **`43`** (`< 10%` of M0's `450` region draw-call budget).
5. **`src/world/ExplorationSystem.ts`:**
   - Runs in `postUpdate` using the existing `InputManager` (`KeyF` -> `interactJustPressed`) and `EventBus` (`world:zone-entered`, `world:interaction-prompt`, `world:landmark-attuned`), driving the HUD Zone Discovery Banner, `[F]` Interaction Prompt pill, Lore Inscription Toast, and `Zone / Chunk` telemetry without introducing premature quest or inventory coupling.
6. **`src/world/EnvironmentAudioPrep.ts`:**
   - Defines `ENVIRONMENT_AUDIO_MANIFEST` across all `5` required categories (`wind`, `forest-ambience`, `waterfall-river`, `settlement-ambience`, `ruins-ambience`) and computes continuous zero-allocation `[0..1]` spatial blend weights per frame from player coordinates, elevation, forest weight, and waterfall/river proximity.
   - **Honest Audio Asset Status:** All `5` entries are explicitly marked `assetStatus: 'procedural-ready-awaiting-licensed-stem'` because binary `.ogg` stems are not yet bundled in `public/assets/audio/`; WebAudio stem playback will bind directly to these spatial weights when licensed/original audio stems are added.
7. **Player-Tracked Directional Shadow Frustum (`LightingAndAtmosphereSystem.updateFocusTarget`):**
   - Snaps the directional sun shadow frustum (`±98 m`) in shadow-map texel increments around the active camera/player focus so crisp anime shadows follow the player across the entire `576 m × 576 m` basin without shadow-edge swimming.

---

## 4. Asset Provenance & Procedural vs `.glb` Transparency

| Asset | Format / Location | Origin & License | Role in Region 01 |
| --- | --- | --- | --- |
| `ancient-waystone-arch.glb` | `public/assets/models/` (`15,584 B`) | Original AR0XIA procedural-to-glTF generator (`scripts/generate-m2-assets.mjs`) | Lower Sanctuary Gate, Riverside Shrine, Upper Astral Citadel Gate |
| `ar0xia-wayfarer-prototype.glb` | `public/assets/models/` (`517,032 B`) | Original AR0XIA rigged 20-bone anime character (`scripts/generate-m3-character.mjs`) | Playable Wayfarer (`SkinnedMesh` + `7` clips) |
| `helios-aether-spire.glb` | `public/assets/models/` (`36,344 B`) | Original AR0XIA M4 generator (`scripts/generate-m4-world-assets.mjs`) | Futuristic Helios Aether Relay Spire (`HeliosAlloyStructure` + `HeliosResonanceCore`) |
| `windchime-cottage.glb` | `public/assets/models/` (`55,688 B`) | Original AR0XIA M4 generator (`scripts/generate-m4-world-assets.mjs`) | `5×` Windchime Hamlet cottages (`StoneAndPlaster`, `TimberAndRoof`, `WarmLanterns`) |
| Terrain, Bridges, Crags, Flora, Props | Runtime procedural (`BufferGeometry` + `InstancedMesh`) | Original deterministic AR0XIA runtime builders | `576 m` heightfield, arched stone bridge, wishing well, fences, crates, trees, bushes, ferns, wildflowers |
| Ambience Audio Stems (`5` categories) | Manifest + spatial weight mixer (`EnvironmentAudioPrep.ts`) | **Pending audio files** (`procedural-ready-awaiting-licensed-stem`) | Zero-GC spatial mixer active; `.ogg` stems deferred |

---

## 5. Measured M4 Runtime & Geometry Telemetry

Measured across the full `576 m × 576 m` (`81` chunk) Aurelia Resonance Basin with rigged Wayfarer character, `224 × 224` Rapier SIMD terrain trimesh (`894` total colliders), skeletal `AnimationMixer`, spring-arm camera, `ExplorationSystem`, shadow tracking, and audio spatial weight evaluation:

| Metric | Low | Medium | High (Default) | Ultra | M0 Region Target |
| --- | --- | --- | --- | --- | --- |
| **Total Draw Calls (World + Character)** | `43` | `43` | `43` | `43` | `< 450` |
| **Effective Triangles** | `258,692` | `444,352` | `674,068` | `860,444` | `< 1,200,000` (High) |
| **Active Grass + Wildflower Instances** | `5,880` | `13,220` | `23,520` | `32,000` | Scalable LOD |
| **Active Multi-Species Trees** | `179` | `258` | `356` | `431` | Scalable LOD |
| **Rapier SIMD Colliders** | `894` | `894` | `894` | `894` | Deterministic 60 Hz |
| **60 Hz Full Simulation CPU Step (avg / p95)** | — | — | `0.872 ms` / `2.597 ms` | — | `< 4.0 ms` |
| **Tracked `AssetManager` Memory** | — | — | `2.96 MB` (`69` handles, `0` leaks on `dispose()`) | — | Zero leaks |


## M9 integration note (current runtime)

This is the historical first-region design, not the current world extent. M9 preserves its inner content and opens two graded outer-rim corridors to playable Nacreveil/Tidemark prototype territories. Exact added locations and production-art limitations are in the current catalogue.

See [connected region/content architecture](M9-connected-regions.md), [complete world catalogue](../M9-world-content-catalogue.md), [M8 report](../M8-completion-report.md) and [M9 evidence/limits](../M9-performance-and-QA.md). Historical milestone counts above describe their original delivery, not an instruction to remove later content.
