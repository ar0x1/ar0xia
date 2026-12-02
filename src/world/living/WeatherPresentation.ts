import * as THREE from 'three/webgpu';
import type { AssetHandle, AssetManager } from '../../assets/AssetManager';
/** Compatibility presentation handle. Rain is disabled for every weather state,
 * including restored legacy storms. No drop buffer, animation or draw calls.
 */
export class WeatherPresentation {
  public readonly rain: THREE.LineSegments;
  private readonly handles: AssetHandle<unknown>[] = [];
  public constructor(
    scene: THREE.Scene,
    assets: AssetManager,
    public readonly capacity = 1000,
  ) {
    const geo = new THREE.BufferGeometry();
    geo.setDrawRange(0, 0);
    const mat = new THREE.LineBasicNodeMaterial();
    this.handles.push(
      assets.registerImmediate('m6:rain:geo', 'geometry', geo, {
        bytes: 0,
        dispose: (g) => g.dispose(),
      }),
      assets.registerImmediate('m6:rain:mat', 'material', mat, {
        bytes: 512,
        dispose: (m) => m.dispose(),
      }),
    );
    this.rain = new THREE.LineSegments(geo, mat);
    this.rain.name = 'M6_RainCurtain';
    this.rain.visible = false;
    scene.add(this.rain);
  }
  public update(
    _dt: number,
    _intensity: number,
    _wind: number,
    _x: number,
    _y: number,
    _z: number,
  ): void {
    this.rain.visible = false;
    this.rain.geometry.setDrawRange(0, 0);
  }
  public dispose(): void {
    this.rain.removeFromParent();
    for (const h of this.handles) h.release();
  }
}
