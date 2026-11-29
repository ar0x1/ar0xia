/** Debt-based cadence for calm background work only. Combat callers bypass it immediately. */
export class DistanceCadence {
  private debt = 0;
  public skipped = 0;
  public take(dt: number, distance: number, responsive: boolean): number {
    if (responsive || distance <= 75) {
      this.debt = 0;
      return dt;
    }
    this.debt += dt;
    const interval = distance <= 160 ? 0.1 : 0.5;
    if (this.debt + 1e-9 < interval) {
      this.skipped++;
      return 0;
    }
    const elapsed = Math.min(0.5, this.debt);
    this.debt = 0;
    return elapsed;
  }
}
