import type { ActorDefinition, ActorRecord } from './LivingTypes';
import type { WorldClock, WeatherSystem } from './WorldState';
import type { WorldEventSystem } from './WorldEvents';
import type { TerrainHeightfield } from '../../rendering/environment/TerrainHeightfield';
export function actorRandom(a: ActorRecord): number {
  a.seed = (Math.imul(a.seed, 1664525) + 1013904223) >>> 0;
  return a.seed / 4294967296;
}
export class WildlifeBehavior {
  public step(
    a: ActorRecord,
    def: ActorDefinition,
    dt: number,
    clock: WorldClock,
    weather: WeatherSystem,
    events: WorldEventSystem,
    terrain: TerrainHeightfield,
    px: number,
    pz: number,
  ): void {
    a.timer -= dt;
    const playerDist = Math.hypot(a.x - px, a.z - pz);
    if (playerDist < (def.kind === 'bird' ? 4 : 6)) {
      const angle =
        Math.atan2(a.x - px, a.z - pz) + (actorRandom(a) - 0.5) * 0.45;
      a.state = 'fleeing';
      a.timer = 3;
      a.targetX = a.x + Math.sin(angle) * 12;
      a.targetZ = a.z + Math.cos(angle) * 12;
      return;
    }
    if (a.timer > 0) return;
    if (clock.daylight < 0.15 || weather.current.rain > 0.7) {
      a.state = 'resting';
      a.targetX = def.homeX;
      a.targetZ = def.homeZ;
      a.timer = 5 + actorRandom(a) * 4;
      return;
    }
    if (def.kind === 'deer' && events.active('mirrorpool-drinking-herd')) {
      // Dry west-bank gathering, never put animals in the riverbed.
      const z = 62 + (Number(def.id.split('-')[1]) || 0) * 1.1;
      a.targetX = terrain.RiverCenterX(z) - terrain.riverHalfWidth(z) - 2.8;
      a.targetZ = z;
      a.state =
        Math.hypot(a.x - a.targetX, a.z - a.targetZ) < 1.2
          ? 'drinking'
          : 'walking';
      a.timer = 4;
      return;
    }
    const r = actorRandom(a);
    a.state = r < 0.2 ? 'idle' : r < 0.45 ? 'grazing' : 'walking';
    // Shared home-range gives loose herd/flock cohesion; varied headings prevent rails.
    const angle = actorRandom(a) * Math.PI * 2;
    const radius = 3 + actorRandom(a) * (def.kind === 'bird' ? 15 : 10);
    a.targetX = def.homeX + Math.sin(angle) * radius;
    a.targetZ = def.homeZ + Math.cos(angle) * radius;
    a.timer = 3 + actorRandom(a) * 6;
  }
}
