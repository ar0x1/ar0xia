import type { InstancedMesh } from "three/webgpu";
/** Same authored samples and one draw, but don't submit blades whose shader is already zero.
 * A 12m guard exceeds the 8m refresh step; distance fade reaches zero before CPU culling.
 * Source arrays are immutable CPU copies, never disposed as shared GPU resources.
 */
export class GrassInstanceBuffer {
  private readonly matrices: Float32Array;
  private readonly colors: Float32Array | null;
  private readonly cells = new Map<string, number[]>();
  private lastX = Infinity;
  private lastZ = Infinity;
  private lastDistance = -1;
  private lastLimit = -1;
  public updates = 0;
  public constructor(private mesh: InstancedMesh) {
    this.matrices = new Float32Array(mesh.instanceMatrix.array);
    this.colors = mesh.instanceColor
      ? new Float32Array(mesh.instanceColor.array)
      : null;
    for (let i = 0; i < this.matrices.length / 16; i++) {
      const key = `${Math.floor(this.matrices[i * 16 + 12]! / 32)}:${Math.floor(this.matrices[i * 16 + 14]! / 32)}`;
      let cell = this.cells.get(key);
      if (!cell) {
        cell = [];
        this.cells.set(key, cell);
      }
      cell.push(i);
    }
  }
  public get sourceBytes(): number {
    return this.matrices.byteLength + (this.colors?.byteLength ?? 0);
  }
  public update(
    x: number,
    z: number,
    distance: number,
    limit: number,
  ): boolean {
    if (
      Math.hypot(x - this.lastX, z - this.lastZ) < 8 &&
      distance === this.lastDistance &&
      limit === this.lastLimit
    )
      return false;
    this.lastX = x;
    this.lastZ = z;
    this.lastDistance = distance;
    this.lastLimit = limit;
    const radius = distance + 12,
      radiusSq = radius * radius;
    const destination = this.mesh.instanceMatrix.array,
      colors = this.mesh.instanceColor?.array,
      roots = this.mesh.geometry.getAttribute("grassRoot");
    let count = 0;
    for (
      let cz = Math.floor((z - radius) / 32);
      cz <= Math.floor((z + radius) / 32);
      cz++
    ) {
      for (
        let cx = Math.floor((x - radius) / 32);
        cx <= Math.floor((x + radius) / 32);
        cx++
      ) {
        const cell = this.cells.get(`${cx}:${cz}`);
        if (!cell) continue;
        for (const i of cell) {
          if (i >= limit) continue;
          const dx = this.matrices[i * 16 + 12]! - x,
            dz = this.matrices[i * 16 + 14]! - z;
          if (dx * dx + dz * dz > radiusSq) continue;
          for (let n = 0; n < 16; n++)
            destination[count * 16 + n] = this.matrices[i * 16 + n]!;
          if (roots)
            roots.setXYZ(
              count,
              this.matrices[i * 16 + 12]!,
              this.matrices[i * 16 + 13]!,
              this.matrices[i * 16 + 14]!,
            );
          if (colors && this.colors)
            for (let n = 0; n < 3; n++)
              colors[count * 3 + n] = this.colors[i * 3 + n]!;
          count++;
        }
      }
    }
    this.mesh.count = count;
    if (roots) roots.needsUpdate = true;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.mesh.computeBoundingSphere();
    this.updates++;
    return true;
  }
}
