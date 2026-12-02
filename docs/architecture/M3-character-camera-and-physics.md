# AR0XIA — M3 Architecture: Playable Anime Character, Third-Person Camera & Physics

**Milestone:** M3 (`v0.3.0`)\
**Status:** Verified & Complete

---

## 1. System Architecture & Frame Execution Order

M3 introduces playable third-person action-RPG locomotion, skeletal character animation, and SIMD WASM rigid-body/character physics while keeping **strict decoupling** between physics, character movement state, visual skeletal rig, and camera systems:

```text
InputManager.pollFrame()   [pre-loop]
  │
  ├─► preUpdate:
  │     └─ DiagnosticCameraSystem (priority 10, active ONLY when CameraMode === 'free-orbit')
  │
  ├─► fixedUpdate (60 Hz deterministic accumulator):
  │     ├─ 10: CharacterControllerSystem  ──► computes camera-relative velocity, jump/gravity,
  │     │                                      smooth yaw, state machine, & Rapier KCC move
  │     ├─ 20: PhysicsWorld               ──► steps Rapier SIMD world & updates kinematic bodies
  │     └─ 40: EnvironmentFloatSystem     ──► M2 floating resonance crystals
  │
  ├─► postUpdate (display-rate, interpolated by FixedStepLoop alpha ∈ [0, 1)):
  │     ├─ 10: CharacterVisualSyncSystem  ──► lerps prev→curr pose + steps AnimationMixer
  │     ├─ 30: ThirdPersonCameraSystem    ──► orbits, zooms, sphere-casts obstacles, updates camera
  │     └─ 45: LightingAndAtmosphereSystem──► updates sky dome & sun shadow camera around player
  │
  └─► render:
        └─ RendererService (WebGPU / WebGL2 auto-fallback)
```

### Decoupling Guarantees
- **Visual Rig ↔ Controller/Physics:** `CharacterControllerSystem` reads `InputManager` + camera yaw and writes pure numeric ECS components (`CharacterTransformComponent`, `CharacterStateComponent`). It has **zero** imports or references to `THREE.SkinnedMesh` or `CharacterVisualRig`.
- **Camera ↔ Character:** `ThirdPersonCameraSystem` depends only on the narrow `ICameraTargetProvider` interface (`getInterpolatedFootPosition`, `isGrounded`) plus `PhysicsWorld` obstruction queries.

---

## 2. Character Controller Design (`src/character/`)

- **`CharacterStates.ts`:**
  - Active M3 states: `'idle' | 'walk' | 'run' | 'sprint' | 'jump' | 'fall' | 'land'`.
  - Reserved M4–M6 action-RPG states (`FutureActionStateId`): `'dodge' | 'climb' | 'swim' | 'combat' | 'ability' | 'interact' | 'stunned' | 'knockback'`.
  - Extensibility contract: Future gameplay systems register an `ICharacterStateOverrideHandler` via `controller.registerStateOverride(handler)` and invoke `controller.triggerStateOverride('dodge')` without refactoring M3 locomotion.
- **`CharacterControllerSystem.ts`:**
  - **Camera-Relative 8-Way & Analog Movement:** Projects normalized `(moveX, moveY)` onto the active camera's horizontal forward/right basis (`(-sinYaw, -cosYaw)` / `(cosYaw, -sinYaw)`). Diagonal keyboard vectors are unit-normalized (`inputMag <= 1.0`) while analog thumbstick magnitudes `< 0.55` naturally blend into `walk`.
  - **Tuned Speeds & Inertial Acceleration:**
    - `walkSpeedMps = 2.4 m/s`, `runSpeedMps = 5.8 m/s`, `sprintSpeedMps = 8.8 m/s`.
    - Ground acceleration `36 m/s²`, ground deceleration `42 m/s²`, air steering `14 m/s²`.
  - **Responsive Jump, Gravity & Landing:**
    - `jumpVelocityMps = 8.8 m/s`, `gravityMps2 = 24.0 m/s²` (`~1.61 m` apex), `coyoteTimeSec = 0.12 s`, `jumpBufferSec = 0.12 s`, brief `'land'` recovery window (`0.13 s`) emitting typed `character:landed` events.
  - **Smooth Character Orientation:** Shortest-arc angular velocity clamping (`groundTurnSpeedRadSec = 13.5 rad/s`, `airTurnSpeedRadSec = 6.5 rad/s`) smoothly turns `+Z` character forward toward world movement direction with zero 180° wraparound snapping.

---

## 3. Third-Person Spring-Arm Camera (`src/character/ThirdPersonCameraSystem.ts`)

- **Orbit & Framing:** Over-shoulder / centered framing (`pivotHeightM = 1.42 m`, `shoulderOffsetM = 0.22 m`, `lookAtHeightOffsetM = 0.08 m`).
- **Pitch Clamping:** Clamped strictly to `[-20.6°, +70.0°]` (`[-0.36, +1.22] rad`) preventing ground-flip or zenith gimbal lock.
- **Scroll-Wheel Zoom:** Target boom distance clamped to `[1.75 m, 9.50 m]` (default `4.60 m`) with frame-rate-independent exponential smoothing (`zoomSmoothingHz = 12`).
- **Obstacle Avoidance (Anti-Clip):** Casts both a Rapier ray and a `0.20 m` sphere (`PhysicsWorld.castCameraObstruction`, filtered to `GROUPS_CAMERA_OCCLUDER`) from the shoulder pivot toward the desired camera position.
  - Pull-in rate (`32 Hz`) prevents clipping into walls, arches, cliffs, or terrain hills.
  - Relax-out rate (`7.5 Hz`) smoothly restores user zoom distance after clearing obstacles without popping.

---

## 4. Input Mapping & Controls (`src/core/input/`)

Centralized in `DEFAULT_KEY_BINDINGS` (`KeyboardMouseAdapter.ts`) and runtime-rebindable via `adapter.setKeyBindings(partial)`:

| Action | Default PC Binding | Notes |
| --- | --- | --- |
| Move Forward / Back / Left / Right | `W` / `S` / `A` / `D` (or Arrow keys) | Unit-normalized 2D vector |
| Walk Modifier (Hold) | `Left Alt` / `Right Alt` / `Z` | Avoids browser-reserved `Ctrl+W` tab-close shortcut |
| Walk Modifier (Toggle) | `Caps Lock` | Toggles leisure walk mode on/off |
| Crouch (Hold) | `C` | 1.2m capsule, 1.6m/s crouch-walk; stand only with clear headroom |
| Sprint | `Left Shift` / `Right Shift` | Overrides walk mode while moving |
| Jump | `Space` | Edge-triggered + `120 ms` jump buffer |
| Camera Look | Pointer Lock mouse move **or** Left-Click drag | Click viewport to lock pointer; `Esc` unlocks |
| Camera Zoom | Mouse Scroll Wheel | Smooth spring-arm distance zoom |
| Toggle Camera Mode | `M` | Switches `3RD PERSON` ↔ `FREE CAM` |
| Respawn / Reset | `R` | Respawns Wayfarer on courtyard pad (or resets Free Cam) |

- **Focus-Loss Safety:** `window.blur`, `document.visibilitychange`, and `pointercancel` immediately clear all held keys, drag states, and frame deltas (`resetAllStates()`).
- **Mobile Readiness:** Touch virtual thumbstick & action buttons in future milestones implement `IInputAdapter` (`poll()` returning `AdapterPollOutput`) with zero changes to `CharacterControllerSystem` or `ThirdPersonCameraSystem`.

---

## 5. Animation System (`src/animation/CharacterAnimationController.ts`)

- Wraps `THREE.AnimationMixer` on any humanoid `Object3D` root.
- Auto-binds glTF `AnimationClip` tracks by canonical alias tables for `idle`, `walk`, `run`, `sprint`, `jump`, `fall`, `land`, plus pre-wired slots for future M4–M6 states (`dodge`, `climb`, `swim`, `combat`, `ability`, `interact`, `stunned`, `knockback`).
- **Cross-Fade Blending:** Smooth `crossFadeTo(durationSec, false)` transitions (`0.18 s` idle, `0.16 s` locomotion, `0.09 s` jump/land). One-shot clips (`JumpStart`, `Land`) use `THREE.LoopOnce` with `clampWhenFinished = true`.
- **Anti-Foot-Sliding Synchronization:** Dynamically scales `action.timeScale` by `planarSpeedMps / authoredBaseSpeedMps` (`2.4 m/s` walk, `5.8 m/s` run, `8.8 m/s` sprint), clamped to `[0.55, 1.45]`.
- **Clean Disposal:** `dispose()` calls `mixer.stopAllAction()` and `mixer.uncacheRoot(root)`.

---

## 6. Physics Integration (`src/physics/`)

- **Engine:** `@dimforge/rapier3d-simd-compat@0.21.0` initialized asynchronously once during `EngineApp.boot()` (`vendor-rapier` chunk).
- **Collision Filtering (`CollisionGroups.ts`):**
  - `TERRAIN (1<<0)`, `STATIC_PROP (1<<1)`, `LOW_OBSTACLE (1<<2)`, `PLAYER (1<<3)`, `CAMERA_PROBE (1<<4)`, `SENSOR_TRIGGER (1<<5)`, `CHARACTER_HURTBOX (1<<6)`.
  - Low steps/curbs (`GROUPS_LOW_OBSTACLE`) collide with the player capsule without jerking the overhead camera boom (`GROUPS_CAMERA_OCCLUDER` excludes `LOW_OBSTACLE` and `PLAYER`).
- **Character Capsule (`CharacterPhysicsController`):**
  - Total height `1.72 m` (`radius = 0.32 m`, `halfHeight = 0.54 m`), `skinOffset = 0.02 m`.
  - `maxSlopeClimbAngle = 46°`, `minSlopeSlideAngle = 50°`, `enableAutostep(0.38 m, 0.24 m, false)`, `enableSnapToGround(0.32 m)`.
- **Environment Colliders (`AnimeEnvironmentScene` & `MovementTestCourse`):**
  - Exact `128 × 128` (`240 m × 240 m`) `ColliderDesc.trimesh` built from `TerrainHeightfield`.
  - Static colliders for all 7 river ford stepping stones, boulders, Sanctuary & Shrine `.glb` plinths/pillars/lintels, colonnade pillars, and all `MovementTestCourse` pads, graded ramps (`16°`, `30°`, `42°`, `58°`), stairs (`3 × 0.26 m`), elevated jump platforms (`+0.85 m`, `+1.65 m`, `+2.45 m`), pillars, overhead arch, and occlusion wall.

---

## 7. Character Asset Pipeline & Seamless Replacement Specification

### Current Asset: `public/assets/models/ar0xia-wayfarer-prototype.glb`
- **Classification:** Original rigged anime humanoid **Wayfarer Prototype** (`517,032` bytes), deterministically generated via `scripts/generate-m3-character.mjs` (`npm run generate:assets`). Zero copyrighted or extracted third-party IP.
- **Skeleton (`20` bones):** `Hips`, `Spine`, `Chest`, `Neck`, `Head`, `HairBack`, `ScarfTail`, `CapeBack`, `Shoulder_L/R`, `UpperArm_L/R`, `ForeArm_L/R`, `Thigh_L/R`, `Shin_L/R`, `Foot_L/R`.
- **Authored Clips (`7`):** `Idle`, `Walk`, `Run`, `Sprint`, `JumpStart`, `Airborne`, `Land`.
- **Skinned Cloning & Shading:** Cloned via `EnvironmentAssetPipeline.instantiateSkinnedGltfScene` (`SkeletonUtils.clone`) and shaded via `MaterialLibrary.createAnimeCharacterMaterial` (preserving GPU vertex skinning + vertex colors + TSL Fresnel sky-rim highlight).

### Drop-In Production Character Replacement Checklist
To replace the M3 Wayfarer prototype with a final production anime character `.glb` with zero controller or physics code changes:
1. Export a glTF 2.0 `.glb` standing upright (`+Y` up), facing **`+Z` forward**, feet resting at **`Y = 0.00 m`**, total height **`~1.65–1.78 m`**.
2. Include animations named (case-insensitive) `Idle`, `Walk`, `Run`, `Sprint`, `JumpStart` (or `Jump`), `Airborne` (or `Fall`), and `Land` — or pass custom clip aliases to `CharacterAnimationController`.
3. Update `ENVIRONMENT_ASSET_MANIFEST.models.wayfarerPrototype.url` in `src/assets/EnvironmentAssetPipeline.ts` (or pass `{ assetEntry }` to `new CharacterVisualRig(...)`).


## M9 integration note (current runtime)

M9 keeps the existing character, camera, physics and input engine. Shared terrain sampling covers connected extensions; real grounded northern/eastern boundary traversal was verified. No new traversal class, swimming or touch control scheme is implied.

See [connected region/content architecture](M9-connected-regions.md), [complete world catalogue](../M9-world-content-catalogue.md), [M8 report](../M8-completion-report.md) and [M9 evidence/limits](../M9-performance-and-QA.md). Historical milestone counts above describe their original delivery, not an instruction to remove later content.
