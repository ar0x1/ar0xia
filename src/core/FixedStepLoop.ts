export interface FixedStepLoopCallbacks {
  onIdleUpdate?: (frameDtSec: number) => void;
  onPreUpdate?: (frameDtSec: number) => void;
  onFixedUpdate: (fixedDtSec: number, tickCount: number) => void;
  onPostUpdate?: (frameDtSec: number, alpha: number) => void;
  onRender: (alpha: number) => void;
}

export interface FixedStepLoopOptions {
  readonly fixedTimestepHz: number;
  readonly maxSubSteps: number;
  readonly maxFrameDeltaSec: number;
  readonly sampleWindowSize?: number;
  readonly nowMs?: () => number;
}

export interface LoopMetricsSnapshot {
  readonly fps: number;
  readonly avgFrameMs: number;
  readonly p95FrameMs: number;
  readonly lastUpdateMs: number;
  readonly lastRenderMs: number;
  readonly fixedTicksTotal: number;
  readonly framesTotal: number;
  readonly clampedFramesTotal: number;
  readonly fixedDtSec: number;
}

/**
 * Deterministic fixed-timestep simulation accumulator with variable-rate render interpolation.
 * Uses pre-allocated typed ring buffers so hot-loop frame execution allocates zero JS objects.
 */
export class FixedStepLoop {
  public readonly fixedDtSec: number;
  public readonly maxSubSteps: number;
  public readonly maxFrameDeltaSec: number;

  private readonly callbacks: FixedStepLoopCallbacks;
  private readonly nowMs: () => number;
  private readonly frameSamplesMs: Float32Array;
  private readonly scratchSortMs: Float32Array;
  private readonly windowCapacity: number;

  private sampleCursor = 0;
  private sampleCount = 0;
  private accumulatorSec = 0;
  private lastTimestampMs: number | null = null;
  private running = false;
  public simulationPaused = false;
  public fpsCap = 0;
  private fixedTicksTotal = 0;
  private framesTotal = 0;
  private clampedFramesTotal = 0;
  private lastUpdateMs = 0;
  private lastRenderMs = 0;

  private readonly metricsOut: {
    fps: number;
    avgFrameMs: number;
    p95FrameMs: number;
    lastUpdateMs: number;
    lastRenderMs: number;
    fixedTicksTotal: number;
    framesTotal: number;
    clampedFramesTotal: number;
    fixedDtSec: number;
  };

  public constructor(
    options: FixedStepLoopOptions,
    callbacks: FixedStepLoopCallbacks,
  ) {
    const hz = Math.max(1, options.fixedTimestepHz);
    this.fixedDtSec = 1 / hz;
    this.maxSubSteps = Math.max(1, Math.floor(options.maxSubSteps));
    this.maxFrameDeltaSec = Math.max(this.fixedDtSec, options.maxFrameDeltaSec);
    this.windowCapacity = Math.max(8, options.sampleWindowSize ?? 120);
    this.frameSamplesMs = new Float32Array(this.windowCapacity);
    this.scratchSortMs = new Float32Array(this.windowCapacity);
    this.callbacks = callbacks;
    this.nowMs =
      options.nowMs ??
      (() =>
        typeof performance !== "undefined" ? performance.now() : Date.now());

    this.metricsOut = {
      fps: 0,
      avgFrameMs: 0,
      p95FrameMs: 0,
      lastUpdateMs: 0,
      lastRenderMs: 0,
      fixedTicksTotal: 0,
      framesTotal: 0,
      clampedFramesTotal: 0,
      fixedDtSec: this.fixedDtSec,
    };
  }

  public get isRunning(): boolean {
    return this.running;
  }

  public start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTimestampMs = null;
  }

  public stop(): void {
    this.running = false;
    this.lastTimestampMs = null;
  }

  public resetAccumulator(): void {
    this.accumulatorSec = 0;
    this.lastTimestampMs = null;
  }

  /**
   * Entry point invoked by the active frame scheduler (`renderer.setAnimationLoop` or `rAF`).
   */
  public onAnimationFrame = (timestampMs: number): void => {
    if (!this.running) return;

    if (this.lastTimestampMs === null) {
      this.lastTimestampMs = timestampMs;
      // Render initial frame at current state without advancing elapsed delta.
      this.stepInternal(0);
      return;
    }

    const rawDeltaMs = Math.max(0, timestampMs - this.lastTimestampMs);
    if (this.fpsCap > 0 && rawDeltaMs < 1000 / this.fpsCap - 0.5) return;
    this.lastTimestampMs = timestampMs;
    this.recordFrameSample(rawDeltaMs);
    this.stepInternal(rawDeltaMs * 0.001);
  };

  /**
   * Deterministic manual step helper for headless unit tests.
   */
  public advanceByMs(deltaMs: number): { subStepsRun: number; alpha: number } {
    const safeDeltaMs = Math.max(0, deltaMs);
    this.recordFrameSample(safeDeltaMs);
    return this.stepInternal(safeDeltaMs * 0.001);
  }

  private stepInternal(rawDeltaSec: number): {
    subStepsRun: number;
    alpha: number;
  } {
    let clampedDeltaSec = rawDeltaSec;
    if (clampedDeltaSec > this.maxFrameDeltaSec) {
      clampedDeltaSec = this.maxFrameDeltaSec;
      this.clampedFramesTotal += 1;
    }

    const updateStartMs = this.nowMs();

    if (this.simulationPaused) {
      this.accumulatorSec = 0;
      this.callbacks.onIdleUpdate?.(clampedDeltaSec);
      this.callbacks.onRender(1);
      this.lastUpdateMs = 0;
      this.lastRenderMs = this.nowMs() - updateStartMs;
      this.framesTotal++;
      return { subStepsRun: 0, alpha: 1 };
    }
    this.callbacks.onPreUpdate?.(clampedDeltaSec);

    this.accumulatorSec += clampedDeltaSec;
    let subSteps = 0;

    while (
      this.accumulatorSec >= this.fixedDtSec &&
      subSteps < this.maxSubSteps
    ) {
      this.fixedTicksTotal += 1;
      this.callbacks.onFixedUpdate(this.fixedDtSec, this.fixedTicksTotal);
      this.accumulatorSec -= this.fixedDtSec;
      subSteps += 1;
    }

    // Spiral-of-death guard: discard excess remainder if maxSubSteps was hit.
    if (
      subSteps === this.maxSubSteps &&
      this.accumulatorSec >= this.fixedDtSec
    ) {
      this.accumulatorSec = 0;
      this.clampedFramesTotal += 1;
    }

    const alpha = this.accumulatorSec / this.fixedDtSec;
    this.callbacks.onPostUpdate?.(clampedDeltaSec, alpha);

    const updateEndMs = this.nowMs();
    this.lastUpdateMs = updateEndMs - updateStartMs;

    this.callbacks.onRender(alpha);

    const renderEndMs = this.nowMs();
    this.lastRenderMs = renderEndMs - updateEndMs;
    this.framesTotal += 1;

    return { subStepsRun: subSteps, alpha };
  }

  private recordFrameSample(deltaMs: number): void {
    if (deltaMs <= 0) return;
    this.frameSamplesMs[this.sampleCursor] = deltaMs;
    this.sampleCursor = (this.sampleCursor + 1) % this.windowCapacity;
    if (this.sampleCount < this.windowCapacity) {
      this.sampleCount += 1;
    }
  }

  /**
   * Computes rolling timing statistics on demand (e.g. 4 Hz UI telemetry poll).
   */
  public getMetricsSnapshot(): LoopMetricsSnapshot {
    let sumMs = 0;
    for (let i = 0; i < this.sampleCount; i += 1) {
      const val = this.frameSamplesMs[i] ?? 0;
      sumMs += val;
      this.scratchSortMs[i] = val;
    }

    const avgFrameMs = this.sampleCount > 0 ? sumMs / this.sampleCount : 0;
    const fps = avgFrameMs > 0.0001 ? 1000 / avgFrameMs : 0;

    let p95FrameMs = 0;
    if (this.sampleCount > 0) {
      const subView = this.scratchSortMs.subarray(0, this.sampleCount);
      subView.sort();
      const p95Index = Math.min(
        this.sampleCount - 1,
        Math.floor(this.sampleCount * 0.95),
      );
      p95FrameMs = subView[p95Index] ?? avgFrameMs;
    }

    this.metricsOut.fps = fps;
    this.metricsOut.avgFrameMs = avgFrameMs;
    this.metricsOut.p95FrameMs = p95FrameMs;
    this.metricsOut.lastUpdateMs = this.lastUpdateMs;
    this.metricsOut.lastRenderMs = this.lastRenderMs;
    this.metricsOut.fixedTicksTotal = this.fixedTicksTotal;
    this.metricsOut.framesTotal = this.framesTotal;
    this.metricsOut.clampedFramesTotal = this.clampedFramesTotal;
    return this.metricsOut;
  }
}
