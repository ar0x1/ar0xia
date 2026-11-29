import type { RpgState, Stats } from "./RpgTypes";
export const LEVEL_CURVE = [
  0, 120, 320, 620, 1040, 1600, 2320, 3220, 4320, 5640,
] as const;
export function levelForXp(xp: number): number {
  return LEVEL_CURVE.filter((n) => xp >= n).length;
}
export class ProgressionService {
  public constructor(
    private state: RpgState,
    private changed: () => void,
    private onLevel: (level: number) => void,
  ) {}
  public get level(): number {
    return levelForXp(this.state.xp);
  }
  public addXp(amount: number): void {
    if (!Number.isInteger(amount) || amount < 0) return;
    const before = this.level;
    this.state.xp = Math.min(100000, this.state.xp + amount);
    for (let level = before + 1; level <= this.level; level++)
      this.onLevel(level);
    this.changed();
  }
  public stats(bonuses: Stats): Stats {
    return {
      maxHealth: 240 + (this.level - 1) * 24 + bonuses.maxHealth,
      attack: 22 + (this.level - 1) * 4 + bonuses.attack,
      defense: (this.level - 1) * 2 + bonuses.defense,
    };
  }
}
