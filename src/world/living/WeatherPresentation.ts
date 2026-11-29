import * as THREE from 'three/webgpu';
import type { AssetHandle, AssetManager } from '../../assets/AssetManager';
/** Fixed-capacity local rain curtain; one draw, no per-drop objects. */
export class WeatherPresentation {
  public readonly rain: THREE.LineSegments;
  private readonly positions: Float32Array;
  private readonly handles: AssetHandle<unknown>[] = [];
  private phase = 0;
  public constructor(
    scene: THREE.Scene,
    assets: AssetManager,
    public readonly capacity = 1000,
  ) {
    this.positions = new Float32Array(capacity * 6);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute(
      'position',
      new THREE.BufferAttribute(this.positions, 3).setUsage(
        THREE.DynamicDrawUsage,
      ),
    );
    const mat = new THREE.LineBasicNodeMaterial({
      color: 0xb3d9ed,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    this.handles.push(
      assets.registerImmediate('m6:rain:geo', 'geometry', geo, {
        bytes: this.positions.byteLength,
        dispose: (g) => g.dispose(),
      }),
      assets.registerImmediate('m6:rain:mat', 'material', mat, {
        bytes: 512,
        dispose: (m) => m.dispose(),
      }),
    );
    this.rain = new THREE.LineSegments(geo, mat);
    this.rain.name = 'M6_RainCurtain';
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    scene.add(this.rain);
  }
  public update(
    dt: number,
    intensity: number,
    wind: number,
    x: number,
    y: number,
    z: number,
  ): void {
    this.phase += dt * (12 + intensity * 8);
    this.rain.position.set(x, y, z);
    const count = Math.floor(this.capacity * intensity);
    this.rain.visible = count > 4;
    this.rain.geometry.setDrawRange(0, count * 2);
    if (!this.rain.visible) return;
    for (let i = 0; i < count; i++) {
      const rx = ((i * 7.735 + this.phase * wind) % 40) - 20;
      const rz = ((i * 13.713) % 40) - 20;
      const ry = ((((i * 5.37 - this.phase) % 24) + 24) % 24) - 3;
      const j = i * 6;
      this.positions[j] = rx;
      this.positions[j + 1] = ry;
      this.positions[j + 2] = rz;
      this.positions[j + 3] = rx - wind * 0.2;
      this.positions[j + 4] = ry + 0.7;
      this.positions[j + 5] = rz;
    }
    this.rain.geometry.getAttribute('position').needsUpdate = true;
  }
  public dispose(): void {
    this.rain.removeFromParent();
    for (const h of this.handles) h.release();
  }
}
