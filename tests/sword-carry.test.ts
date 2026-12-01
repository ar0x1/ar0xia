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
  upper.add(lower);
  lower.position.y = -0.28;
  lower.add(hand);
  hand.position.y = -0.27;
  hand.add(grip);
  grip.position.set(0, 0.07, 0.007);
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
  it("positions the grip in front/outside the thigh without detaching it or changing limb lengths", () => {
    const f = fixture();
    f.root.rotation.y = 1.3;
    f.root.position.set(15, 4, -8);
    f.fit.apply("idle", 1 / 60, true);
    f.root.updateMatrixWorld(true);
    const grip = f.root.worldToLocal(f.grip.getWorldPosition(new T.Vector3()));
    expect(grip.z).toBeGreaterThan(0.15);
    expect(grip.x).toBeLessThan(-0.25);
    const matrix = f.grip.matrixWorld
      .clone()
      .premultiply(f.root.matrixWorld.clone().invert());
    const direction = new T.Vector3(0, 0, 1).transformDirection(matrix);
    expect(direction.z).toBeGreaterThan(0.99);
    expect(Math.abs(direction.x)).toBeLessThan(0.5);
    expect(f.hand.quaternion.angleTo(new T.Quaternion())).toBeLessThan(1e-6);
    expect(Math.abs(direction.y)).toBeLessThan(0.08);
    expect(f.grip.parent).toBe(f.hand);
    expect(f.lower.position.length()).toBeCloseTo(0.28);
    expect(f.hand.position.length()).toBeCloseTo(0.27);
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
      expect(2 * Math.atan2(projection, Math.abs(q.w))).toBeLessThan(0.8);
      const direction = new T.Vector3(0, 0, 1).transformDirection(
        f.grip.matrixWorld,
      );
      expect(direction.z).toBeGreaterThan(0.99);
      expect(Math.abs(direction.y)).toBeLessThan(0.01);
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
