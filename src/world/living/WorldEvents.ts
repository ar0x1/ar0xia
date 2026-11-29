import type { WorldClock, WeatherSystem } from './WorldState';
export interface WorldEventRecord {
  id: string;
  day: number;
  status: 'active' | 'completed';
  remainingSec: number;
}
/** Persistent, repeat-on-next-day ambient events; no quest dependency. */
export class WorldEventSystem {
  public records: WorldEventRecord[] = [];
  public step(dt: number, clock: WorldClock, weather: WeatherSystem): void {
    for (const e of this.records)
      if (e.status === 'active') {
        e.remainingSec -= dt;
        if (e.remainingSec <= 0) e.status = 'completed';
      }
    const begin = (id: string, condition: boolean, duration: number) => {
      if (
        condition &&
        !this.records.some((e) => e.id === id && e.day === clock.day)
      )
        this.records.push({
          id,
          day: clock.day,
          status: 'active',
          remainingSec: duration,
        });
    };
    begin(
      'windchime-evening-circle',
      clock.hour >= 17 && clock.hour < 19 && weather.current.rain < 0.6,
      80,
    );
    begin(
      'mirrorpool-drinking-herd',
      clock.hour >= 7 && clock.hour < 10 && weather.current.rain < 0.5,
      100,
    );
    begin('storm-shelter', weather.current.rain > 0.75, 60);
    // Keep last two days of deltas; deterministic daily recurrence.
    this.records = this.records.filter(
      (e) => e.day >= clock.day - 2 || e.status === 'active',
    );
  }
  public active(id: string): boolean {
    return this.records.some((e) => e.id === id && e.status === 'active');
  }
}
