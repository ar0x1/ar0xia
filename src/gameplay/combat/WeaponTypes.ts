import * as THREE from 'three/webgpu';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { AssetHandle, AssetManager } from '../../assets/AssetManager';
import {
  ENVIRONMENT_ASSET_MANIFEST,
  disposeInstanceHierarchy,
  type EnvironmentAssetPipeline,
} from '../../assets/EnvironmentAssetPipeline';
import type { AttackMoveDefinition } from './CombatTypes';

/**
 * Expandable AR0XIA weapon archetype categories (§4 Weapon Architecture).
 */
export type WeaponCategory =
  | 'sword'
  | 'greatsword'
  | 'dual-blades'
  | 'spear'
  | 'ranged'
  | 'catalyst'
  | 'construct-glaive';

export interface WeaponDefinition {
  readonly id: string;
  readonly displayName: string;
  readonly category: WeaponCategory;
  /** Explicitly flags temporary M5 test weapons so gameplay logic stays decoupled. */
  readonly isTemporaryTestWeapon: boolean;
  readonly modelAssetId: string | null;
  readonly modelUrl: string | null;
  readonly attachBoneName: string;
  readonly localPositionOffset: readonly [number, number, number];
  readonly localRotationEuler: readonly [number, number, number];
  readonly localScale: number;
  /** Keep imported PBR colors/metalwork instead of the prototype override. */
  readonly preserveModelMaterials?: boolean;
  /** Art-space correction inside the socket; does not affect combat or fallback. */
  readonly modelTransform?: {
    readonly position: readonly [number, number, number];
    readonly rotation: readonly [number, number, number];
    readonly scale: number;
  };
  readonly baseAttackPower: number;
  readonly postComboCooldownSec: number;
  readonly lightCombo: readonly [
    AttackMoveDefinition,
    AttackMoveDefinition,
    AttackMoveDefinition,
  ];
  readonly heavyAttack: AttackMoveDefinition;
}

/**
 * Default M5 Playable Test Melee Weapon: **Astral Resonance Shortsword** (`sword` archetype).
 *
 * Clearly marked `isTemporaryTestWeapon: true` (§4): all combo timing, hitbox radii,
 * and damage multipliers are pure data so swapping to greatswords, spears, dual blades,
 * or artist-authored swords requires zero controller code changes.
 */
export const AETHER_ASTRAL_BLADE_WEAPON: WeaponDefinition = {
  id: 'wpn:test-aether-astral-blade',
  displayName: 'Astral Resonance Shortsword (M5 Test Archetype)',
  category: 'sword',
  isTemporaryTestWeapon: true,
  modelAssetId: ENVIRONMENT_ASSET_MANIFEST.models.aetherAstralBlade.id,
  modelUrl: ENVIRONMENT_ASSET_MANIFEST.models.aetherAstralBlade.url,
  attachBoneName: 'HandR',
  localPositionOffset: [0.0, -0.04, 0.03],
  localRotationEuler: [0.18, 0.0, 0.0],
  localScale: 1.0,
  baseAttackPower: 28,
  postComboCooldownSec: 0.24,
  lightCombo: [
    {
      id: 'sword-light-1',
      label: 'Light Slash I',
      kind: 'light-1',
      clipAliases: ['Attack1', 'LightAttack1'],
      animTimeScale: 1.08,
      totalDurationSec: 0.44,
      activeStartSec: 0.11,
      activeEndSec: 0.25,
      comboChainReadySec: 0.24,
      comboWindowEndSec: 0.43,
      dodgeCancelAfterSec: 0.04,
      moveCancelAfterSec: 0.34,
      lungeSpeedMps: 4.4,
      lungeStartSec: 0.04,
      lungeEndSec: 0.2,
      damageMultiplier: 1.0,
      element: 'physical',
      poiseDamage: 26,
      knockbackSpeedMps: 2.6,
      hitstopSec: 0.03,
      hitbox: {
        forwardOffsetM: 1.18,
        verticalOffsetM: 1.02,
        radiusM: 1.28,
        halfArcDeg: 95,
        maxTargets: 4,
      },
    },
    {
      id: 'sword-light-2',
      label: 'Rising Cross II',
      kind: 'light-2',
      clipAliases: ['Attack2', 'Attack1'],
      animTimeScale: 1.08,
      totalDurationSec: 0.46,
      activeStartSec: 0.11,
      activeEndSec: 0.26,
      comboChainReadySec: 0.25,
      comboWindowEndSec: 0.45,
      dodgeCancelAfterSec: 0.04,
      moveCancelAfterSec: 0.36,
      lungeSpeedMps: 4.8,
      lungeStartSec: 0.04,
      lungeEndSec: 0.21,
      damageMultiplier: 1.18,
      element: 'physical',
      poiseDamage: 32,
      knockbackSpeedMps: 3.1,
      hitstopSec: 0.035,
      hitbox: {
        forwardOffsetM: 1.22,
        verticalOffsetM: 1.05,
        radiusM: 1.34,
        halfArcDeg: 100,
        maxTargets: 4,
      },
    },
    {
      id: 'sword-light-3',
      label: 'Aether Crescent Finisher III',
      kind: 'light-3',
      clipAliases: ['Attack3', 'Attack1'],
      animTimeScale: 1.04,
      totalDurationSec: 0.62,
      activeStartSec: 0.18,
      activeEndSec: 0.36,
      comboChainReadySec: 0.62,
      comboWindowEndSec: 0.62,
      dodgeCancelAfterSec: 0.06,
      moveCancelAfterSec: 0.48,
      lungeSpeedMps: 6.2,
      lungeStartSec: 0.06,
      lungeEndSec: 0.28,
      damageMultiplier: 1.55,
      element: 'aether',
      poiseDamage: 56,
      knockbackSpeedMps: 5.8,
      hitstopSec: 0.05,
      hitbox: {
        forwardOffsetM: 1.32,
        verticalOffsetM: 1.0,
        radiusM: 1.58,
        halfArcDeg: 135,
        maxTargets: 6,
      },
    },
  ],
  heavyAttack: {
    id: 'sword-heavy-cleave',
    label: 'Astral Severance (Heavy)',
    kind: 'heavy',
    clipAliases: ['HeavyAttack', 'Attack3'],
    animTimeScale: 1.0,
    totalDurationSec: 0.78,
    activeStartSec: 0.27,
    activeEndSec: 0.44,
    comboChainReadySec: 0.78,
    comboWindowEndSec: 0.78,
    dodgeCancelAfterSec: 0.08,
    moveCancelAfterSec: 0.62,
    lungeSpeedMps: 6.8,
    lungeStartSec: 0.14,
    lungeEndSec: 0.36,
    damageMultiplier: 1.92,
    element: 'aether',
    poiseDamage: 78,
    knockbackSpeedMps: 7.4,
    hitstopSec: 0.06,
    hitbox: {
      forwardOffsetM: 1.42,
      verticalOffsetM: 0.98,
      radiusM: 1.72,
      halfArcDeg: 115,
      maxTargets: 6,
    },
  },
};

/** User-supplied katana visual over the unchanged sword combat archetype.
 * Source is Y-up with the upper grip at y=-0.11 after its authored node offset.
 * Rotate +Y to socket +Z and place that grip at the hand before scaling.
 */
export const AZURE_DRAGON_KATANA_WEAPON: WeaponDefinition = {
  ...AETHER_ASTRAL_BLADE_WEAPON,
  id: 'wpn:azure-dragon-katana',
  displayName: 'Azure Dragon Katana',
  modelAssetId: ENVIRONMENT_ASSET_MANIFEST.models.azureDragonKatana.id,
  modelUrl: ENVIRONMENT_ASSET_MANIFEST.models.azureDragonKatana.url,
  preserveModelMaterials: true,
  modelTransform: {
    position: [0, 0, 0.11 * 0.85],
    rotation: [Math.PI / 2, 0, 0],
    scale: 0.85,
  },
};

/** User-selected, embedded-texture sword. Offline origin is the handle center;
 * Blade +Y maps to socket +Z, then palm +X. The carry layer positions the
 * arm; never reverse the sword and force the wrist to compensate. */
export const DARK_NIGHT_SAMURAI_WEAPON: WeaponDefinition = {
  ...AETHER_ASTRAL_BLADE_WEAPON,
  id: 'wpn:dark-night-samurai',
  // Normalized HandR is tilted -0.18rad around X. Cancel it, then point the
  // socket's blade axis across the palm (hand +X), not through it (+Z).
  localRotationEuler: [0.18, Math.PI / 2, 0],
  // Palm-local hilt center (.008, .092, -.025), transformed through HandR.
  localPositionOffset: [0.008, -0.013685, 0.002592],
  displayName: 'Dark Night Samurai',
  modelAssetId: ENVIRONMENT_ASSET_MANIFEST.models.darkNightSamurai.id,
  modelUrl: ENVIRONMENT_ASSET_MANIFEST.models.darkNightSamurai.url,
  preserveModelMaterials: true,
  modelTransform: {
    position: [0, 0, 0],
    rotation: [Math.PI / 2, 0, 0],
    scale: 1,
  },
};

/**
 * Enemy Melee Weapon Definition for the Hollow Aether Construct.
 */
export const HOLLOW_GLAIVE_ATTACK_MOVE: AttackMoveDefinition = {
  id: 'construct-glaive-slash',
  label: 'Dissonant Glaive Cleave',
  kind: 'enemy-melee',
  clipAliases: ['EnemySlash', 'Alert'],
  animTimeScale: 1.0,
  totalDurationSec: 0.98,
  /** Readable 0.44s telegraph preparation before active damage window! (§10) */
  activeStartSec: 0.44,
  activeEndSec: 0.62,
  comboChainReadySec: 0.98,
  comboWindowEndSec: 0.98,
  dodgeCancelAfterSec: 0.98,
  moveCancelAfterSec: 0.98,
  lungeSpeedMps: 4.6,
  lungeStartSec: 0.36,
  lungeEndSec: 0.56,
  damageMultiplier: 1.0,
  element: 'aether',
  poiseDamage: 35,
  knockbackSpeedMps: 4.4,
  hitstopSec: 0.035,
  hitbox: {
    forwardOffsetM: 1.25,
    verticalOffsetM: 1.02,
    radiusM: 1.28,
    halfArcDeg: 85,
    maxTargets: 1,
  },
};

/**
 * Manages visual attachment of a `WeaponDefinition` onto a character bone socket
 * with automatic procedural fallback and zero-leak `AssetManager` disposal.
 */
export class WeaponVisualAttachment {
  public readonly socketGroup = new THREE.Group();
  private gltfHandle: AssetHandle<GLTF> | null = null;
  private readonly ownedHandles: AssetHandle<unknown>[] = [];
  private activeWeapon: WeaponDefinition | null = null;
  private disposed = false;
  private equipRevision = 0;

  public constructor(
    private readonly assetManager: AssetManager,
    private readonly assetPipeline: EnvironmentAssetPipeline,
  ) {
    this.socketGroup.name = 'WeaponSocketAttachmentGroup';
  }

  public get equippedWeapon(): WeaponDefinition | null {
    return this.activeWeapon;
  }

  public async equipToSocket(
    weapon: WeaponDefinition,
    targetParent: THREE.Object3D,
    bladeMaterial: THREE.Material,
  ): Promise<void> {
    this.unequip();
    if (this.disposed) return;

    const revision = this.equipRevision;
    this.activeWeapon = weapon;
    this.socketGroup.position.set(
      weapon.localPositionOffset[0],
      weapon.localPositionOffset[1],
      weapon.localPositionOffset[2],
    );
    this.socketGroup.rotation.set(
      weapon.localRotationEuler[0],
      weapon.localRotationEuler[1],
      weapon.localRotationEuler[2],
    );
    this.socketGroup.scale.setScalar(weapon.localScale);

    if (weapon.modelAssetId && weapon.modelUrl) {
      try {
        const handle = await this.assetPipeline.loadGltf(
          weapon.modelAssetId,
          weapon.modelUrl,
          { castShadow: true, receiveShadow: false },
        );
        if (this.disposed || revision !== this.equipRevision) {
          handle.release();
          return;
        }
        this.gltfHandle = handle;
        const cloned = this.assetPipeline.instantiateGltfScene(
          this.gltfHandle,
          weapon.preserveModelMaterials ? undefined : () => bladeMaterial,
        );
        cloned.name = `EquippedWeapon_${weapon.id}`;
        if (weapon.modelTransform) {
          cloned.position.set(...weapon.modelTransform.position);
          cloned.rotation.set(...weapon.modelTransform.rotation);
          cloned.scale.setScalar(weapon.modelTransform.scale);
        }
        this.socketGroup.add(cloned);
      } catch {
        if (this.disposed || revision !== this.equipRevision) return;
        this.mountProceduralFallbackSword(bladeMaterial);
      }
    } else {
      this.mountProceduralFallbackSword(bladeMaterial);
    }

    targetParent.add(this.socketGroup);
  }

  public unequip(): void {
    this.equipRevision++;
    this.socketGroup.removeFromParent();
    for (const child of this.socketGroup.children) disposeInstanceHierarchy(child);
    this.socketGroup.clear();
    this.gltfHandle?.release();
    this.gltfHandle = null;
    for (let i = this.ownedHandles.length - 1; i >= 0; i -= 1) {
      this.ownedHandles[i]!.release();
    }
    this.ownedHandles.length = 0;
    this.activeWeapon = null;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.unequip();
  }

  private mountProceduralFallbackSword(material: THREE.Material): void {
    const bladeGeo = new THREE.BoxGeometry(0.055, 0.016, 0.88);
    bladeGeo.translate(0, 0, 0.46);
    this.ownedHandles.push(
      this.assetManager.registerImmediate(
        `m5:geo:fallback-blade-${Math.random().toString(36).slice(2, 7)}`,
        'geometry',
        bladeGeo,
        { bytes: 1024, dispose: (g) => g.dispose() },
      ),
    );
    const mesh = new THREE.Mesh(bladeGeo, material);
    mesh.name = 'ProceduralFallbackWeaponBlade';
    mesh.castShadow = true;
    this.socketGroup.add(mesh);
  }
}
