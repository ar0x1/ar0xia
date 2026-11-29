import { ENVIRONMENT_ASSET_MANIFEST } from "../../assets/EnvironmentAssetPipeline";
import type { AttackMoveDefinition } from "../../gameplay/combat/CombatTypes";
import { HOLLOW_GLAIVE_ATTACK_MOVE } from "../../gameplay/combat/WeaponTypes";

/**
 * All 9 required modular Enemy AI states (§9 Basic Enemy AI).
 */
export type EnemyAIStateId =
  | "idle"
  | "patrol"
  | "detect"
  | "alert"
  | "approach"
  | "attack"
  | "recover"
  | "staggered"
  | "defeated";

export interface EnemyArchetypeConfig {
  readonly id: string;
  readonly displayName: string;
  readonly encounterRole?: "boss" | "elite";
  /** Explicitly documents temporary rigged prototype model replaceable via manifest (§8). */
  readonly isTemporaryPrototypeModel: boolean;
  readonly modelAssetId: string;
  readonly modelUrl: string;
  readonly capsuleRadiusM: number;
  readonly capsuleHeightM: number;
  readonly maxHealth: number;
  readonly maxPoise: number;
  readonly baseAttackPower: number;
  readonly detectRangeM: number;
  readonly loseAggroRangeM: number;
  readonly leashRangeM: number;
  readonly attackRangeM: number;
  readonly patrolSpeedMps: number;
  readonly approachSpeedMps: number;
  readonly idlePauseSec: number;
  readonly detectDurationSec: number;
  readonly alertDurationSec: number;
  readonly recoverDurationSec: number;
  readonly attackCooldownSec: number;
  readonly staggerDurationSec: number;
  readonly respawnDelaySec: number;
  readonly primaryAttack: AttackMoveDefinition;
  readonly attackPatterns?: readonly AttackMoveDefinition[];
  readonly visualProfile?: "lancer" | "keeper" | "skimmer" | "warden";
}

/**
 * Original AR0XIA Enemy Archetype: **Hollow Aether Construct (*Dissonant Sentinel*)**.
 *
 * A 1.92m tall, 15-bone rigged porcelain-masked obsidian ruin construct armed with
 * an integrated dissonant Aether arm-glaive (`hollow-aether-construct.glb`).
 */
export const HOLLOW_AETHER_CONSTRUCT_ARCHETYPE: EnemyArchetypeConfig = {
  id: "enemy:hollow-aether-construct",
  displayName: "Hollow Aether Construct",
  isTemporaryPrototypeModel: true,
  modelAssetId: ENVIRONMENT_ASSET_MANIFEST.models.hollowAetherConstruct.id,
  modelUrl: ENVIRONMENT_ASSET_MANIFEST.models.hollowAetherConstruct.url,
  capsuleRadiusM: 0.4,
  capsuleHeightM: 1.92,
  maxHealth: 170,
  maxPoise: 54,
  baseAttackPower: 22,
  detectRangeM: 13.5,
  loseAggroRangeM: 22.0,
  leashRangeM: 26.5,
  attackRangeM: 2.35,
  patrolSpeedMps: 1.95,
  approachSpeedMps: 4.35,
  idlePauseSec: 1.8,
  detectDurationSec: 0.28,
  alertDurationSec: 0.38,
  recoverDurationSec: 0.48,
  attackCooldownSec: 1.5,
  staggerDurationSec: 0.46,
  respawnDelaySec: 14.0,
  primaryAttack: HOLLOW_GLAIVE_ATTACK_MOVE,
};

export interface EnemySpawnPlacement {
  readonly spawnId: string;
  readonly archetype: EnemyArchetypeConfig;
  readonly anchorX: number;
  readonly anchorZ: number;
  readonly initialYawRad: number;
  readonly patrolOffsets: readonly (readonly [number, number])[];
}

/**
 * Center of the designated M5 Combat Testing Clearing inside Aurelia Resonance Basin (§13):
 * **Sunbreeze Proving Ring** — broad, flat, tree-cleared meadow arena ~29m northeast of spawn.
 */
export const COMBAT_PROVING_RING_CENTER = {
  x: 44.0,
  z: -16.5,
  radiusM: 15.5,
} as const;

export const DEFAULT_REGION_01_ENEMY_SPAWNS: readonly EnemySpawnPlacement[] = [
  // 1–3. Designated Combat Test Clearing ("Sunbreeze Proving Ring")
  {
    spawnId: "proving-ring-duelist",
    archetype: HOLLOW_AETHER_CONSTRUCT_ARCHETYPE,
    anchorX: 42.5,
    anchorZ: -15.0,
    initialYawRad: -2.1,
    patrolOffsets: [
      [0.0, 0.0],
      [-3.5, 2.8],
      [2.8, 3.2],
    ],
  },
  {
    spawnId: "proving-ring-vanguard-east",
    archetype: HOLLOW_AETHER_CONSTRUCT_ARCHETYPE,
    anchorX: 49.5,
    anchorZ: -18.5,
    initialYawRad: -1.8,
    patrolOffsets: [
      [0.0, 0.0],
      [3.4, -3.2],
      [-2.4, -3.6],
    ],
  },
  {
    spawnId: "proving-ring-vanguard-north",
    archetype: HOLLOW_AETHER_CONSTRUCT_ARCHETYPE,
    anchorX: 41.0,
    anchorZ: -24.5,
    initialYawRad: 0.25,
    patrolOffsets: [
      [0.0, 0.0],
      [-4.2, -2.5],
      [4.0, -2.0],
    ],
  },
  // 4. Natural Open-World Encounter: Astral Waystone Citadel Causeway Guardian
  {
    spawnId: "astral-citadel-sentinel",
    archetype: HOLLOW_AETHER_CONSTRUCT_ARCHETYPE,
    anchorX: -43.5,
    anchorZ: -28.0,
    initialYawRad: 0.72,
    patrolOffsets: [
      [0.0, 0.0],
      [-4.5, -3.5],
      [3.8, 2.8],
    ],
  },
  // 5. Natural Open-World Encounter: Helios Aether Relay Ramp Sentinel
  {
    spawnId: "helios-ramp-sentinel",
    archetype: HOLLOW_AETHER_CONSTRUCT_ARCHETYPE,
    anchorX: 93.0,
    anchorZ: -29.0,
    initialYawRad: -2.2,
    patrolOffsets: [
      [0.0, 0.0],
      [4.8, -3.2],
      [-4.2, 2.6],
    ],
  },
];
