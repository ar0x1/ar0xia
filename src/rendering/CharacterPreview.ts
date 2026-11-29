import type {
  Object3D,
  PerspectiveCamera,
  Scene,
  Vector3,
  Quaternion,
} from "three/webgpu";
/** Frame the actual rig, with layer isolation (no cloned model, renderer, scene or simulation).
 * Restores every touched layer/camera value before gameplay resumes.
 */
export class CharacterPreview {
  private restore: {
    position: Vector3;
    quaternion: Quaternion;
    cameraMask: number;
    objects: { object: Object3D; mask: number }[];
  } | null = null;
  public constructor(
    private scene: Scene,
    private camera: PerspectiveCamera,
    private player: Object3D,
    private render: () => void,
  ) {}
  public setActive(active: boolean): void {
    if (active) {
      if (!this.restore) {
        const objects: { object: Object3D; mask: number }[] = [];
        this.player.traverse((object) => {
          objects.push({ object, mask: object.layers.mask });
          object.layers.enable(31);
        });
        this.scene.traverse((object) => {
          if ((object as Object3D & { isLight?: boolean }).isLight) {
            objects.push({ object, mask: object.layers.mask });
            object.layers.enable(31);
          }
        });
        this.restore = {
          position: this.camera.position.clone(),
          quaternion: this.camera.quaternion.clone(),
          cameraMask: this.camera.layers.mask,
          objects,
        };
      }
      this.camera.layers.set(31);
      const p = this.player.position,
        yaw = this.player.rotation.y,
        sx = Math.sin(yaw),
        sz = Math.cos(yaw);
      this.camera.position.set(p.x + sx * 3.8, p.y + 1.55, p.z + sz * 3.8);
      this.camera.lookAt(p.x - sz * 1.25, p.y + 1, p.z + sx * 1.25);
    } else if (this.restore) {
      this.camera.position.copy(this.restore.position);
      this.camera.quaternion.copy(this.restore.quaternion);
      this.camera.layers.mask = this.restore.cameraMask;
      for (const entry of this.restore.objects)
        entry.object.layers.mask = entry.mask;
      this.restore = null;
    } else return;
    this.camera.updateMatrixWorld();
    this.render();
  }
}
