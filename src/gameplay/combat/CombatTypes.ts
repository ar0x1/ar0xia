import { defineComponent } from '../../core/ecs/ComponentStore';
import type { EntityId } from '../../core/ecs/Entity';

export type CombatFaction = 'player' | 'enemy' | 'neutral';

/**
 * Expandable damage channel taxonomy (§16 Future Expansion Architecture).
 * M5 actively uses `'physical'` and `'aether'`; future elemental reactions
 * (`pyro`, `cryo`, `volt`, `gale`) slot into this union & resistance map cleanly.
 */
export type DamageElementType = 'physical' | 'aether' | 'resonance';

export type AttackKindId =
  | 'light-1'
  | 'light-2'
  | 'light-3'
  | 'heavy'
  | 'enemy-melee'
  | 'skill';

export type CombatPhaseId =
  | 'idle'
  | 'attack-windup'
  | 'attack-active'
  | 'attack-recovery'
  | 'dodge'
  | 'hit-stagger'
  | 'defeated';

export interface AttackHitboxSpec {
  /** Forward offset along attacker facing (+Z) from capsule center (meters). */
  readonly forwardOffsetM: number;
  /** Vertical offset above foot sole Y = 0 (meters). */
  readonly verticalOffsetM: number;
  /** Authoritative Rapier sphere hurtbox query radius (meters). */
  readonly radiusM: number;
  /** Horizontal cleave half-angle in degrees (e.g. 95° = 190° frontal arc; 180° = full 360° spin). */
  readonly halfArcDeg: number;
  /** Maximum distinct hurtbox targets damaged in a single swing. */
  readonly maxTargets: number;
}

/**
 * Data-driven attack frame/timing definition (§2, §3 & §12).
 *
 * Damage is strictly synchronized to `[activeStartSec, activeEndSec]` — NEVER
 * applied merely because an attack animation started.
 */
export interface AttackMoveDefinition {
  readonly id: string;
  readonly label: string;
  readonly kind: AttackKindId;
  readonly clipAliases: readonly string[];
  readonly animTimeScale: number;
  readonly totalDurationSec: number;
  readonly activeStartSec: number;
  readonly activeEndSec: number;
  /** Earliest elapsed time where buffered next-combo input can chain seamlessly. */
  readonly comboChainReadySec: number;
  /** Latest elapsed time where combo input still chains to the next stage. */
  readonly comboWindowEndSec: number;
  /** Earliest elapsed time where dodge input can cancel the move. */
  readonly dodgeCancelAfterSec: number;
  /** Earliest elapsed time where locomotion input can gently cancel late recovery. */
  readonly moveCancelAfterSec: number;
  /** Forward lunge step speed during `[lungeStartSec, lungeEndSec]` (m/s). */
  readonly lungeSpeedMps: number;
  readonly lungeStartSec: number;
  readonly lungeEndSec: number;
  readonly damageMultiplier: number;
  readonly element: DamageElementType;
  readonly poiseDamage: number;
  readonly knockbackSpeedMps: number;
  readonly hitstopSec: number;
  readonly hitbox: AttackHitboxSpec;
}

/**
 * Character-configurable dodge & evasion profile (§3 Dodge and Evasion).
 * Allows future playable characters to customize dash speed, i-frames, and charges.
 */
export interface DodgeProfileConfig {
  readonly durationSec: number;
  readonly peakSpeedMps: number;
  readonly endSpeedMps: number;
  readonly iframeStartSec: number;
  readonly iframeEndSec: number;
  readonly maxConsecutiveDashes: number;
  readonly singleDashCooldownSec: number;
  readonly chainRecoveryCooldownSec: number;
  readonly clipAliases: readonly string[];
}

export const DEFAULT_WAYFARER_DODGE_PROFILE: DodgeProfileConfig = {
  durationSec: 0.38,
  peakSpeedMps: 11.4,
  endSpeedMps: 4.2,
  iframeStartSec: 0.02,
  iframeEndSec: 0.28,
  maxConsecutiveDashes: 2,
  singleDashCooldownSec: 0.55,
  chainRecoveryCooldownSec: 0.85,
  clipAliases: ['Dodge', 'Dash', 'Sprint'],
};

export type DamageResistanceMap = Partial<Record<DamageElementType, number>>;

export interface DamageRequest {
  readonly attackerEntityId: EntityId;
  readonly attackerFaction: CombatFaction;
  readonly targetEntityId: EntityId;
  readonly moveId: string;
  readonly isHeavy: boolean;
  readonly rawDamage: number;
  readonly element: DamageElementType;
  readonly poiseDamage: number;
  readonly knockbackDirX: number;
  readonly knockbackDirZ: number;
  readonly knockbackSpeedMps: number;
  readonly hitX: number;
  readonly hitY: number;
  readonly hitZ: number;
}

export interface DamageOutcome {
  readonly applied: boolean;
  readonly evadedByIframe: boolean;
  readonly blockedByGraceOrDefeat: boolean;
  readonly finalDamage: number;
  readonly causedStagger: boolean;
  readonly causedDefeat: boolean;
}

/**
 * Shared ECS Combatant Spatial & Faction Component for Player and Enemies.
 */
export interface CombatantData {
  faction: CombatFaction;
  archetypeId: string;
  displayName: string;
  x: number;
  y: number;
  z: number;
  yawRad: number;
  hurtboxHeightM: number;
  hurtboxRadiusM: number;
  targetable: boolean;
  activePhase: CombatPhaseId;
}

export const CombatantComponent = defineComponent<CombatantData>('CombatantComponent');

// ============================================================================
// Future Expansion Extension Contracts (§16 — Clean Interfaces Only, Zero Bloat)
// ============================================================================

export interface ICharacterAbilityDefinition {
  readonly skillId: string;
  readonly slot: 'resonance-skill' | 'ultimate-liberation' | 'intro-skill';
  readonly cooldownSec: number;
  readonly energyCost: number;
  readonly move: AttackMoveDefinition;
}

export interface IStatusEffectModifier {
  readonly effectId: string;
  readonly durationSec: number;
  onTick?(targetEntityId: EntityId, dtSec: number): void;
}
