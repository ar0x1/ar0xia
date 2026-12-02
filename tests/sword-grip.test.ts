import { describe, expect, it } from "vitest";
import * as T from "three/webgpu";
import { SwordGripPose } from "../src/character/SwordGripPose";

function fixture() {
  const hand = new T.Bone(),
    bones = [hand];
  hand.name = "J_Bip_R_Hand";
  for (const finger of ["Index", "Middle", "Ring", "Little", "Thumb"]) {
    let parent = hand;
    for (let i = 1; i <= 3; i++) {
      const bone = new T.Bone();
      bone.name = `J_Bip_R_${finger}${i}`;
      bone.position.set(0, 0.025, 0);
      parent.add(bone);
      bones.push(bone);
      parent = bone;
    }
  }
  const left = new T.Bone();
  left.name = "J_Bip_L_Index1";
  hand.add(left);
  hand.updateMatrixWorld(true);
  const skeleton = new T.Skeleton(bones);
  const grip = new SwordGripPose(hand, skeleton);
  return { hand, bones: bones.slice(1), grip, left };
}

describe("Normalized sword finger grip", () => {
  it("distributes flexion toward the palm, opposes the thumb, and never moves the wrist or left fingers", () => {
    const f = fixture();
    for (let i = 0; i < 60; i++) {
      f.grip.restore();
      f.grip.apply(1 / 60, true);
    }
    for (const bone of f.bones) {
      expect(bone.quaternion.length()).toBeCloseTo(1);
      expect(bone.position.length()).toBeCloseTo(0.025);
      if (!bone.name.includes("Thumb")) {
        const joint = Number(bone.name.slice(-1)) - 1;
        const target = new T.Quaternion().setFromAxisAngle(
          new T.Vector3(1, 0, 0),
          [-0.8, -1.15, -0.75][joint]!,
        );
        expect(bone.quaternion.angleTo(target)).toBeLessThan(1e-5);
      }
    }
    const thumb = f.bones.find((b) => b.name === "J_Bip_R_Thumb1")!;
    expect(thumb.quaternion.z).toBeLessThan(-0.3);
    expect(f.hand.quaternion.angleTo(new T.Quaternion())).toBe(0);
    expect(f.left.quaternion.angleTo(new T.Quaternion())).toBe(0);
  });
  it("restores each incoming mixer pose with no cumulative curl, including equipment handoff", () => {
    const f = fixture(),
      axis = new T.Vector3(0, 0, 1);
    for (let i = 0; i < 180; i++) {
      f.grip.restore();
      const source = new T.Quaternion().setFromAxisAngle(
        axis,
        0.4 * Math.sin(i * 0.1),
      );
      for (const b of f.bones) b.quaternion.copy(source);
      f.grip.apply(1 / 60, i < 90);
      f.grip.restore();
      for (const b of f.bones)
        expect(b.quaternion.angleTo(source)).toBeLessThan(1e-6);
    }
    // Fully unarmed does not retain a stale fist.
    const q = new T.Quaternion().setFromAxisAngle(axis, 0.3);
    f.bones[0]!.quaternion.copy(q);
    f.grip.apply(1 / 60, false);
    expect(f.bones[0]!.quaternion.angleTo(q)).toBeLessThan(1e-6);
  });
  it("takes neutral joints from inverse binds rather than the current retargeted pose", () => {
    const hand = new T.Bone(),
      finger = new T.Bone();
    hand.add(finger);
    finger.name = "J_Bip_R_Index1";
    hand.updateMatrixWorld(true);
    const sk = new T.Skeleton([hand, finger]);
    finger.rotation.set(1.5, 0.6, -0.4);
    const grip = new SwordGripPose(hand, sk);
    for (let i = 0; i < 60; i++) {
      grip.restore();
      grip.apply(1 / 60, true);
    }
    expect(
      finger.quaternion.angleTo(
        new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), -0.8),
      ),
    ).toBeLessThan(1e-5);
  });
});
