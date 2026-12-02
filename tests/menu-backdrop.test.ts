import { describe, expect, it } from "vitest";
import { PerspectiveCamera, Vector3 } from "three/webgpu";
import { MenuBackdrop } from "../src/ui/menu/MenuBackdrop";

describe("Continuous live menu camera", () => {
  it("moves continuously through the former 14-second cut without fades or viewpoint jumps", () => {
    const camera = new PerspectiveCamera(),
      backdrop = new MenuBackdrop(camera);
    backdrop.update(0, false);
    const start = camera.position.clone(),
      previous = start.clone();
    let maxStep = 0;
    for (let i = 0; i < 60 * 90; i++) {
      backdrop.update(1 / 60, false);
      maxStep = Math.max(maxStep, camera.position.distanceTo(previous));
      previous.copy(camera.position);
      expect(backdrop.fade).toBe(0);
      expect(Number.isFinite(camera.position.x)).toBe(true);
    }
    expect(camera.position.distanceTo(start)).toBeGreaterThan(0.1);
    expect(maxStep).toBeLessThan(0.01);
  });
  it("respects reduced motion and remains deterministic on reset", () => {
    const camera = new PerspectiveCamera(),
      backdrop = new MenuBackdrop(camera);
    backdrop.update(0, true);
    const initial = camera.position.clone();
    for (let i = 0; i < 120; i++) backdrop.update(1 / 60, true);
    expect(camera.position.distanceTo(initial)).toBe(0);
    backdrop.update(1 / 60, false);
    expect(camera.position.distanceTo(initial)).toBeGreaterThan(0);
    backdrop.reset();
    backdrop.update(0, true);
    expect(camera.position.distanceTo(initial)).toBe(0);
  });
  it("keeps an exceptional frame delay from producing a large camera jump", () => {
    const camera = new PerspectiveCamera(),
      backdrop = new MenuBackdrop(camera);
    backdrop.update(0, false);
    const before = new Vector3().copy(camera.position);
    backdrop.update(30, false);
    expect(camera.position.distanceTo(before)).toBeLessThan(0.1);
  });
});
