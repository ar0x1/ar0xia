import type { World } from './World';

export type SystemPhase = 'preUpdate' | 'fixedUpdate' | 'postUpdate' | 'render';

export interface SystemTickContext {
  /** Frame delta (seconds) in preUpdate/postUpdate, or fixedDtSec in fixedUpdate. */
  dtSec: number;
  /** Render interpolation alpha in [0, 1). */
  alpha: number;
  /** Monotonic fixed-step tick index. */
  fixedTick: number;
}

export interface ISystem {
  readonly id: string;
  readonly phase: SystemPhase;
  readonly priority?: number;
  init?(world: World): void;
  execute(world: World, context: SystemTickContext): void;
  dispose?(world: World): void;
}
