import * as T from "three/webgpu";
import type { CharacterActionStateId } from "./CharacterStates";

const CARRY_STATES = new Set<CharacterActionStateId>([
  "idle",
  "walk",
  "run",
  "sprint",
  "crouch-idle",
  "crouch-walk",
  "land",
]);

/** Visual-only anatomical carry for the normalized humanoid. Keep the shoulder lowered, apply a
 * modest elbow hinge bend, and preserve the neutral wrist and fitted grip.
 * Weapon clearance must not force the elbow up to shoulder height. */
export class SwordCarryPose {
  private readonly original = [
    new T.Quaternion(),
    new T.Quaternion(),
    new T.Quaternion(),
    new T.Quaternion(),
  ];
  private readonly elbowFlex = new T.Quaternion().setFromAxisAngle(
    new T.Vector3(1, 0, 0),
    -0.4,
  );
  private overridden = false;
  private weight = 1;
  private readonly v = Array.from({ length: 12 }, () => new T.Vector3());
  private readonly q = Array.from({ length: 4 }, () => new T.Quaternion());
  private readonly fromFrame = new T.Matrix4();
  private readonly toFrame = new T.Matrix4();
  private readonly bones: readonly T.Bone[];
  private readonly bind: T.Quaternion[] = [];
  public constructor(
    private readonly root: T.Object3D,
    private readonly upper: T.Bone,
    private readonly lower: T.Bone,
    hand: T.Bone,
    private readonly grip: T.Object3D,
  ) {
    // Source locomotion also rotates the clavicle: keep that carry reference
    // neutral, then restore it with the arm before the next mixer update.
    this.bones =
      upper.parent?.name === "J_Bip_R_Shoulder"
        ? [upper, lower, hand, upper.parent as T.Bone]
        : [upper, lower, hand];
    let skeleton: T.Skeleton | null = null;
    root.traverse((n) => {
      if ((n as T.SkinnedMesh).isSkinnedMesh)
        skeleton = (n as T.SkinnedMesh).skeleton;
    });
    const sk = skeleton as T.Skeleton | null;
    for (const bone of this.bones) {
      const index = sk?.bones.indexOf(bone) ?? -1;
      const parentIndex = sk?.bones.indexOf(bone.parent as T.Bone) ?? -1;
      if (sk && index >= 0 && parentIndex >= 0) {
        const local = sk.boneInverses[parentIndex]!.clone().multiply(
          sk.boneInverses[index]!.clone().invert(),
        );
        this.bind.push(new T.Quaternion().setFromRotationMatrix(local));
      } else this.bind.push(bone.quaternion.clone());
    }
  }

  public get appliedForearmRollRad(): number {
    return 0; // No independent axial forearm roll in the hinge fit.
  }

  /** AnimationMixer must see its own previous pose, not last frame's IK result. */
  public restore(): void {
    if (!this.overridden) return;
    this.bones.forEach((bone, i) => bone.quaternion.copy(this.original[i]!));
    this.overridden = false;
  }

  public apply(
    state: CharacterActionStateId,
    dt: number,
    enabled: boolean,
  ): void {
    const carried = CARRY_STATES.has(state);
    const target = enabled && carried ? 1 : 0;
    this.weight +=
      (target - this.weight) * (1 - Math.exp(-Math.max(0, dt) * 24));
    if (this.weight < 0.001) return;
    this.bones.forEach((bone, i) => this.original[i]!.copy(bone.quaternion));
    this.overridden = true;
    this.bones.forEach((bone, i) => bone.quaternion.copy(this.bind[i]!));
    const a = this.v[0]!,
      b = this.v[1]!,
      direction = this.v[2]!,
      forward = this.v[3]!,
      palm = this.v[4]!;
    // Pose the joints, not a wrist target: demanding that even the pommel sit
    // ahead of the hips raised the elbow almost to shoulder height. Keep the
    // upper arm lowered and use only modest flexion about the local elbow hinge.
    this.lower.quaternion.multiply(this.elbowFlex);
    this.root.updateWorldMatrix(true, true);
    this.upper.getWorldPosition(a);
    this.lower.getWorldPosition(b);
    direction
      .set(-0.12, -0.26, 0.035)
      .transformDirection(this.root.matrixWorld);
    forward.set(0, 0, 1).transformDirection(this.root.matrixWorld);
    palm.set(0, 0, 1).transformDirection(this.grip.matrixWorld);
    this.alignFrame(this.upper, b.sub(a), palm, direction, forward);
    this.bones.forEach((bone, i) =>
      bone.quaternion.slerpQuaternions(
        this.original[i]!,
        this.q[0]!.copy(bone.quaternion),
        this.weight,
      ),
    );
    this.upper.updateWorldMatrix(true, true);
  }

  /** Aim the whole lowered arm frame. The lower arm is already posed about its
   * own hinge; never independently aim/twist it to satisfy a sword target. */
  private alignFrame(
    bone: T.Bone,
    from: T.Vector3,
    normal: T.Vector3,
    to: T.Vector3,
    targetNormal: T.Vector3,
  ): void {
    const x = this.v[8]!,
      y = this.v[9]!,
      z = this.v[10]!;
    x.copy(from).normalize();
    y.copy(normal).addScaledVector(x, -normal.dot(x)).normalize();
    z.crossVectors(x, y).normalize();
    this.fromFrame.makeBasis(x, y, z);
    x.copy(to).normalize();
    y.copy(targetNormal).addScaledVector(x, -targetNormal.dot(x)).normalize();
    z.crossVectors(x, y).normalize();
    this.toFrame.makeBasis(x, y, z);
    this.q[0]!.setFromRotationMatrix(this.toFrame);
    this.q[1]!.setFromRotationMatrix(this.fromFrame).invert();
    this.q[0]!.multiply(this.q[1]!);
    bone.getWorldQuaternion(this.q[1]!);
    this.q[0]!.multiply(this.q[1]!);
    bone.parent!.getWorldQuaternion(this.q[1]!).invert();
    bone.quaternion.copy(this.q[1]!.multiply(this.q[0]!));
  }
}
