import type { EventBus } from "../core/EventBus";
import type { EngineEventMap } from "../core/EngineEvents";
/** Original, bounded two-tone interface cues. No recorded or unlicensed media. */
export class RpgFeedbackAudio {
  public muted = false;
  public volume = 1;
  private ctx: AudioContext | null = null;
  private last = 0;
  private off: () => void;
  private unlock = () => {
    if (!this.ctx && typeof AudioContext !== "undefined")
      this.ctx = new AudioContext();
    void this.ctx?.resume().catch(() => {});
  };
  public constructor(bus: EventBus<EngineEventMap>) {
    window.addEventListener("pointerdown", this.unlock, true);
    window.addEventListener("keydown", this.unlock, true);
    this.off = bus.on("rpg:feedback", (e) => {
      if (!e.text && e.kind === "menu") return;
      const ctx = this.ctx;
      if (
        !ctx ||
        this.muted ||
        ctx.state !== "running" ||
        ctx.currentTime - this.last < 0.09
      )
        return;
      this.last = ctx.currentTime;
      const frequencies = {
        quest: 660,
        item: 880,
        equip: 440,
        level: 1046,
        dialogue: 330,
        menu: 260,
      };
      const osc = ctx.createOscillator(),
        gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(frequencies[e.kind], ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(
        frequencies[e.kind] * 1.25,
        ctx.currentTime + 0.09,
      );
      gain.gain.setValueAtTime(0.018 * this.volume, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.15);
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.16);
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
      };
    });
  }
  public dispose(): void {
    this.off();
    window.removeEventListener("pointerdown", this.unlock, true);
    window.removeEventListener("keydown", this.unlock, true);
    void this.ctx?.close().catch(() => {});
  }
}
