import type { PerspectiveCamera } from "three/webgpu";
import { ENVIRONMENT_SCENIC_VIEWPOINTS } from "../../rendering/DiagnosticCameraSystem";
/** Writes the existing camera only while title owns it. No extra renderer, RAF or per-frame objects. */
export class MenuBackdrop {
  private elapsed = 0;
  private dolly = 0;
  private dollyTarget = 0;
  public readonly fade = 0;
  public constructor(private camera: PerspectiveCamera) {}
  public reset(): void {
    this.elapsed = 0;
    this.dolly = 0;
    this.dollyTarget = 0;
  }
  public enter(): void {
    this.dollyTarget = 1;
  }
  public update(dt: number, staticView: boolean): void {
    // One continuous live-world shot. Never switch viewpoints or fade images.
    if (!staticView) this.elapsed += Math.min(0.1, Math.max(0, dt));
    this.dolly +=
      (this.dollyTarget - this.dolly) * (1 - Math.exp(-10 * Math.max(0, dt)));
    const vp = ENVIRONMENT_SCENIC_VIEWPOINTS[0]!;
    const yaw =
        vp.yawRad + (staticView ? 0 : Math.sin(this.elapsed * 0.04) * 0.1),
      distance = vp.distanceM * (1 - this.dolly * 0.035);
    this.camera.position.set(
      vp.targetX + Math.sin(yaw) * Math.cos(vp.pitchRad) * distance,
      vp.targetY + Math.sin(vp.pitchRad) * distance,
      vp.targetZ + Math.cos(yaw) * Math.cos(vp.pitchRad) * distance,
    );
    this.camera.lookAt(vp.targetX, vp.targetY, vp.targetZ);
  }
  public dispose(): void {
    this.reset();
  }
}
