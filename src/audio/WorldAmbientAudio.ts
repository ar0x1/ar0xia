import type { AssetHandle, AssetManager } from "../assets/AssetManager";
import { EnvironmentAudioPrep } from "../world/EnvironmentAudioPrep";
import type { TerrainHeightfield } from "../rendering/environment/TerrainHeightfield";
import type { Atmosphere } from "../world/living/WorldState";
export const WORLD_AUDIO_CATEGORIES = [
  "forest",
  "wind",
  "birds",
  "wildlife",
  "river",
  "waterfall",
  "rain",
  "settlement",
  "day",
  "night",
] as const;
export type WorldAudioCategory = (typeof WORLD_AUDIO_CATEGORIES)[number];
interface Voice {
  source: AudioBufferSourceNode;
  gain: GainNode;
  panner: StereoPannerNode;
}
/** Original deterministic synthesized ambience; bounded shared noise bed, no external stems. */
export class WorldAmbientAudio {
  public readonly weights: Record<WorldAudioCategory, number> = {
    forest: 0,
    wind: 0,
    birds: 0,
    wildlife: 0,
    river: 0,
    waterfall: 0,
    rain: 0,
    settlement: 0,
    day: 0,
    night: 0,
  };
  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted && this.ctx)
      for (const voice of this.voices.values())
        voice.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
  }
  public volume = 0.5;
  public muted = false;
  private readonly buffers: AssetHandle<AudioBuffer>[] = [];
  private ctx: AudioContext | null = null;
  private readonly voices = new Map<WorldAudioCategory, Voice>();
  private readonly prep: EnvironmentAudioPrep;
  private readonly detach: () => void;
  public constructor(
    private readonly terrain: TerrainHeightfield,
    private readonly assets?: AssetManager,
  ) {
    this.prep = new EnvironmentAudioPrep(terrain);
    const unlock = () => {
      this.unlock();
    };
    const visibility = () => {
      if (document.hidden) void this.ctx?.suspend();
      else if (this.ctx) void this.ctx.resume().catch(() => {});
    };
    if (typeof window !== "undefined") {
      window.addEventListener("pointerdown", unlock, true);
      window.addEventListener("keydown", unlock, true);
      document.addEventListener("visibilitychange", visibility);
    }
    this.detach = () => {
      if (typeof window !== "undefined") {
        window.removeEventListener("pointerdown", unlock, true);
        window.removeEventListener("keydown", unlock, true);
        document.removeEventListener("visibilitychange", visibility);
      }
    };
  }
  private unlock(): void {
    if (typeof AudioContext === "undefined") return;
    if (this.ctx) {
      void this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const ctx = new AudioContext();
      this.ctx = ctx;
      const frequencies = [
        650, 180, 2400, 400, 1500, 750, 4200, 1100, 1900, 3300,
      ];
      WORLD_AUDIO_CATEGORIES.forEach((category, i) => {
        const buffer = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
        const values = buffer.getChannelData(0);
        let seed = 631 + i * 173;
        for (let j = 0; j < values.length; j++) {
          const t = j / ctx.sampleRate;
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          let value = ((seed / 4294967296) * 2 - 1) * 0.5;
          const pulse = (period: number, duration: number) => {
            const phase = t % period;
            return phase < duration
              ? Math.sin((phase / duration) * Math.PI) ** 2
              : 0;
          };
          if (category === "birds")
            value =
              Math.sin(2 * Math.PI * (1900 * t + 65 * Math.sin(t * 19))) *
              pulse(1.3, 0.28) *
              0.35;
          if (category === "wildlife")
            value = Math.sin(t * Math.PI * 2 * 320) * pulse(3.1, 0.6) * 0.25;
          if (category === "settlement")
            value =
              (Math.sin(t * 2 * Math.PI * 660) +
                Math.sin(t * 2 * Math.PI * 990) * 0.3) *
              Math.exp(-(t % 2) * 4) *
              0.22;
          if (category === "night")
            value =
              Math.sin(t * 2 * Math.PI * 3100) *
              Math.max(0, Math.sin(t * 40)) *
              pulse(0.8, 0.3) *
              0.2;
          if (category === "day") value *= 0.2 + 0.1 * Math.sin(t * 5);
          // Seamless loop edge taper, avoids a hard discontinuity click.
          values[j] = value * Math.min(1, t * 40, (4 - t) * 40);
        }
        if (this.assets)
          this.buffers.push(
            this.assets.registerImmediate(
              `m6:audio:${category}`,
              "audio",
              buffer,
              { bytes: values.byteLength },
            ),
          );
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        source.playbackRate.value = 0.7 + i * 0.07;
        const filter = ctx.createBiquadFilter();
        filter.type = i === 2 || i === 9 ? "bandpass" : "lowpass";
        filter.frequency.value = frequencies[i]!;
        filter.Q.value = 0.6;
        const gain = ctx.createGain();
        gain.gain.value = 0;
        const panner = ctx.createStereoPanner();
        source
          .connect(filter)
          .connect(gain)
          .connect(panner)
          .connect(ctx.destination);
        source.start(i * 0.017);
        this.voices.set(category, { source, gain, panner });
      });
    } catch (error) {
      console.warn("[AR0XIA:Ambience] Audio unavailable", error);
    }
  }
  public update(
    x: number,
    y: number,
    z: number,
    daylight: number,
    weather: Atmosphere,
    wildlifeDistance: number,
    listenerYaw = 0,
  ): void {
    const base = this.prep.updateListenerPosition(x, y, z);
    const attenuate = (d: number, range: number) =>
      Math.max(0, 1 - d / range) ** 2;
    const northern = z < -288,
      coastal = x > 288;
    const river = coastal ? 790 : this.terrain.RiverCenterX(z);
    const waterfallX = northern ? 70 : this.terrain.RiverCenterX(-152);
    Object.assign(this.weights, {
      forest: base["forest-ambience"] * (1 - weather.rain * 0.7),
      wind:
        0.25 +
        Math.min(1, weather.wind + (coastal ? 0.3 : northern ? 0.08 : 0)) * 0.6,
      birds: daylight * (1 - weather.rain) * 0.35,
      wildlife: attenuate(wildlifeDistance, 30) * daylight * 0.4,
      river:
        (coastal
          ? base["waterfall-river"]
          : northern
            ? 0
            : attenuate(
                Math.max(0, this.terrain.distanceToRiverEdge(x, z)),
                35,
              )) * 0.65,
      waterfall: attenuate(
        Math.hypot(x - waterfallX, z + (northern ? 600 : 152)),
        80,
      ),
      rain: 0, // Rain is removed, including when an old caller supplies a wet snapshot.
      settlement:
        base["settlement-ambience"] *
        (0.2 + daylight * 0.8) *
        (1 - weather.rain * 0.6),
      day: daylight * 0.15,
      night: (1 - daylight) * 0.25,
    });
    const ctx = this.ctx;
    if (!ctx) return;
    const sum = Object.values(this.weights).reduce((a, b) => a + b, 0);
    for (const [category, voice] of this.voices) {
      const gain = this.muted
        ? 0
        : (this.weights[category] / Math.max(1, sum)) *
          0.32 *
          Math.max(0, Math.min(1, this.volume));
      voice.gain.gain.setTargetAtTime(gain, ctx.currentTime, 1.2);
      const sourceX =
        category === "river"
          ? river
          : category === "waterfall"
            ? waterfallX
            : category === "settlement"
              ? northern
                ? -40
                : coastal
                  ? 440
                  : 76
              : category === "forest"
                ? northern
                  ? -100
                  : coastal
                    ? 550
                    : -90
                : x;
      const sourceZ =
        category === "waterfall"
          ? northern
            ? -600
            : -152
          : category === "settlement"
            ? northern
              ? -435
              : coastal
                ? 28
                : 104
            : category === "forest"
              ? northern
                ? -560
                : coastal
                  ? 80
                  : 95
              : z;
      const side =
        (sourceX - x) * Math.cos(listenerYaw) -
        (sourceZ - z) * Math.sin(listenerYaw);
      voice.panner.pan.setTargetAtTime(
        Math.max(-0.8, Math.min(0.8, side / 40)),
        ctx.currentTime,
        0.4,
      );
    }
  }
  public dispose(): void {
    this.detach();
    for (const v of this.voices.values()) {
      v.source.stop();
      v.source.disconnect();
      v.gain.disconnect();
      v.panner.disconnect();
    }
    this.voices.clear();
    for (const handle of this.buffers) handle.release();
    this.buffers.length = 0;
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
  }
}
