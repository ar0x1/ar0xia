# AR0XIA — M1 Core Runtime Architecture

> As-built architectural documentation for **Milestone M1: Project Foundation & Core Runtime**.
> Implements the approved M0 blueprint (`docs/M0-technical-research/03-system-architecture.md` & `08-first-implementation-specification.md`).

---

## 1. Architectural Overview & Dependency Layering

M1 establishes strict one-way dependency layering with zero circular imports and zero duplicated managers:

```text
main.ts
  └─► EngineApp (src/core/EngineApp.ts)
        ├─► EngineConfig          (src/config/)        — Immutable presets & runtime flags
        ├─► EventBus              (src/core/)          — Typed cross-system pub/sub & queue
        ├─► RuntimeErrorReporter  (src/core/)          — Window & GPU error boundary
        ├─► FixedStepLoop         (src/core/)          — 60 Hz simulation + render alpha
        ├─► World (ECS)           (src/core/ecs/)      — Generational entities, stores, stages
        ├─► InputManager          (src/core/input/)    — Context stack + physical adapters
        ├─► AssetManager          (src/assets/)        — Ref-counted resource lifecycle
        ├─► RendererService       (src/rendering/)     — Three.js WebGPU / WebGL2 context
        ├─► VerificationEnvironment & DiagnosticCameraSystem (src/rendering/)
        └─► UIShell & PerfDebugOverlay (src/ui/, src/debug/)
```

Lower layers (`config`, `core/ecs`, `core/EventBus`, `assets`) have **zero** knowledge of upper layers (`ui`, `VerificationEnvironment`).

---

## 2. Deterministic Frame Pipeline

Driven via `renderer.setAnimationLoop(loop.onAnimationFrame)` once `await rendererService.init()` completes:

1. **Frame Delta & Clamp:** Raw elapsed milliseconds since the previous frame are recorded into a pre-allocated `120`-sample `Float32Array` ring buffer and clamped to `maxFrameDeltaSec = 0.1 s` so tab switches never cause physics/simulation explosions.
2. **`preUpdate` Stage (once per display frame):**
   - `InputManager.pollFrame()` resets transient per-frame deltas, polls all registered `IInputAdapter`s (`KeyboardMouseAdapter` now; `TouchVirtualControlsAdapter` / `GamepadAdapter` ready), clamps movement vectors to the unit circle, and checks global utility triggers (`F3`, `P`, `G`).
   - Executes registered `preUpdate` ECS systems.
3. **`fixedUpdate` Stage (`0..4` steps per frame at exact `FIXED_DT = 1/60 s`):**
   - Snapshots `prev` transforms, advances deterministic simulation state (`CalibrationMotionFixedSystem` in M1; Rapier physics & gameplay in M3+), and flushes queued `EventBus` messages.
   - If `maxSubSteps = 4` is reached under heavy load, remaining accumulator fractional overflow is discarded (spiral-of-death guard).
4. **`postUpdate` Stage (once per display frame, `alpha = accumulator / FIXED_DT`):**
   - `TransformInterpolationSystem` linearly interpolates `lerp(prev, curr, alpha)` onto Three.js `Object3D` transforms for stutter-free motion on `60 Hz`, `120 Hz`, or `144 Hz` monitors.
   - `DiagnosticCameraSystem` updates damped spherical camera orbit, zoom, and focal panning.
5. **`render` Stage (once per display frame):**
   - Resets `renderer.info`, issues `renderer.render(scene, camera)`, snapshots exact per-frame `drawCalls`, `triangles`, and `memory` metrics, and polls `PerfDebugOverlay` (which updates DOM text nodes at most once every `250 ms`).

---

## 3. Rendering Backend & Fallback Mechanics

- AR0XIA imports exclusively from `'three/webgpu'` (`three@0.187.0`), avoiding bundling duplicate legacy `three.module.js` code while retaining both `WebGPUBackend` and `WebGLBackend`.
- When `backendPreference === 'auto'` (default), `WebGPURenderer` automatically selects WebGPU if a valid `GPUAdapter` is available and falls back to WebGL2 otherwise.
- As an extra defensive guarantee, if `await instance.init()` rejects during WebGPU initialization on a buggy driver, `RendererService` catches the error, logs a structured warning via `RuntimeErrorReporter`, and retries initialization with `forceWebGL: true`.
- Appending `?backend=webgl2` deterministically exercises the WebGL2 path on any machine.

---

## 4. Memory & Resource Disposal Contract

Browser WebGPU/WebGL resources (`BufferGeometry`, `Material`, `Texture`, shadow maps) are unmanaged by the JavaScript garbage collector. M1 enforces three rules:
1. **Tracked Registration:** Every runtime resource is acquired or registered through `AssetManager`, returning an idempotent `AssetHandle<T>`.
2. **Deterministic Ref-Counting:** Calling `handle.release()` decrements `refCount`; at `refCount === 0`, the resource's `dispose()` callback executes immediately and `accountedBytes` decrements.
3. **Clean Shutdown & HMR Safety:** `EngineApp.shutdown()` stops the animation loop, detaches `ResizeObserver` and window/document listeners, disposes `VerificationEnvironment`, clears ECS stores, disposes `RendererService`, and runs `AssetManager.disposeAll()` — wired to both `window.beforeunload` and `import.meta.hot.dispose`.


## M9 integration note (current runtime)

Runtime extension ownership now includes explicit Object3D instance disposal (Three r187), cancellable regional enemy source initialization and streamed static collider deregistration. Shared geometry/material ownership remains source-handle based.

See [connected region/content architecture](M9-connected-regions.md), [complete world catalogue](../M9-world-content-catalogue.md), [M8 report](../M8-completion-report.md) and [M9 evidence/limits](../M9-performance-and-QA.md). Historical milestone counts above describe their original delivery, not an instruction to remove later content.
