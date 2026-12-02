import * as T from "three/webgpu";

/** Normalized-rig cylindrical grip. Retargeted world-space finger motion is not
 * a reliable local grip after fitting the parent arm. Never aim the wrist here. */
export class SwordGripPose {
  private readonly joints: Array<{
    bone: T.Bone;
    original: T.Quaternion;
    target: T.Quaternion;
  }> = [];
  private overridden = false;
  private weight = 0;

  public constructor(hand: T.Bone, skeleton: T.Skeleton) {
    const x = new T.Vector3(1, 0, 0),
      z = new T.Vector3(0, 0, 1);
    hand.traverse((node) => {
      const match = /^J_Bip_R_(Index|Middle|Ring|Little|Thumb)([123])$/.exec(
        node.name,
      );
      if (!(node as T.Bone).isBone || !match) return;
      const bone = node as T.Bone,
        index = skeleton.bones.indexOf(bone),
        parent = skeleton.bones.indexOf(bone.parent as T.Bone);
      if (index < 0 || parent < 0) return;
      const bind = skeleton.boneInverses[parent]!.clone().multiply(
        skeleton.boneInverses[index]!.clone().invert(),
      );
      const target = new T.Quaternion().setFromRotationMatrix(bind).normalize(),
        joint = Number(match[2]) - 1,
        thumb = match[1] === "Thumb";
      // Flexion toward the palm (-Z), not backwards through the back of hand.
      // A distributed curl leaves room for the hilt instead of folding every
      // phalanx by the same ~80 degrees. Thumb opposition closes the grip.
      target.multiply(
        new T.Quaternion().setFromAxisAngle(
          x,
          (thumb ? [-0.25, -0.55, -0.45] : [-0.8, -1.15, -0.75])[joint]!,
        ),
      );
      if (thumb)
        target.multiply(
          new T.Quaternion().setFromAxisAngle(z, [-0.85, -0.25, 0][joint]!),
        );
      this.joints.push({ bone, original: bone.quaternion.clone(), target });
    });
  }

  public restore(): void {
    if (!this.overridden) return;
    for (const j of this.joints) j.bone.quaternion.copy(j.original);
    this.overridden = false;
  }

  public apply(dt: number, equipped: boolean): void {
    this.weight +=
      ((equipped ? 1 : 0) - this.weight) *
      (1 - Math.exp(-Math.max(0, dt) * 30));
    if (this.weight < 0.001) return;
    for (const j of this.joints) {
      j.original.copy(j.bone.quaternion);
      j.bone.quaternion.slerp(j.target, this.weight);
    }
    this.overridden = true;
  }
}
