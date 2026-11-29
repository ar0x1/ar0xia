/** Dedicated procedural UI bus; bounded concurrent voices, gesture-unlocked, no media dependency. */
export class MenuAudio {
  private ctx: AudioContext | null = null;
  private bus: GainNode | null = null;
  private voices = new Set<OscillatorNode>();
  private last = 0;
  public gain = 0.4;
  public unlock(): void {
    try {
      if (!this.ctx && typeof AudioContext !== "undefined") {
        this.ctx = new AudioContext();
        this.bus = this.ctx.createGain();
        this.bus.connect(this.ctx.destination);
      }
      void this.ctx?.resume().catch(() => {});
    } catch {
      /* denied audio stays silent */
    }
  }
  public play(kind: "hover" | "confirm" | "back" | "tab"): void {
    const ctx = this.ctx,
      bus = this.bus;
    if (
      !ctx ||
      !bus ||
      ctx.state !== "running" ||
      this.gain === 0 ||
      this.voices.size >= 6 ||
      ctx.currentTime - this.last < 0.065
    )
      return;
    this.last = ctx.currentTime;
    const osc = ctx.createOscillator(),
      gain = ctx.createGain(),
      now = ctx.currentTime;
    const notes = [523.25, 587.33, 659.25, 783.99, 880];
    const hz =
      kind === "hover"
        ? (notes[Math.floor(Math.random() * notes.length)] ?? 660) *
          (0.97 + Math.random() * 0.06)
        : kind === "confirm"
          ? 392
          : kind === "back"
            ? 196
            : 740;
    osc.type = kind === "confirm" ? "triangle" : "sine";
    osc.frequency.setValueAtTime(hz, now);
    osc.frequency.exponentialRampToValueAtTime(
      hz * (kind === "back" ? 0.5 : 1.5),
      now + 0.18,
    );
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.04 * this.gain, now + 0.009);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    osc.connect(gain).connect(bus);
    this.voices.add(osc);
    osc.onended = () => {
      this.voices.delete(osc);
      osc.disconnect();
      gain.disconnect();
    };
    osc.start();
    osc.stop(now + 0.24);
  }
  public dispose(): void {
    for (const o of this.voices) {
      o.onended = null;
      o.stop();
      o.disconnect();
    }
    this.voices.clear();
    this.bus?.disconnect();
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.bus = null;
  }
}
