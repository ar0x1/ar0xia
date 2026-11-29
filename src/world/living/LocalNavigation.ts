import { inPlayableWorld } from "../WorldRegions";
import type { PhysicsWorld } from "../../physics/PhysicsWorld";
import type { TerrainHeightfield } from "../../rendering/environment/TerrainHeightfield";
export interface Waypoint {
  x: number;
  z: number;
}
/** Bounded 2m A* for local routines. Static world remains authoritative through Rapier KCC. */
export class LocalNavigation {
  public constructor(
    private readonly terrain: TerrainHeightfield,
    private readonly physics: PhysicsWorld,
  ) {}
  public walkable(x: number, z: number): boolean {
    return (
      inPlayableWorld(x, z) &&
      this.terrain.sampleSlope(x, z) < 0.7 &&
      (x > 288 || z < -288 || this.terrain.distanceToRiverEdge(x, z) > 1) &&
      this.terrain.sampleHeight(x, z) > -0.1
    );
  }
  public clear(a: Waypoint, b: Waypoint): boolean {
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z)));
    for (let i = 1; i <= n; i++)
      if (
        !this.walkable(a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n)
      )
        return false;
    return this.physics.hasLineOfSight(
      a.x,
      this.terrain.sampleHeight(a.x, a.z) + 0.8,
      a.z,
      b.x,
      this.terrain.sampleHeight(b.x, b.z) + 0.8,
      b.z,
    );
  }
  public route(start: Waypoint, target: Waypoint): Waypoint[] {
    if (this.clear(start, target)) return [target];
    const cell = 2;
    const key = (x: number, z: number) => `${x},${z}`;
    const sx = Math.round(start.x / cell),
      sz = Math.round(start.z / cell);
    const tx = Math.round(target.x / cell),
      tz = Math.round(target.z / cell);
    const first = key(sx, sz);
    const open = [{ x: sx, z: sz, g: 0, f: Math.hypot(tx - sx, tz - sz) }];
    const costs = new Map<string, number>([[first, 0]]);
    const parents = new Map<string, string>();
    let visited = 0;
    while (open.length && visited++ < 600) {
      open.sort((a, b) => b.f - a.f);
      const curr = open.pop()!;
      const ck = key(curr.x, curr.z);
      if (Math.hypot(curr.x - tx, curr.z - tz) <= 1) {
        const path: Waypoint[] = [{ x: curr.x * cell, z: curr.z * cell }];
        let k = ck;
        while (parents.has(k)) {
          k = parents.get(k)!;
          const [x, z] = k.split(",").map(Number);
          path.push({ x: x! * cell, z: z! * cell });
        }
        path.reverse();
        path.shift();
        if (this.clear(path[path.length - 1] ?? start, target))
          path.push(target);
        return path;
      }
      for (const [dx, dz] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const x = curr.x + dx,
          z = curr.z + dz,
          nk = key(x, z),
          g = curr.g + 1;
        if (
          Math.abs(x - sx) > 30 ||
          Math.abs(z - sz) > 30 ||
          g >= (costs.get(nk) ?? Infinity)
        )
          continue;
        const a = { x: curr.x * cell, z: curr.z * cell },
          b = { x: x * cell, z: z * cell };
        if (!this.clear(a, b)) continue;
        costs.set(nk, g);
        parents.set(nk, ck);
        open.push({ x, z, g, f: g + Math.hypot(tx - x, tz - z) });
      }
    }
    return []; // Stay safe, retry later; never teleport through a wall.
  }
}
