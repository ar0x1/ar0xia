import type { ActorDefinition, ActorRecord } from './LivingTypes';
import { routineAt } from './LivingTypes';
import type { WorldClock, WeatherSystem } from './WorldState';
import type { WorldEventSystem } from './WorldEvents';
export class NpcBehavior {
  public step(
    a: ActorRecord,
    def: ActorDefinition,
    dt: number,
    clock: WorldClock,
    weather: WeatherSystem,
    events: WorldEventSystem,
    neighbors: readonly ActorRecord[],
  ): void {
    a.timer -= dt;
    if (a.state === 'reacting' && a.timer <= 0) {
      a.state = 'investigating';
      a.timer = 2;
      return;
    }
    if (
      ['reacting', 'investigating', 'talking'].includes(a.state) &&
      a.timer > 0
    )
      return;
    const routine = routineAt(def.schedule, clock.hour);
    let x = routine.x,
      z = routine.z,
      activity = routine.activity;
    if (weather.current.rain > 0.65) {
      x = def.homeX;
      z = def.homeZ;
      activity = 'sitting';
    }
    if (def.group === 'hamlet' && events.active('windchime-evening-circle')) {
      x = 70 + (a.seed % 7) * 1.3;
      z = 109;
      activity = 'talking';
    }
    const changed = a.routineHour !== routine.hour;
    a.routineHour = routine.hour;
    a.targetX = x;
    a.targetZ = z;
    const distance = Math.hypot(x - a.x, z - a.z);
    if (distance > 0.8) {
      a.state =
        weather.current.rain > 0.65
          ? 'running'
          : changed || a.state === 'reacting' || a.state === 'investigating'
            ? 'returning'
            : 'walking';
      return;
    }
    a.state = activity;
    // Greetings/conversation are short, spatially constrained and staggered per identity.
    const partner = neighbors.find(
      (b) =>
        b !== a &&
        Math.hypot(b.x - a.x, b.z - a.z) < 3 &&
        b.state !== 'reacting',
    );
    if (
      partner &&
      clock.daylight > 0.4 &&
      a.timer <= -10 &&
      activity !== 'sitting' &&
      weather.current.rain < 0.6
    ) {
      a.state = 'talking';
      a.timer = 4;
    } else if (a.timer <= -18 && activity === 'idle') {
      a.state = 'looking';
      a.timer = 3;
    }
  }
}
