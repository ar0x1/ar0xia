import { describe, expect, it } from "vitest";
import * as T from "three/webgpu";
import { SwordCarryPose } from "../src/character/SwordCarryPose";

function fixture() {
  const root = new T.Group(),
    upper = new T.Bone(),
    lower = new T.Bone(),
    hand = new T.Bone(),
    grip = new T.Group();
  root.add(upper);
  upper.position.set(-0.16, 1.35, 0);
  upper.rotation.z = Math.PI;
  upper.add(lower);
  lower.position.y = 0.28;
  lower.add(hand);
  hand.position.y = 0.27;
  hand.add(grip);
  grip.position.set(0.008, 0.092, -0.025);
  grip.rotation.y = Math.PI / 2;
  return {
    root,
    upper,
    lower,
    hand,
    grip,
    fit: new SwordCarryPose(root, upper, lower, hand, grip),
  };
}

describe("Equipped sword carry pose", () => {
  it("keeps the grip outside the thigh without detaching it or changing limb lengths", () => {
    const f = fixture();
    f.root.rotation.y = 1.3;
    f.root.position.set(15, 4, -8);
    f.fit.apply("idle", 1 / 60, true);
    f.root.updateMatrixWorld(true);
    const grip = f.root.worldToLocal(f.grip.getWorldPosition(new T.Vector3()));
    expect(grip.z).toBeGreaterThan(-0.05);
    expect(grip.x).toBeLessThan(-0.25);
    const matrix = f.grip.matrixWorld
      .clone()
      .premultiply(f.root.matrixWorld.clone().invert());
    const direction = new T.Vector3(0, 0, 1).transformDirection(matrix);
    expect(direction.z).toBeGreaterThan(0.99);
    expect(Math.abs(direction.x)).toBeLessThan(0.5);
    expect(f.hand.quaternion.angleTo(new T.Quaternion())).toBeLessThan(1e-6);
    expect(Math.abs(direction.y)).toBeLessThan(0.12);
    expect(f.grip.parent).toBe(f.hand);
    expect(f.lower.position.length()).toBeCloseTo(0.28);
    expect(f.hand.position.length()).toBeCloseTo(0.27);
  });
  it("keeps the elbow comfortably below the shoulder instead of dragging it up to satisfy a sword target", () => {
    const f = fixture();
    for (const yaw of [0, Math.PI / 2, Math.PI, -1.1]) {
      f.fit.restore();
      f.root.rotation.y = yaw;
      f.fit.apply("idle", 1 / 60, true);
      f.root.updateMatrixWorld(true);
      const a = f.upper.getWorldPosition(new T.Vector3()),
        b = f.lower.getWorldPosition(new T.Vector3()),
        c = f.hand.getWorldPosition(new T.Vector3());
      const arm = b.clone().sub(a),
        forearm = c.clone().sub(b);
      expect(a.y - b.y).toBeGreaterThan(0.23);
      expect(Math.acos(-arm.y / arm.length())).toBeLessThan(0.6);
      expect(arm.angleTo(forearm)).toBeCloseTo(0.4);
    }
  });
  it("keeps the wrist in its neutral bind relation instead of forcing it toward a world-space blade target", () => {
    const f = fixture(),
      neutral = f.hand.quaternion.clone();
    for (const state of [
      "idle",
      "walk",
      "run",
      "sprint",
      "crouch-idle",
      "crouch-walk",
    ] as const) {
      for (let i = 0; i < 90; i++) {
        f.fit.restore();
        // A changing source wrist must not become the neutral carry reference.
        f.hand.quaternion.setFromAxisAngle(
          new T.Vector3(1, 0, 0),
          0.8 * Math.sin(i * 0.1),
        );
        f.fit.apply(state, 1 / 60, true);
        expect(f.hand.quaternion.angleTo(neutral)).toBeLessThan(1e-6);
      }
    }
  });
  it("bends the elbow about its hinge rather than adding axial roll, and keeps the sword level", () => {
    const f = fixture();
    for (const state of [
      "idle",
      "walk",
      "run",
      "sprint",
      "crouch-idle",
      "crouch-walk",
    ] as const) {
      f.fit.restore();
      f.fit.apply(state, 1 / 60, true);
      f.root.updateMatrixWorld(true);
      const axis = f.hand.position.clone().normalize(),
        q = f.lower.quaternion;
      const projection = Math.abs(q.x * axis.x + q.y * axis.y + q.z * axis.z);
      expect(2 * Math.atan2(projection, Math.abs(q.w))).toBeLessThan(1e-6);
      const direction = new T.Vector3(0, 0, 1).transformDirection(
        f.grip.matrixWorld,
      );
      expect(direction.z).toBeGreaterThan(0.99);
      // Straight synthetic bind: within seven degrees. The previous rig used
      // its authored bind and is checked below .08 in the browser.
      expect(Math.abs(direction.y)).toBeLessThan(0.12);
      expect(f.fit.appliedForearmRollRad).toBe(0);
    }
  });
  it("restores the mixer-owned pose before the next frame rather than accumulating an IK rotation", () => {
    const f = fixture(),
      bones = [f.upper, f.lower, f.hand],
      original = bones.map((b) => b.quaternion.clone());
    f.fit.apply("walk", 1 / 60, true);
    const first = f.grip.getWorldPosition(new T.Vector3());
    for (let frame = 0; frame < 120; frame++) {
      f.fit.restore();
      bones.forEach((b, i) =>
        expect(b.quaternion.angleTo(original[i]!)).toBeLessThan(1e-6),
      );
      f.fit.apply("walk", 1 / 60, true);
    }
    expect(
      first.distanceTo(f.grip.getWorldPosition(new T.Vector3())),
    ).toBeLessThan(1e-7);
  });
  it("hands control back to the authored attack and unarmed poses", () => {
    for (const enabled of [false, true]) {
      const f = fixture(),
        bones = [f.upper, f.lower, f.hand],
        original = bones.map((b) => b.quaternion.clone());
      f.fit.apply("idle", 1 / 60, true);
      for (let frame = 0; frame < 60; frame++) {
        f.fit.restore();
        f.fit.apply(enabled ? "combat" : "idle", 1 / 60, enabled);
      }
      bones.forEach((b, i) =>
        expect(b.quaternion.angleTo(original[i]!)).toBeLessThan(1e-6),
      );
    }
  });
});
