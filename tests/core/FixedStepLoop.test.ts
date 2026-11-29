import { describe, expect, it } from 'vitest';
import { FixedStepLoop } from '../../src/core/FixedStepLoop';

describe('FixedStepLoop', () => {
  it('executes exact fixed 60 Hz ticks and computes render interpolation alpha', () => {
    let fixedCount = 0;
    let lastAlpha = -1;
    let renderCount = 0;

    const loop = new FixedStepLoop(
      {
        fixedTimestepHz: 60,
        maxSubSteps: 4,
        maxFrameDeltaSec: 0.1,
      },
      {
        onFixedUpdate: () => {
          fixedCount += 1;
        },
        onRender: (alpha) => {
          lastAlpha = alpha;
          renderCount += 1;
        },
      },
    );

    // 25 ms = 1 full 16.6667 ms tick + 8.3333 ms remainder -> alpha ~ 0.5
    const step1 = loop.advanceByMs(25);
    expect(step1.subStepsRun).toBe(1);
    expect(fixedCount).toBe(1);
    expect(renderCount).toBe(1);
    expect(lastAlpha).toBeCloseTo(0.5, 2);

    // Next 10 ms brings accumulator to ~18.333 ms -> 1 more fixed tick, alpha ~ 0.1
    const step2 = loop.advanceByMs(10);
    expect(step2.subStepsRun).toBe(1);
    expect(fixedCount).toBe(2);
    expect(lastAlpha).toBeCloseTo(0.1, 2);
  });

  it('clamps huge background-tab delta spikes to prevent spiral-of-death', () => {
    let fixedCount = 0;

    const loop = new FixedStepLoop(
      {
        fixedTimestepHz: 60,
        maxSubSteps: 4,
        maxFrameDeltaSec: 0.1,
      },
      {
        onFixedUpdate: () => {
          fixedCount += 1;
        },
        onRender: () => {},
      },
    );

    // Simulate a 5,000 ms background tab pause
    const result = loop.advanceByMs(5000);
    expect(result.subStepsRun).toBe(4);
    expect(fixedCount).toBe(4);
    expect(result.alpha).toBe(0);

    const metrics = loop.getMetricsSnapshot();
    expect(metrics.clampedFramesTotal).toBeGreaterThanOrEqual(1);
  });

  it('computes rolling FPS and p95 frame time from steady samples', () => {
    const loop = new FixedStepLoop(
      {
        fixedTimestepHz: 60,
        maxSubSteps: 4,
        maxFrameDeltaSec: 0.1,
      },
      {
        onFixedUpdate: () => {},
        onRender: () => {},
      },
    );

    for (let i = 0; i < 60; i += 1) {
      loop.advanceByMs(16.6667);
    }

    const metrics = loop.getMetricsSnapshot();
    expect(metrics.fps).toBeCloseTo(60, 0);
    expect(metrics.avgFrameMs).toBeCloseTo(16.67, 1);
    expect(metrics.p95FrameMs).toBeCloseTo(16.67, 1);
  });
});
