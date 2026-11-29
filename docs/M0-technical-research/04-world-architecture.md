# Document 04 — World Architecture

> Strategy for building AR0XIA as one cohesive, interconnected, seamless anime open world — supporting multi-kilometer future expansion while shipping incrementally through dense, polished regions inside browser CPU, GPU, and memory envelopes.

---

## 4.1 Massive-World Strategy & Spatial Hierarchy

### Design Philosophy: Massive Architecture, Incremental Regional Delivery
Browser-based open worlds fail when teams either (a) load a single monolithic `.glb` scene that exhausts VRAM past a few hundred meters, or (b) generate 64 km² of empty procedural noise with nothing meaningful to explore.

AR0XIA resolves both traps through a **Hybrid Streaming World**:
- **Architectural ceiling:** Coordinates, streaming identifiers, floating-origin rebasing, and persistence schemas support an arbitrarily large interconnected world (16 km × 16 km+ macro grid) with zero loading screens between regions.
- **Content strategy:** Development proceeds one **handcrafted-guided, procedurally enriched region** at a time — starting with **Region 01 (Starter Hybrid Basin, ~1.0 km × 1.0 km playable core + surrounding vista skirt)** in M4, proving density, traversal, visual fidelity, and 60 FPS streaming before expanding outward in M9.

### Spatial Coordinate Hierarchy

| Tier | Dimensions | Purpose |
| --- | --- | --- |
| **World** | Unbounded / 16+ km grid | Global 64-bit coordinate space, global lore map, region graph, solar/weather clock |
| **Region** | `2,048 m × 2,048 m` (4 × 4 Sectors) | Major thematic biome & narrative territory (e.g., *Verdant Resonance Highlands*, *Sunken Chronos Ruins*, *Aether-Spire Citadel*) |
| **Sector** | `512 m × 512 m` (8 × 8 Chunks) | Coarse streaming manifest unit, navigation tile group, mid/far vista terrain tile, persistence delta bucket |
| **Chunk** | `64 m × 64 m` leaf cell | Atomic unit of active physics heightfield, prop/landmark placement, procedural foliage batching, and interactive entity activation |

### Floating-Origin Rebasing (32-Bit GPU Precision Protection)
Both WebGPU (WGSL `f32`) and WebGL2 (`highp float`) execute vertex math in IEEE-754 32-bit floating point. Beyond ~4,000–8,000 meters from `(0, 0, 0)`, `f32` mantissa precision degrades past ~0.5–1.0 mm, causing visible character animation jitter, camera shake, and Z-fighting on architectural trim.

- **Authoritative position:** Stored in ECS as `(sectorX: int32, sectorZ: int32, localPos: Float32Vector3)` (or 64-bit JS `number` world coordinates).
- **Render/Physics local frame:** Three.js scene objects and the active Rapier `World` operate near `(0, 0, 0)`. Whenever the player crosses `>= 512 m` from the current local origin, `WorldEngine` fires an atomic `PreUpdate` barrier (`world:origin-rebased(shiftVec)`), shifting active chunk roots, dynamic rigid bodies, camera rig, and particle ribbon buffers by `-shiftVec` in < 0.2 ms with zero visual discontinuity.

---

## 4.2 Supporting All Seven AR0XIA Environment Archetypes

The world architecture natively supports all seven vision pillars from Master Prompt §2 within one unified streaming model:

| # | Environment Archetype | Architectural Representation |
| --- | --- | --- |
| 1 | **Lush forests & grasslands** | CDLOD heightfield + biome splat masks + GPU-instanced grass blades (wind + player bend) + multi-LOD stylized anime canopy trees (`InstancedMesh` -> billboard/octahedral impostor at > 350 m). |
| 2 | **Mountains, cliffs & caves** | Base heightfield for macro mountain slopes + triplanar rock shaders (zero UV stretch on 80° cliffs) + modular handcrafted cliff-overhang `.glb` kits + **terrain hole masks** seamlessly opening into subterranean cave meshes. |
| 3 | **Rivers, lakes, waterfalls & coastlines** | Catmull-Rom spline river meshes (carving terrain height & clearing grass via SDF masks) with flow-mapped TSL water; planar lake/coastline sheets with depth-absorption color ramps & shoreline foam; vertical waterfall meshes + pooled mist emitters. |
| 4 | **Ancient civilizations & mysterious ruins** | Handcrafted landmark anchors built from modular kitbashed `.glb` stone kits (weathered arches, monoliths, carved reliefs, mossy stairs) merged via `BatchedMesh` / `InstancedMesh` + Rapier static trimesh/convex colliders. |
| 5 | **Villages, settlements & large cities** | High-density sectors with tighter occlusion zones, shared architectural trim-sheet KTX2 atlases, interior/courtyard sightline blockers, and scheduled ambient NPCs with distance crowd LOD. |
| 6 | **Futuristic architecture & advanced technology** | Clean geometric hard-surface `.glb` modules (metallic/anisotropic TSL shaders, emissive energy conduits driving selective HDR bloom, animated holographic/kinetic shader nodes) juxtaposed harmoniously against ancient stone and nature. |
| 7 | **Hidden exploration & underground environments** | **Portal / Zone Streaming Cells:** Cave mouths, ruin elevators, and underground tech vaults use S-bend or airlock sightline transitions. Crossing the portal threshold suspends overworld surface foliage/vistas (freeing GPU draw calls & VRAM) while streaming underground chunks seamlessly without a loading screen. |

---

## 4.3 World Streaming Architecture & Seamless Transitions

### Concentric Ring Streaming Policy
Streaming is driven continuously by `focusPoint = playerPos + clamp(playerVelocity * 2.5s, 48m)` so chunks ahead of a sprinting or gliding character prefetch before arrival:

```
                       ┌───────────────────────────────────────────┐
                       │  RING 3: Horizon / Skybox Skirt (512m–2km)│
                       │  Coarse CDLOD terrain + landmark LOD3     │
                       │  ┌─────────────────────────────────────┐  │
                       │  │ RING 2: Mid Visual Ring (128m–512m) │  │
                       │  │ Terrain LOD1-2, Instanced trees/    │  │
                       │  │ rocks, landmark LOD1-2, NO physics  │  │
                       │  │  ┌───────────────────────────────┐  │  │
                       │  │  │ RING 1: Active Sim (0–128m)   │  │  │
                       │  │  │ 5×5 Chunks (320m×320m window) │  │  │
                       │  │  │ LOD0-1, Grass, Rapier Physics,│  │  │
                       │  │  │ AI/NPCs, Triggers, 3D Audio   │  │  │
                       │  │  └──────────────▲────────────────┘  │  │
                       │  └─────────────────┼───────────────────┘  │
                       └────────────────────┼──────────────────────┘
                                         Player
```

### Spatial Hysteresis & Anti-Thrashing
To prevent rapid load/unload spikes when a player strafes back and forth across a 64 m chunk border during combat:
- **Load radius (`R_in`):** e.g., `128 m` for Ring 1 active simulation.
- **Demote/Unload radius (`R_out`):** `R_in + 32 m` (`160 m`), paired with a **minimum 12-second LRU grace timer** before GPU asset handles are released.

### Off-Thread Worker Pipeline & Frame-Budgeted Mounting
1. **Priority Scheduler (Main Thread, < 0.1 ms):** Scores pending chunk jobs by `distanceToFocus - dot(dirToChunk, moveDir) * velocityBias` and issues abortable `AbortController` tokens (if the player turns 180°, stale far requests abort before decoding).
2. **Streaming Worker Pool (1–2 Web Workers):**
   - Fetches compressed `.glb` / `.ktx2` / binary height+biome tiles (cached in HTTP Cache / IndexedDB).
   - Runs Meshopt decompression, Basis/KTX2 transcoding, terrain skirt/normal generation, and seeded Poisson/grid foliage transform matrix buffer (`Float32Array`) assembly.
   - Posts ready typed arrays back to the main thread via zero-copy `Transferable` ownership transfer.
3. **Time-Sliced GPU Mount Queue (Main Thread `PreUpdate`, <= 1.5 ms/frame):**
   - Uploads at most `N` textures/buffers per frame, calls `renderer.compileAsync(mesh, camera, scene)` before setting `visible = true`, and registers Rapier colliders in batches.
   - Smooth dithered alpha-fade (`0.35 s` screen-space Bayer/blue-noise dither in TSL) masks LOD transitions and foliage fade-in so objects never "pop" harshly.

---

## 4.4 Terrain, Culling & LOD Architecture

### CDLOD Quadtree Terrain [ref 9]
- **Single Reusable Patch Grid:** Rather than storing unique vertex buffers for hundreds of terrain chunks, the GPU holds **one static `65 × 65` grid mesh** instanced across active quadtree nodes (`64 m` leaf up to `1,024 m` coarse vista nodes).
- **Vertex-Shader Height Sampling & Geomorphing:** Each node samples the region heightmap array/atlas in the TSL vertex shader and continuously morphs edge vertices toward the coarser parent grid across the outer 15% of each LOD ring, eliminating sudden terrain popping and T-junction cracks (backed by 2 m vertical perimeter skirts as failsafe).
- **Exact Physics Parity:** Active Ring 1 (`64 m × 64 m`) chunks feed the identical `65 × 65` quantized `Float32Array` height grid into `RAPIER.ColliderDesc.heightfield(64, 64, heights, scale)`. Character feet never hover above or sink into terrain. Where a cave hole mask is active, that chunk switches to a baked static trimesh collider with the cave aperture open.

### Multi-Stage Visibility & Culling Pipeline [refs 8, 9]
Open-world browser rendering lives or dies by how little invisible geometry reaches the GPU:
1. **Stage 1 — Sector/Chunk Spatial Cull (CPU):** Inactive chunks and underground cells behind closed portals are not in the active render list at all.
2. **Stage 2 — Bounding-Sphere Frustum Culling (Three.js native):** Eliminates chunks, landmark batches, and character rigs outside the camera frustum (with shadow-caster frustum padding so off-screen cliff towers still cast shadows onto the player).
3. **Stage 3 — Discrete & Continuous LOD (`THREE.LOD` + CDLOD):**
   - **LOD0 (0–35 m):** Full anime silhouette detail, bevels, animated foliage wind.
   - **LOD1 (35–100 m):** ~45–50% triangles (`gltf-transform simplify`), simplified shader (no micro-normal/rim), static morphs [ref 10].
   - **LOD2 (100–300 m):** ~15–20% triangles, merged material atlas, no shadow casting for small props.
   - **LOD3 (300 m+):** Coarse silhouette mesh (landmarks/ruins/spires) or cross-billboard/octahedral impostor (trees).
4. **Stage 4 — Instance & Occlusion Culling:**
   - **WebGPU path:** `ComputeInstanceCulling` shader tests tens of thousands of grass/shrub/rock instance bounding spheres against the camera frustum (and optional Hi-Z depth pyramid from the previous frame for mountain/city wall occlusion), writing visible transforms to an indirect/compacted instance buffer — **10–100× faster** than CPU per-instance checks [ref 9].
   - **WebGL2 fallback path:** Instances are pre-bucketed into `32 m × 32 m` spatial sub-patches (`InstancedMesh` per patch); Three.js frustum-culls an entire 1,500-blade grass patch with **one** bounding-sphere check on CPU.

---

## 4.5 Hybrid Handcrafted + Procedural Generation Strategy

AR0XIA strictly separates **what must feel authored by human designers** from **what procedural algorithms do better**:

| Authoritative Handcrafted Layer | Deterministic Seeded Procedural Layer |
| --- | --- |
| Macro region silhouette, vistas, sightlines, golden-path composition | Micro-terrain erosion detail, strata noise, pebble/soil normal variation |
| Cities, villages, ancient ruins, futuristic towers, boss arenas, caves | Grass carpets, wildflowers, ferns, undergrowth, fallen branches, scree rocks |
| Spline paths for rivers, waterfalls, roads, bridges, coastlines | Forest species clustering (canopy -> understory -> moss rings around trunks) |
| Quest locations, puzzles, chests, lore tablets, enemy camp compositions | Subtle per-instance scale, yaw/tilt, and wind/color tint variation |

### Deterministic Seeded Scatter Pipeline (Zero Storage Bloat)
We do **not** ship megabytes of serialized transform arrays for 500,000 blades of grass over the network:
1. Each chunk stores only compact inputs: `chunkSeed = hash(worldSeed, chunkX, chunkZ)`, heightmap, biome weight splat, and signed-distance/mask channel for handcrafted exclusions (roads, water, building footprints).
2. The Streaming Worker runs a deterministic seeded scatter pass:
   $$\text{Density}(x, z) = \text{BiomeMask}(x, z) \times \text{SlopeFilter}(\nabla h) \times \text{AltitudeFilter}(h) \times (1 - \text{ExclusionMask}(x, z))$$
3. Because the PRNG is 100% deterministic, every client regenerates the exact same rock, tree, and flower layout down to the millimeter — including deterministic static colliders on large tree trunks and boulders!
4. Artists can still place explicit **override stamps** (e.g. a hero sakura/spirit tree on a shrine cliff or cleared arena circle) that supersede procedural rules cleanly.

---

## 4.6 World Persistence & Strict Memory Management

### Delta-Only World Persistence
Because both handcrafted chunk manifests and seeded procedural placements are deterministic, **unchanged world state requires zero bytes in save files**:
- Persistent state is partitioned by `regionId -> sectorId -> WorldDeltaRecord`:
  - `collectedNodeIds: BitSet / string[]` (one-time relics, chests, lore shards)
  - `respawnTimers: Record<spawnId, unixTimestamp>` (harvestable resources, elite camps)
  - `mechanismStates: Record<entityKey, number>` (unlocked ruin gates, powered futuristic conduits, lowered water levels)
- Even across 20+ regions and thousands of interactables, total compressed world delta remains **< 100–250 KB** in `IndexedDB`.

### Hard Memory Budgeting & Leak-Proof Lifecycle
Browser tabs cannot query exact free physical VRAM, so AR0XIA tracks **accounted GPU byte estimates** inside `AssetManager` (exact formula from texture dimensions × KTX2 block size × mip chain `1.33×` + vertex/index `byteLength`):

| Resource Pool | Recommended PC Soft Cap | Minimum PC / Mobile Cap | Eviction Policy |
| --- | --- | --- | --- |
| Terrain Height + Biome Maps | 96 MB | 40 MB | Ring-distance eviction outside Ring 3 |
| Environment & Landmark KTX2 Textures | 512 MB | 160 MB | Ref-counted LRU; drop top mip (`mip >= 1`) on Low/Mobile |
| Geometries & Instance Buffers | 192 MB | 64 MB | Ref-counted per chunk; immediate `geometry.dispose()` at ref=0 |
| Character, NPC, Combat & VFX Pool | 256 MB | 80 MB | Persistent core player pool + LRU encounter pool |
| Audio Decoded Buffers | 64 MB | 24 MB | Stream long music/ambience via compressed chunks; pool short SFX |
| **Total Accounted GPU/Media Budget** | **~1.12 GB** | **~368 MB** | Hard watermark triggers immediate zero-ref LRU purge |

**Mandatory Disposal Invariant:** Every chunk holds a `ChunkResourceScope` list of `AssetHandle`s, chunk-local `InstancedMesh` buffers, and Rapier `ColliderHandle`s. Calling `chunkScope.dispose()` releases every handle atomically and asserts `orphanCount === 0` in development builds.
