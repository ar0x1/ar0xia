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

/** Visual-only two-bone fit for an equipped sword. Ordinary locomotion clips have
 * free-swinging arms, not a weapon carry. Keep the palm in front/outside the hip;
 * do not move the weapon away from the hand or alter gameplay hitboxes. */
export class SwordCarryPose {
  private readonly original = [
    new T.Quaternion(),
    new T.Quaternion(),
    new T.Quaternion(),
  ];
  private overridden = false;
  private weight = 1;
  private readonly v = Array.from({ length: 10 }, () => new T.Vector3());
  private readonly q = Array.from({ length: 6 }, () => new T.Quaternion());
  private readonly bones: readonly T.Bone[];
  private readonly bind: T.Quaternion[] = [];
  private forearmRollRad = 0;
  public constructor(
    private readonly root: T.Object3D,
    private readonly upper: T.Bone,
    private readonly lower: T.Bone,
    private readonly hand: T.Bone,
    private readonly grip: T.Object3D,
  ) {
    this.bones = [upper, lower, hand];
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
    return this.forearmRollRad;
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
    this.forearmRollRad = 0;
    if (this.weight < 0.001) return;
    this.bones.forEach((bone, i) => this.original[i]!.copy(bone.quaternion));
    this.overridden = true;
    this.bones.forEach((bone, i) => bone.quaternion.copy(this.bind[i]!));
    this.root.updateWorldMatrix(true, true);
    const [a, b, c, goal, pole, direction, elbow, delta, gripGoal, up] = this
      .v as [
      T.Vector3,
      T.Vector3,
      T.Vector3,
      T.Vector3,
      T.Vector3,
      T.Vector3,
      T.Vector3,
      T.Vector3,
      T.Vector3,
      T.Vector3,
    ];
    this.upper.getWorldPosition(a);
    this.lower.getWorldPosition(b);
    this.hand.getWorldPosition(c);
    const l1 = a.distanceTo(b),
      l2 = b.distanceTo(c);
    if (l1 < 0.001 || l2 < 0.001) return;
    // Root-local +Z is character forward; right hand is on root-local -X.
    // Keep the entire blade ahead of the hips, and angled slightly out/up.
    goal.copy(a);
    this.root.worldToLocal(goal);
    gripGoal.set(-0.43, goal.y - 0.3, 0.28);
    this.root.localToWorld(gripGoal);
    // Aim the wrist; the existing socket offset keeps the hilt in the palm.
    goal.copy(gripGoal);
    direction.copy(goal).sub(a);
    const distance = Math.min(
      l1 + l2 - 0.001,
      Math.max(0.01, direction.length()),
    );
    direction.normalize();
    goal.copy(a).addScaledVector(direction, distance);
    // Project the elbow pole onto the plane perpendicular to shoulder->wrist.
    pole.set(-0.78, 0, 0.55);
    this.root.worldToLocal(delta.copy(a));
    pole.y = delta.y - 0.13;
    this.root.localToWorld(pole);
    pole.sub(a);
    pole.addScaledVector(direction, -pole.dot(direction)).normalize();
    const along = (l1 * l1 - l2 * l2 + distance * distance) / (2 * distance),
      height = Math.sqrt(Math.max(0, l1 * l1 - along * along));
    elbow
      .copy(a)
      .addScaledVector(direction, along)
      .addScaledVector(pole, height);
    this.aim(this.upper, delta.copy(b).sub(a), elbow.sub(a));
    this.upper.updateWorldMatrix(true, true);
    this.lower.getWorldPosition(b);
    this.hand.getWorldPosition(c);
    this.aim(this.lower, delta.copy(c).sub(b), goal.sub(b));
    this.lower.updateWorldMatrix(true, true);
    // Roll the FOREARM around its own length to present the palm forward.
    // This is pronation/supination, not a wrist bend; the wrist stays neutral.
    this.lower.getWorldPosition(b);
    this.hand.getWorldPosition(c);
    direction.copy(c).sub(b).normalize();
    const blade = delta.set(0, 0, 1).transformDirection(this.grip.matrixWorld);
    up.set(-0.15, 0.12, 1).transformDirection(this.root.matrixWorld);
    blade.addScaledVector(direction, -blade.dot(direction)).normalize();
    up.addScaledVector(direction, -up.dot(direction)).normalize();
    this.q[4]!.setFromUnitVectors(blade, up);
    const roll = 2 * Math.acos(Math.min(1, Math.abs(this.q[4]!.w)));
    this.forearmRollRad = Math.min(roll, 1.2);
    if (roll > 1.2)
      this.q[4]!.slerpQuaternions(
        this.q[1]!.identity(),
        this.q[0]!.copy(this.q[4]!),
        1.2 / roll,
      );
    this.lower.getWorldQuaternion(this.q[5]!);
    this.q[4]!.multiply(this.q[5]!);
    this.lower.parent!.getWorldQuaternion(this.q[5]!).invert();
    this.q[5]!.multiply(this.q[4]!);
    this.lower.quaternion.copy(this.q[5]!);
    // Blend coherent joint rotations from the authored pose; neutral wrist has
    // no independently forced world-space rotation.
    this.bones.forEach((bone, i) =>
      bone.quaternion.slerpQuaternions(
        this.original[i]!,
        this.q[0]!.copy(bone.quaternion),
        this.weight,
      ),
    );
    this.upper.updateWorldMatrix(true, true);
  }

  private aim(bone: T.Bone, from: T.Vector3, to: T.Vector3): void {
    this.q[4]!.setFromUnitVectors(from.normalize(), to.normalize());
    bone.getWorldQuaternion(this.q[5]!);
    this.q[4]!.multiply(this.q[5]!);
    bone.parent!.getWorldQuaternion(this.q[5]!).invert();
    this.q[5]!.multiply(this.q[4]!);
    bone.quaternion.copy(this.q[5]!);
  }
}
