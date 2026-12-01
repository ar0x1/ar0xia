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

/** Visual-only hinge-constrained two-bone fit for an equipped sword. Ordinary locomotion clips have
 * free-swinging arms, not a weapon carry. Keep the palm in front/outside the hip;
 * do not move the weapon away from the hand or alter gameplay hitboxes. */
export class SwordCarryPose {
  private readonly original = [
    new T.Quaternion(),
    new T.Quaternion(),
    new T.Quaternion(),
    new T.Quaternion(),
  ];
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
    private readonly hand: T.Bone,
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
    this.root.updateWorldMatrix(true, true);
    const [a, b, c, elbow, wrist, forward, oldDirection, palm] = this.v as [
      T.Vector3,
      T.Vector3,
      T.Vector3,
      T.Vector3,
      T.Vector3,
      T.Vector3,
      T.Vector3,
      T.Vector3,
    ];
    this.root.worldToLocal(this.upper.getWorldPosition(a));
    this.root.worldToLocal(this.lower.getWorldPosition(b));
    this.root.worldToLocal(this.hand.getWorldPosition(c));
    const l1 = a.distanceTo(b),
      l2 = b.distanceTo(c);
    if (l1 < 0.001 || l2 < 0.001) return;
    // A true elbow hinge: wrist and elbow share their forward coordinate.
    // The forearm stays perpendicular to the blade; no axial forearm roll is
    // added to aim the sword, and the wrist remains in its neutral bind pose.
    wrist.set(-0.34, a.y - 0.32, a.z + Math.min(0.215, l1 * 0.94));
    const dz = wrist.z - a.z,
      upperXY = Math.sqrt(Math.max(0.0001, l1 * l1 - dz * dz));
    let dx = wrist.x - a.x,
      dy = wrist.y - a.y;
    const d = Math.min(
      upperXY + l2 - 0.002,
      Math.max(Math.abs(upperXY - l2) + 0.002, Math.hypot(dx, dy)),
    );
    const length = Math.max(0.0001, Math.hypot(dx, dy));
    dx /= length;
    dy /= length;
    wrist.x = a.x + dx * d;
    wrist.y = a.y + dy * d;
    const along = (upperXY * upperXY - l2 * l2 + d * d) / (2 * d),
      height = Math.sqrt(Math.max(0, upperXY * upperXY - along * along));
    // Choose the outside elbow intersection, never the inward/torso branch.
    const sign = dy > 0 ? 1 : -1;
    elbow.set(
      a.x + dx * along - sign * dy * height,
      a.y + dy * along + sign * dx * height,
      wrist.z,
    );
    this.root.localToWorld(a);
    this.root.localToWorld(elbow);
    this.root.localToWorld(wrist);
    forward.set(0, 0, 1).transformDirection(this.root.matrixWorld);
    this.lower.getWorldPosition(b);
    oldDirection.copy(b).sub(a);
    palm.set(0, 0, 1).transformDirection(this.grip.matrixWorld);
    this.alignFrame(this.upper, oldDirection, palm, elbow.sub(a), forward);
    this.upper.updateWorldMatrix(true, true);
    this.lower.getWorldPosition(b);
    this.hand.getWorldPosition(c);
    oldDirection.copy(c).sub(b);
    palm.set(0, 0, 1).transformDirection(this.grip.matrixWorld);
    this.alignFrame(this.lower, oldDirection, palm, wrist.sub(b), forward);
    this.bones.forEach((bone, i) =>
      bone.quaternion.slerpQuaternions(
        this.original[i]!,
        this.q[0]!.copy(bone.quaternion),
        this.weight,
      ),
    );
    this.upper.updateWorldMatrix(true, true);
  }

  /** Match a whole bone frame, sharing a hinge normal at the elbow. Independent
   * shortest-arc aiming plus axial roll was pinching the elbow skin. */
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
