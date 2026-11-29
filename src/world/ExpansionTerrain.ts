import { EXPANSION_PATHS, SETTLEMENTS } from "./ExpansionContent";
const smooth = (a: number, b: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export function expansionHeight(
  x: number,
  z: number,
  edge: (x: number, z: number) => number,
): number {
  const north = z < -288;
  let h = north
    ? 29 +
      Math.sin(x * 0.015) * 9 +
      Math.cos(z * 0.021) * 5 +
      Math.sin((x + z) * 0.034) * 3
    : 11 + Math.sin(z * 0.018) * 4 + Math.cos(x * 0.022) * 3;
  if (north) {
    h += 23 * Math.exp(-((x + 182) ** 2 + (z + 650) ** 2) / 8000);
    h -= 9 * Math.exp(-((x - 62) ** 2 + (z + 570) ** 2) / 3000);
  } else {
    h -= smooth(640, 830, x) * 13;
    h += 12 * Math.exp(-((x - 730) ** 2 + (z + 180) ** 2) / 6000);
  }
  // Hand-authored public squares, activity pads and readable encounter court.
  for (const s of SETTLEMENTS) {
    const d = Math.hypot(x - s.x, z - s.z),
      w = 1 - smooth(20, 38, d);
    h = h * (1 - w) + (north ? 29 : 11) * w;
  }
  if (north) {
    const w = 1 - smooth(28, 46, Math.hypot(x + 20, z + 710));
    h = h * (1 - w) + 31 * w;
  }
  for (const p of EXPANSION_PATHS)
    for (let i = 1; i < p.points.length; i++) {
      const a = p.points[i - 1]!,
        b = p.points[i]!,
        dx = b[0] - a[0],
        dz = b[1] - a[1],
        t = Math.max(
          0,
          Math.min(
            1,
            ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz),
          ),
        ),
        d = Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz);
      const w = 1 - smooth(p.halfWidthM, p.halfWidthM + 6, d);
      h =
        h * (1 - w) + (north ? 29 + Math.max(0, (-z - 580) / 130) * 2 : 11) * w;
    }
  // Small cut-and-cover shelters: depressed walk-in floor beneath a solid roof,
  // rather than falsely claiming a portal-streamed subterranean dungeon.
  for (const [cx, cz] of [
    [-118, -586],
    [566, 112],
  ] as const) {
    const d = Math.hypot((x - cx) * 1.1, (z - cz) * 0.85);
    h -= 5 * (1 - smooth(5, 16, d));
  }
  // Exact boundary blend into the existing rim; no discontinuous map-local origin.
  const d = north ? -z - 288 : x - 288,
    w = smooth(0, 80, d);
  const boundary =
    w === 1
      ? 0
      : north
        ? edge(Math.max(-288, Math.min(288, x)), -288)
        : edge(288, Math.max(-288, Math.min(288, z)));
  h = boundary * (1 - w) + h * w;
  // Natural distant perimeter, not an invisible rectangular wall.
  const rim = Math.max(
    smooth(245, 288, Math.abs(north ? x : z)),
    smooth(800, 864, north ? -z : x),
  );
  return h + rim * (north ? 28 : 14) * w;
}
export function corridorHeight(h: number, x: number, z: number): number {
  const north = (1 - smooth(6, 24, Math.abs(x - 24))) * smooth(195, 270, -z);
  const east = (1 - smooth(6, 24, Math.abs(z + 44))) * smooth(195, 270, x);
  return h * (1 - Math.max(north, east)) + 29 * north * (1 - east) + 11 * east;
}
