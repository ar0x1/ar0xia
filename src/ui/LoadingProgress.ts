/** Stage-based boot progress; not a claim of global byte completion. */
export class LoadingProgress {
  public fraction = 0;
  public complete = false;
  public advance(fraction: number): boolean {
    if (this.complete || !Number.isFinite(fraction) || fraction < this.fraction)
      return false;
    this.fraction = Math.max(0.08, Math.min(1, fraction));
    return true;
  }
  public finish(): void {
    this.fraction = 1;
    this.complete = true;
  }
}
