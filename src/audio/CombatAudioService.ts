import type { EngineEventMap } from "../core/EngineEvents";
import type { EventBus } from "../core/EventBus";

/**
 * Honest Audio Asset Status for M5 Combat (§7 & §19):
 * Recorded `.ogg`/`.wav` weapon foley stems are not bundled in `public/assets/audio/` yet;
 * `CombatAudioService` provides lightweight gesture-unlocked Web Audio API procedural
 * combat SFX (swings, impacts, dodges, perfect-evade chimes, construct defeat) with
 * automatic headless/SSR no-op fallback.
 */
export const COMBAT_AUDIO_ASSET_STATUS =
  "procedural-webaudio-synth-active-awaiting-licensed-foley-stems" as const;

export class CombatAudioService {
  private ctx: AudioContext | null = null;
  private muted = false;
  public volume = 1;
  private readonly unsubscribers: Array<() => void> = [];
  private detachUnlockListener: (() => void) | null = null;

  public constructor(eventBus: EventBus<EngineEventMap>) {
    this.installGestureUnlock();

    this.unsubscribers.push(
      eventBus.on("combat:attack-started", (e) => {
        if (e.faction === "player") {
          const baseFreq =
            e.attackKind === "heavy"
              ? 185
              : e.attackKind === "light-3"
                ? 340
                : e.attackKind === "light-2"
                  ? 290
                  : 250;
          this.playToneSweep(baseFreq, baseFreq * 1.75, 0.11, "triangle", 0.07);
        } else {
          this.playToneSweep(150, 95, 0.18, "sawtooth", 0.05);
        }
      }),
      eventBus.on("combat:damage-dealt", (e) => {
        if (e.isHeavy) {
          this.playToneSweep(140, 58, 0.16, "sawtooth", 0.11);
          this.playToneSweep(620, 310, 0.12, "sine", 0.08);
        } else {
          this.playToneSweep(420, 145, 0.09, "triangle", 0.085);
        }
      }),
      eventBus.on("combat:dodge-triggered", () => {
        this.playToneSweep(210, 480, 0.09, "sine", 0.055);
      }),
      eventBus.on("combat:attack-evaded", () => {
        this.playToneSweep(587.33, 880, 0.18, "sine", 0.09);
      }),
      eventBus.on("combat:entity-defeated", (e) => {
        if (e.faction === "enemy") {
          this.playToneSweep(310, 72, 0.32, "sawtooth", 0.09);
        }
      }),
    );
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public dispose(): void {
    for (let i = 0; i < this.unsubscribers.length; i += 1) {
      this.unsubscribers[i]!();
    }
    this.unsubscribers.length = 0;
    this.detachUnlockListener?.();
    this.detachUnlockListener = null;

    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }

  private installGestureUnlock(): void {
    if (typeof window === "undefined") return;
    const AudioCtx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    const unlock = (): void => {
      if (!this.ctx) {
        try {
          this.ctx = new AudioCtx();
        } catch {
          return;
        }
      }
      if (this.ctx.state === "suspended") {
        void this.ctx.resume().catch(() => {});
      }
    };

    window.addEventListener("pointerdown", unlock, {
      passive: true,
      capture: true,
    });
    window.addEventListener("keydown", unlock, {
      passive: true,
      capture: true,
    });
    this.detachUnlockListener = () => {
      window.removeEventListener("pointerdown", unlock, true);
      window.removeEventListener("keydown", unlock, true);
    };
  }

  private playToneSweep(
    startHz: number,
    endHz: number,
    durationSec: number,
    type: OscillatorType,
    peakGain: number,
  ): void {
    if (this.muted || !this.ctx || this.ctx.state !== "running") return;

    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(startHz, now);
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(30, endHz),
        now + durationSec,
      );

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(
        peakGain * this.volume,
        now + durationSec * 0.16,
      );
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + durationSec + 0.02);
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
      };
    } catch {
      // Ignore browser audio edge cases cleanly
    }
  }
}
