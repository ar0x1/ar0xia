import * as THREE from "three/webgpu";
import type { TerrainHeightfield } from "../rendering/environment/TerrainHeightfield";
import type { RegionDefinition } from "./WorldRegions";
/** Same world-space height/derivative at either side of every cell. A 3m visual
 * skirt also seals differing subdivision rates at the resident basin boundary.
 * Rapier uses the identical 16x16 top surface; the hidden skirt is not a wall.
 */
export function buildRegionalTerrainGeometry(
  terrain: TerrainHeightfield,
  r: RegionDefinition,
  x: number,
  z: number,
): THREE.BufferGeometry {
  const segments = 16,
    base = new THREE.PlaneGeometry(64, 64, segments, segments);
  base.rotateX(-Math.PI / 2);
  const p = base.getAttribute("position"),
    normal = base.getAttribute("normal"),
    color = new THREE.Color(),
    colors = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const wx = x + p.getX(i),
      wz = z + p.getZ(i),
      h = terrain.sampleHeight(wx, wz),
      eps = 0.65;
    const dx =
        (terrain.sampleHeight(wx + eps, wz) -
          terrain.sampleHeight(wx - eps, wz)) /
        (eps * 2),
      dz =
        (terrain.sampleHeight(wx, wz + eps) -
          terrain.sampleHeight(wx, wz - eps)) /
        (eps * 2),
      ny = 1 / Math.sqrt(1 + dx * dx + dz * dz);
    p.setXYZ(i, wx, h, wz);
    normal.setXYZ(i, -dx * ny, ny, -dz * ny);
    const road = terrain.samplePathInfo(wx, wz).blend;
    color.setHex(
      road > 0.4 ? r.palette[1] : 1 - ny > 0.35 ? r.palette[2] : r.palette[0],
    );
    color.multiplyScalar(
      0.94 + 0.06 * Math.sin(wx * 0.1) * Math.cos(wz * 0.11),
    );
    color.toArray(colors, i * 3);
  }
  const stride = segments + 1,
    edge: number[] = [];
  for (let i = 0; i < segments; i++) edge.push(i);
  for (let i = 0; i < segments; i++) edge.push(i * stride + segments);
  for (let i = segments; i > 0; i--) edge.push(segments * stride + i);
  for (let i = segments; i > 0; i--) edge.push(i * stride);
  const count = p.count + edge.length * 2,
    positions = new Float32Array(count * 3),
    normals = new Float32Array(count * 3),
    allColors = new Float32Array(count * 3),
    indices = [...base.index!.array];
  positions.set(p.array);
  normals.set(normal.array);
  allColors.set(colors);
  edge.forEach((v, i) => {
    for (let j = 0; j < 2; j++) {
      const k = p.count + i * 2 + j;
      positions.set([p.getX(v), p.getY(v) - j * 3, p.getZ(v)], k * 3);
      normals.set([normal.getX(v), normal.getY(v), normal.getZ(v)], k * 3);
      allColors.set(colors.subarray(v * 3, v * 3 + 3), k * 3);
    }
    const a = p.count + i * 2,
      b = p.count + ((i + 1) % edge.length) * 2;
    indices.push(a, b, a + 1, b, b + 1, a + 1);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  g.setAttribute("color", new THREE.BufferAttribute(allColors, 3));
  g.setIndex(indices);
  base.dispose();
  return g;
}
