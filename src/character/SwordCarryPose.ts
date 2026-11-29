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
  private readonly v = Array.from({ length: 12 }, () => new T.Vector3());
  private readonly q = Array.from({ length: 6 }, () => new T.Quaternion());
  private readonly relative = new T.Matrix4();
  private readonly look = new T.Matrix4();
  private readonly scale = new T.Vector3();
  private readonly bones: readonly T.Bone[];
  public constructor(
    private readonly root: T.Object3D,
    private readonly upper: T.Bone,
    private readonly lower: T.Bone,
    private readonly hand: T.Bone,
    private readonly grip: T.Object3D,
  ) {
    this.bones = [upper, lower, hand];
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
    this.root.updateWorldMatrix(true, true);
    const [
      a,
      b,
      c,
      goal,
      pole,
      direction,
      elbow,
      delta,
      offset,
      gripGoal,
      up,
      zero,
    ] = this.v as [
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
    gripGoal.set(-0.34, goal.y - 0.28, 0.29);
    this.root.localToWorld(gripGoal);
    direction.set(-0.12, 0.15, 1).normalize();
    up.set(0, 1, 0);
    zero.set(0, 0, 0);
    this.look.lookAt(zero, direction, up); // socket -Z points along the blade
    this.q[0]!.setFromRotationMatrix(this.look);
    this.root.getWorldQuaternion(this.q[1]!);
    this.q[0]!.premultiply(this.q[1]!);
    // Hand -> actual equipped grip includes the existing palm/socket offsets.
    this.relative
      .copy(this.hand.matrixWorld)
      .invert()
      .multiply(this.grip.matrixWorld);
    this.relative.decompose(offset, this.q[2]!, this.scale);
    this.q[3]!.copy(this.q[0]!).multiply(this.q[2]!.invert()); // desired hand world rotation
    this.hand.getWorldScale(this.scale);
    offset.multiply(this.scale).applyQuaternion(this.q[3]!);
    goal.copy(gripGoal).sub(offset);
    direction.copy(goal).sub(a);
    const distance = Math.min(
      l1 + l2 - 0.001,
      Math.max(0.01, direction.length()),
    );
    direction.normalize();
    goal.copy(a).addScaledVector(direction, distance);
    // Project the elbow pole onto the plane perpendicular to shoulder->wrist.
    pole.set(-0.72, 0, 0.04);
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
    this.hand.parent!.getWorldQuaternion(this.q[4]!).invert();
    this.q[4]!.multiply(this.q[3]!);
    this.hand.quaternion.slerp(this.q[4]!, this.weight);
    this.hand.updateWorldMatrix(true, true);
  }

  private aim(bone: T.Bone, from: T.Vector3, to: T.Vector3): void {
    this.q[4]!.setFromUnitVectors(from.normalize(), to.normalize());
    bone.getWorldQuaternion(this.q[5]!);
    this.q[4]!.multiply(this.q[5]!);
    bone.parent!.getWorldQuaternion(this.q[5]!).invert();
    this.q[5]!.multiply(this.q[4]!);
    bone.quaternion.slerp(this.q[5]!, this.weight);
  }
}
