import { SwordGripPose } from "./SwordGripPose";
import { SwordCarryPose } from "./SwordCarryPose";
import { disposeInstanceHierarchy } from "../assets/EnvironmentAssetPipeline";
import * as THREE from "three/webgpu";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  CharacterAnimationController,
  DEFAULT_ANIMATION_STATE_TABLE,
} from "../animation/CharacterAnimationController";
import type { AssetHandle, AssetManager } from "../assets/AssetManager";
import {
  ENVIRONMENT_ASSET_MANIFEST,
  type EnvironmentAssetPipeline,
} from "../assets/EnvironmentAssetPipeline";
import type { MaterialLibrary } from "../rendering/MaterialLibrary";
import type { CharacterActionStateId } from "./CharacterStates";

export interface CharacterVisualRigOptions {
  readonly assetId?: string;
  readonly assetUrl?: string;
  /** Preserve authored color/alpha/PBR maps rather than the prototype shader. */
  readonly preserveMaterials?: boolean;
}

/**
 * Decoupled 3D Playable Character Visual & Skeletal Rig (§2 & §6).
 *
 * Loads a rigged/skinned glTF/GLB humanoid (`kawaii.glb` by default,
 * replaceable via `CharacterVisualRigOptions` without touching controller or physics),
 * preserves the character’s authored textures, aligns boot soles to Y = 0.000, and drives
 * skeletal blending through `CharacterAnimationController`.
 */
export class CharacterVisualRig {
  public readonly rootGroup = new THREE.Group();
  public animationController: CharacterAnimationController | null = null;

  private gltfHandle: AssetHandle<GLTF> | null = null;
  private readonly ownedHandles: AssetHandle<unknown>[] = [];
  private modelContainer = new THREE.Group();
  private groundRingMesh: THREE.Mesh | null = null;
  private boneCount = 0;
  private usingFallbackPrototype = false;
  private disposed = false;
  private swordCarry: SwordCarryPose | null = null;
  private swordCarryEnabled = false;
  private swordGrip: SwordGripPose | null = null;

  public constructor(
    private readonly assetManager: AssetManager,
    private readonly assetPipeline: EnvironmentAssetPipeline,
    private readonly materialLibrary: MaterialLibrary,
  ) {
    this.rootGroup.name = "M3_PlayableAnimeCharacterRoot";
    this.modelContainer.name = "CharacterModelOffsetContainer";
    this.rootGroup.add(this.modelContainer);
  }

  public get skeletonBoneCount(): number {
    return this.boneCount;
  }

  public get isUsingFallbackPrototype(): boolean {
    return this.usingFallbackPrototype;
  }

  /**
   * Resolves a named skeletal bone (case-insensitive, e.g. `HandR`) for modular weapon sockets.
   */
  public findBoneByName(boneName: string): THREE.Bone | null {
    const target = boneName.trim().toLowerCase();
    let matched: THREE.Bone | null = null;
    this.modelContainer.traverse((obj) => {
      if (
        !matched &&
        (obj as THREE.Bone).isBone &&
        obj.name.trim().toLowerCase() === target
      ) {
        matched = obj as THREE.Bone;
      }
    });
    return matched;
  }

  public async init(
    parent: THREE.Object3D,
    options?: CharacterVisualRigOptions,
  ): Promise<void> {
    if (this.disposed) return;
    const manifestModel = ENVIRONMENT_ASSET_MANIFEST.models.kawaii;
    const assetId = options?.assetId ?? manifestModel.id;
    const assetUrl = options?.assetUrl ?? manifestModel.url;

    const animeCharMat = this.materialLibrary.createAnimeCharacterMaterial(
      `${assetId}:tsl-anime-mat`,
      { vertexColors: true },
    );

    try {
      const handle = await this.assetPipeline.loadGltf(assetId, assetUrl, {
        castShadow: true,
        receiveShadow: true,
      });

      if (this.disposed) {
        handle.release();
        return;
      }
      this.gltfHandle = handle;
      const preserveMaterials =
        options?.preserveMaterials ?? assetId === manifestModel.id;
      const clonedRig = this.assetPipeline.instantiateSkinnedGltfScene(
        handle,
        preserveMaterials
          ? undefined
          : (_meshName, originalMat) => {
              if (
                originalMat instanceof THREE.MeshStandardMaterial &&
                originalMat.map !== null
              ) {
                return this.materialLibrary.createAnimeCharacterMaterial(
                  `${assetId}:tsl-tex-mat`,
                  {
                    vertexColors: originalMat.vertexColors,
                    map: originalMat.map,
                  },
                );
              }
              return animeCharMat;
            },
      );

      let detectedBones = 0;
      clonedRig.traverse((node) => {
        if (node instanceof THREE.Mesh) {
          node.castShadow = true;
          node.receiveShadow = true;
          // Prevent skinning bounding-box culling glitches during wide sprint/jump poses
          node.frustumCulled = false;
        }
        if ((node as THREE.SkinnedMesh).isSkinnedMesh) {
          const skinned = node as THREE.SkinnedMesh;
          detectedBones = Math.max(
            detectedBones,
            skinned.skeleton.bones.length,
          );
        }
      });
      this.boneCount = detectedBones;

      // Measure unposed mesh bounds to guarantee exact sole alignment at Y = 0.000
      const bbox = new THREE.Box3().setFromObject(clonedRig);
      if (Number.isFinite(bbox.min.y) && Math.abs(bbox.min.y) > 0.002) {
        clonedRig.position.y = -bbox.min.y;
      }

      this.modelContainer.add(clonedRig);
      // The imported rig has shorter strides than the old procedural avatar.
      // Use its offline-measured gait speeds instead of letting feet slide at
      // the prototype’s reference speeds. Physics still owns all translation.
      const gaitSpeeds = preserveMaterials
        ? clonedRig.getObjectByName("Kawaii")?.userData.locomotionReferenceMps
        : undefined;
      const descriptors = DEFAULT_ANIMATION_STATE_TABLE.map((descriptor) => {
        const speed: unknown = gaitSpeeds?.[descriptor.stateId];
        return typeof speed === "number" &&
          Number.isFinite(speed) &&
          speed > 0.3 &&
          speed < 12
          ? {
              ...descriptor,
              referenceSpeedMps: speed,
              minTimeScale: 0.5,
              // Shorter imported legs require >2x playback at unchanged sprint speed.
              maxTimeScale: 3.5,
            }
          : descriptor;
      });
      this.animationController = new CharacterAnimationController(
        clonedRig,
        this.gltfHandle.data.animations,
        descriptors,
      );
      this.animationController.transitionTo("idle", 0);
    } catch {
      if (this.disposed) return;
      this.gltfHandle?.release();
      this.gltfHandle = null;
      // Offline headless test fallback: build an articulated multi-bone skeletal humanoid
      this.usingFallbackPrototype = true;
      const { rigRoot, clips, bonesCount } =
        this.buildArticulatedFallbackRig(animeCharMat);
      this.boneCount = bonesCount;
      this.modelContainer.add(rigRoot);
      this.animationController = new CharacterAnimationController(
        rigRoot,
        clips,
      );
      this.animationController.transitionTo("idle", 0);
    }

    this.buildSubtleFootContactRing();
    parent.add(this.rootGroup);
  }

  /** Optional equipped-weapon art fit; only affects the character's right arm. */
  public setSwordCarry(enabled: boolean, grip?: THREE.Object3D): void {
    this.swordCarryEnabled = enabled;
    if (this.swordCarry || !grip) return;
    const upper = this.findBoneByName("J_Bip_R_UpperArm");
    const lower = this.findBoneByName("J_Bip_R_LowerArm");
    const hand = this.findBoneByName("J_Bip_R_Hand");
    if (upper && lower && hand) {
      this.rootGroup.traverse((node) => {
        if (!this.swordGrip && (node as THREE.SkinnedMesh).isSkinnedMesh)
          this.swordGrip = new SwordGripPose(
            hand,
            (node as THREE.SkinnedMesh).skeleton,
          );
      });
      this.swordCarry = new SwordCarryPose(
        this.rootGroup,
        upper,
        lower,
        hand,
        grip,
      );
    }
  }

  public syncTransformAndAnimation(
    x: number,
    y: number,
    z: number,
    yawRad: number,
    state: CharacterActionStateId,
    planarSpeedMps: number,
    grounded: boolean,
    dtSec: number,
  ): void {
    if (this.disposed) return;

    this.rootGroup.position.set(x, y, z);
    this.rootGroup.rotation.set(0, yawRad, 0);

    if (this.groundRingMesh) {
      this.groundRingMesh.visible = grounded;
    }

    this.swordGrip?.restore();
    this.swordCarry?.restore();
    this.animationController?.syncAndStep(state, planarSpeedMps, dtSec);
    this.swordCarry?.apply(state, dtSec, this.swordCarryEnabled);
    this.swordGrip?.apply(dtSec, this.swordCarryEnabled);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    this.swordGrip?.restore();
    this.swordCarry?.restore();
    this.swordCarry = null;
    this.swordGrip = null;
    this.animationController?.dispose();
    this.animationController = null;

    disposeInstanceHierarchy(this.rootGroup);
    this.rootGroup.removeFromParent();
    this.modelContainer.clear();
    this.rootGroup.clear();
    this.groundRingMesh = null;

    this.gltfHandle?.release();
    this.gltfHandle = null;

    for (let i = this.ownedHandles.length - 1; i >= 0; i -= 1) {
      this.ownedHandles[i]!.release();
    }
    this.ownedHandles.length = 0;
  }

  private buildSubtleFootContactRing(): void {
    const ringGeo = new THREE.RingGeometry(0.22, 0.3, 24);
    ringGeo.rotateX(-Math.PI * 0.5);
    const ringMat = new THREE.MeshBasicNodeMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });

    this.ownedHandles.push(
      this.assetManager.registerImmediate(
        "m3:geo:foot-ring",
        "geometry",
        ringGeo,
        {
          bytes: 1024,
          dispose: (g) => g.dispose(),
        },
      ),
      this.assetManager.registerImmediate(
        "m3:mat:foot-ring",
        "material",
        ringMat,
        {
          bytes: 512,
          dispose: (m) => m.dispose(),
        },
      ),
    );

    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.015;
    ring.name = "FootGroundingIndicator";
    this.groundRingMesh = ring;
    this.rootGroup.add(ring);
  }

  private buildArticulatedFallbackRig(material: THREE.Material): {
    rigRoot: THREE.Group;
    clips: THREE.AnimationClip[];
    bonesCount: number;
  } {
    const rigRoot = new THREE.Group();
    rigRoot.name = "ArticulatedHumanoidFallbackPrototype";

    const hips = new THREE.Bone();
    hips.name = "Hips";
    hips.position.set(0, 0.92, 0);

    const chest = new THREE.Bone();
    chest.name = "Chest";
    chest.position.set(0, 0.34, 0);
    hips.add(chest);

    const head = new THREE.Bone();
    head.name = "Head";
    head.position.set(0, 0.26, 0);
    chest.add(head);

    const legL = new THREE.Bone();
    legL.name = "UpperLegL";
    legL.position.set(0.1, -0.04, 0);
    hips.add(legL);

    const legR = new THREE.Bone();
    legR.name = "UpperLegR";
    legR.position.set(-0.1, -0.04, 0);
    hips.add(legR);

    const torsoMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.12, 0.56, 10),
      material,
    );
    chest.add(torsoMesh);

    const headMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 12, 10),
      material,
    );
    head.add(headMesh);

    const legGeo = new THREE.CylinderGeometry(0.055, 0.045, 0.88, 8);
    legGeo.translate(0, -0.44, 0);
    const legMeshL = new THREE.Mesh(legGeo, material);
    const legMeshR = new THREE.Mesh(legGeo, material);
    legL.add(legMeshL);
    legR.add(legMeshR);

    this.ownedHandles.push(
      this.assetManager.registerImmediate(
        "m3:geo:fallback-rig-parts",
        "geometry",
        [torsoMesh.geometry, headMesh.geometry, legGeo] as const,
        {
          bytes: 4096,
          dispose: ([g1, g2, g3]) => {
            g1.dispose();
            g2.dispose();
            g3.dispose();
          },
        },
      ),
    );

    rigRoot.add(hips);

    const idleClip = new THREE.AnimationClip("Idle", 1.6, [
      new THREE.VectorKeyframeTrack(
        "Hips.position",
        [0, 0.8, 1.6],
        [0, 0.92, 0, 0, 0.94, 0, 0, 0.92, 0],
      ),
    ]);
    const runClip = new THREE.AnimationClip("Run", 0.6, [
      new THREE.QuaternionKeyframeTrack(
        "UpperLegL.quaternion",
        [0, 0.15, 0.3, 0.45, 0.6],
        [
          0, 0, 0, 1, -0.45, 0, 0, 0.893, 0, 0, 0, 1, 0.45, 0, 0, 0.893, 0, 0,
          0, 1,
        ],
      ),
      new THREE.QuaternionKeyframeTrack(
        "UpperLegR.quaternion",
        [0, 0.15, 0.3, 0.45, 0.6],
        [
          0, 0, 0, 1, 0.45, 0, 0, 0.893, 0, 0, 0, 1, -0.45, 0, 0, 0.893, 0, 0,
          0, 1,
        ],
      ),
    ]);

    return { rigRoot, clips: [idleClip, runClip], bonesCount: 5 };
  }
}
