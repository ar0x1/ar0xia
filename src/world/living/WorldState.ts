export const WEATHER_IDS = [
  'clear',
  'cloudy',
  'rain',
  'heavy-rain',
  'fog',
] as const;
export type WeatherId = (typeof WEATHER_IDS)[number];
export interface Atmosphere {
  cloud: number;
  rain: number;
  fog: number;
  wind: number;
  wetness: number;
}
export const WEATHER_PROFILES: Record<WeatherId, Atmosphere> = {
  clear: { cloud: 0, rain: 0, fog: 0, wind: 0.35, wetness: 0 },
  cloudy: { cloud: 0.7, rain: 0, fog: 0.08, wind: 0.6, wetness: 0 },
  rain: { cloud: 0.7, rain: 0, fog: 0.08, wind: 0.6, wetness: 0 },
  'heavy-rain': { cloud: 0.7, rain: 0, fog: 0.08, wind: 0.6, wetness: 0 },
  fog: { cloud: 0.4, rain: 0, fog: 1, wind: 0.15, wetness: 0 },
};
// Legacy rain IDs remain valid in saved schema-1/2 snapshots, but no longer
// generate precipitation. Never pick them for new automatic weather.
export const ACTIVE_WEATHER_IDS = ['clear', 'cloudy', 'fog'] as const;
export class WorldClock {
  public elapsedDays = 0.32;
  public speed = 1;
  public constructor(public dayDurationSec = 1440) {}
  public get hour(): number {
    return (((this.elapsedDays % 1) + 1) % 1) * 24;
  }
  public get day(): number {
    return Math.floor(this.elapsedDays);
  }
  public get daylight(): number {
    return smooth(-0.12, 0.22, Math.sin(((this.hour - 6) / 24) * Math.PI * 2));
  }
  public setHour(hour: number): void {
    if (Number.isFinite(hour))
      this.elapsedDays = this.day + (((hour % 24) + 24) % 24) / 24;
  }
  public step(dt: number): void {
    this.elapsedDays +=
      (Math.max(0, dt) * Math.max(0, Math.min(120, this.speed))) /
      Math.max(60, this.dayDurationSec);
  }
}
export class WeatherSystem {
  public target: WeatherId = 'clear';
  public current: Atmosphere = { ...WEATHER_PROFILES.clear };
  public remainingSec = 240;
  public automatic = true;
  public seed = 607;
  public random(): number {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }
  public removeRain(): void {
    if (this.target === 'rain' || this.target === 'heavy-rain')
      this.target = 'cloudy';
    this.current.rain = 0;
    this.current.wetness = 0;
  }
  public select(id: WeatherId, holdSec = 240): void {
    this.target = id;
    this.removeRain();
    this.remainingSec = Math.max(90, holdSec);
  }
  public step(dt: number): void {
    this.removeRain();
    this.remainingSec -= dt;
    if (this.automatic && this.remainingSec <= 0) {
      // Multi-minute stable weather, never every few seconds.
      this.select(
        ACTIVE_WEATHER_IDS[
          Math.floor(this.random() * ACTIVE_WEATHER_IDS.length)
        ]!,
        240 + this.random() * 240,
      );
    }
    const goal = WEATHER_PROFILES[this.target];
    for (const k of Object.keys(goal) as (keyof Atmosphere)[]) {
      const tau = k === 'wetness' ? (goal[k] < this.current[k] ? 80 : 25) : 12;
      this.current[k] +=
        (goal[k] - this.current[k]) * (1 - Math.exp(-dt / tau));
    }
  }
}
export function smooth(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
