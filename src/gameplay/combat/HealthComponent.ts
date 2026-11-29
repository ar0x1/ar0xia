import { defineComponent } from '../../core/ecs/ComponentStore';
import type { EntityId } from '../../core/ecs/Entity';
import type { World } from '../../core/ecs/World';
import type { EngineEventMap } from '../../core/EngineEvents';
import type { EventBus } from '../../core/EventBus';
import {
  CombatantComponent,
  type DamageOutcome,
  type DamageRequest,
  type DamageResistanceMap,
} from './CombatTypes';

/**
 * Reusable Health, Poise, Shield & Defeat ECS Component (§6 Character Health System).
 *
 * Designed for both Playable Characters and Enemies, with clean fields ready
 * for future M6/M7 shields, elemental resistances, and healing abilities.
 */
export interface HealthData {
  maxHealth: number;
  currentHealth: number;
  /** Prepared for future barrier/shield skills without complex RPG stat bloat. */
  shieldAmount: number;
  maxPoise: number;
  currentPoise: number;
  poiseRegenPerSec: number;
  /** Active during directional dodge i-frames -> triggers clean attack evasion! */
  isDodgeInvulnerable: boolean;
  /** Post-hit invulnerability grace timer preventing multi-frame unfair melt. */
  invulnerableGraceSec: number;
  postHitGraceDurationSec: number;
  defeated: boolean;
  timeSinceLastDamageSec: number;
  outOfCombatRegenDelaySec: number;
  outOfCombatRegenPerSec: number;
  resistances: DamageResistanceMap;
}

export const HealthComponent = defineComponent<HealthData>('HealthComponent');

export interface CreateHealthOptions {
  readonly maxHealth: number;
  readonly maxPoise?: number;
  readonly poiseRegenPerSec?: number;
  readonly postHitGraceDurationSec?: number;
  readonly outOfCombatRegenDelaySec?: number;
  readonly outOfCombatRegenPerSec?: number;
  readonly resistances?: DamageResistanceMap;
}

export function createHealthData(options: CreateHealthOptions): HealthData {
  const maxHp = Math.max(1, options.maxHealth);
  const maxPoise = Math.max(1, options.maxPoise ?? 60);
  return {
    maxHealth: maxHp,
    currentHealth: maxHp,
    shieldAmount: 0,
    maxPoise,
    currentPoise: maxPoise,
    poiseRegenPerSec: options.poiseRegenPerSec ?? 14,
    isDodgeInvulnerable: false,
    invulnerableGraceSec: 0,
    postHitGraceDurationSec: options.postHitGraceDurationSec ?? 0.0,
    defeated: false,
    timeSinceLastDamageSec: 99,
    outOfCombatRegenDelaySec: options.outOfCombatRegenDelaySec ?? 7.0,
    outOfCombatRegenPerSec: options.outOfCombatRegenPerSec ?? 0.0,
    resistances: options.resistances ?? {},
  };
}

/**
 * Reusable Damage Validation, Health Reduction, Poise Stagger & Defeat Service (§6).
 */
export class HealthSystemService {
  public constructor(
    private readonly world: World,
    private readonly eventBus: EventBus<EngineEventMap>,
  ) {}

  public tickEntityTimers(entityId: EntityId, dtSec: number): void {
    const hp = this.world.getComponent(entityId, HealthComponent);
    if (!hp || hp.defeated) return;

    if (hp.invulnerableGraceSec > 0) {
      hp.invulnerableGraceSec = Math.max(0, hp.invulnerableGraceSec - dtSec);
    }

    hp.timeSinceLastDamageSec += dtSec;

    // Recover poise gradually after 1.6s without taking hits
    if (hp.timeSinceLastDamageSec > 1.6 && hp.currentPoise < hp.maxPoise) {
      hp.currentPoise = Math.min(
        hp.maxPoise,
        hp.currentPoise + hp.poiseRegenPerSec * dtSec,
      );
    }

    // Gentle out-of-combat recovery where configured (e.g. Wayfarer exploration recovery)
    if (
      hp.outOfCombatRegenPerSec > 0 &&
      hp.timeSinceLastDamageSec >= hp.outOfCombatRegenDelaySec &&
      hp.currentHealth < hp.maxHealth
    ) {
      const prev = hp.currentHealth;
      hp.currentHealth = Math.min(
        hp.maxHealth,
        hp.currentHealth + hp.outOfCombatRegenPerSec * dtSec,
      );
      if (Math.floor(hp.currentHealth) !== Math.floor(prev)) {
        const combatant = this.world.getComponent(entityId, CombatantComponent);
        if (combatant && (combatant.faction === 'player' || combatant.faction === 'enemy')) {
          this.eventBus.emit('combat:health-changed', {
            entityId,
            faction: combatant.faction,
            currentHealth: Math.round(hp.currentHealth),
            maxHealth: hp.maxHealth,
          });
        }
      }
    }
  }

  public applyDamage(req: DamageRequest): DamageOutcome {
    const hp = this.world.getComponent(req.targetEntityId, HealthComponent);
    const targetCombatant = this.world.getComponent(req.targetEntityId, CombatantComponent);

    if (!hp || !targetCombatant || hp.defeated || req.rawDamage <= 0) {
      return {
        applied: false,
        evadedByIframe: false,
        blockedByGraceOrDefeat: true,
        finalDamage: 0,
        causedStagger: false,
        causedDefeat: false,
      };
    }

    // Friendly-fire rejection
    if (req.attackerFaction === targetCombatant.faction) {
      return {
        applied: false,
        evadedByIframe: false,
        blockedByGraceOrDefeat: true,
        finalDamage: 0,
        causedStagger: false,
        causedDefeat: false,
      };
    }

    // 1. Evasion check: active directional dodge i-frames cleanly evade incoming strikes!
    if (hp.isDodgeInvulnerable) {
      this.eventBus.emit('combat:attack-evaded', {
        evaderEntityId: req.targetEntityId,
        attackerEntityId: req.attackerEntityId,
        x: targetCombatant.x,
        y: targetCombatant.y + 1.0,
        z: targetCombatant.z,
      });
      return {
        applied: false,
        evadedByIframe: true,
        blockedByGraceOrDefeat: false,
        finalDamage: 0,
        causedStagger: false,
        causedDefeat: false,
      };
    }

    // 2. Post-hit invulnerability grace check
    if (hp.invulnerableGraceSec > 0) {
      return {
        applied: false,
        evadedByIframe: false,
        blockedByGraceOrDefeat: true,
        finalDamage: 0,
        causedStagger: false,
        causedDefeat: false,
      };
    }

    // 3. Apply resistance multiplier (prepared for future elemental resistances)
    const resist = Math.max(-1.0, Math.min(0.9, hp.resistances[req.element] ?? 0));
    let finalDmg = Math.max(1, Math.round(req.rawDamage * (1 - resist)));

    // 4. Absorb into shield first if present, then health
    if (hp.shieldAmount > 0) {
      const absorbed = Math.min(hp.shieldAmount, finalDmg);
      hp.shieldAmount -= absorbed;
      finalDmg -= absorbed;
    }

    hp.currentHealth = Math.max(0, hp.currentHealth - finalDmg);
    hp.timeSinceLastDamageSec = 0;
    if (hp.postHitGraceDurationSec > 0) {
      hp.invulnerableGraceSec = hp.postHitGraceDurationSec;
    }

    // 5. Evaluate poise stagger & defeat transitions
    hp.currentPoise -= req.poiseDamage;
    let causedStagger = false;
    if (hp.currentPoise <= 0 && hp.currentHealth > 0) {
      causedStagger = true;
      hp.currentPoise = hp.maxPoise;
    } else if (req.isHeavy && hp.currentHealth > 0) {
      causedStagger = true;
    }

    const causedDefeat = hp.currentHealth <= 0;
    if (causedDefeat) {
      hp.defeated = true;
      targetCombatant.targetable = false;
      targetCombatant.activePhase = 'defeated';
    }

    const targetFaction = targetCombatant.faction === 'player' ? 'player' : 'enemy';

    this.eventBus.emit('combat:damage-dealt', {
      attackerEntityId: req.attackerEntityId,
      targetEntityId: req.targetEntityId,
      targetFaction,
      moveId: req.moveId,
      isHeavy: req.isHeavy,
      amount: finalDmg,
      remainingHealth: Math.round(hp.currentHealth),
      maxHealth: hp.maxHealth,
      hitX: req.hitX,
      hitY: req.hitY,
      hitZ: req.hitZ,
      dirX: req.knockbackDirX,
      dirZ: req.knockbackDirZ,
      causedStagger,
      causedDefeat,
    });

    this.eventBus.emit('combat:health-changed', {
      entityId: req.targetEntityId,
      faction: targetFaction,
      currentHealth: Math.round(hp.currentHealth),
      maxHealth: hp.maxHealth,
    });

    if (causedDefeat) {
      this.eventBus.emit('combat:entity-defeated', {
        entityId: req.targetEntityId,
        faction: targetFaction,
        archetypeId: targetCombatant.archetypeId,
        x: targetCombatant.x,
        y: targetCombatant.y,
        z: targetCombatant.z,
      });
    }

    return {
      applied: true,
      evadedByIframe: false,
      blockedByGraceOrDefeat: false,
      finalDamage: finalDmg,
      causedStagger,
      causedDefeat,
    };
  }

  public reviveFullHealth(entityId: EntityId): void {
    const hp = this.world.getComponent(entityId, HealthComponent);
    const combatant = this.world.getComponent(entityId, CombatantComponent);
    if (!hp) return;

    hp.currentHealth = hp.maxHealth;
    hp.currentPoise = hp.maxPoise;
    hp.defeated = false;
    hp.isDodgeInvulnerable = false;
    hp.invulnerableGraceSec = 0.5;
    hp.timeSinceLastDamageSec = 99;

    if (combatant) {
      combatant.targetable = true;
      combatant.activePhase = 'idle';
      if (combatant.faction === 'player' || combatant.faction === 'enemy') {
        this.eventBus.emit('combat:health-changed', {
          entityId,
          faction: combatant.faction,
          currentHealth: hp.maxHealth,
          maxHealth: hp.maxHealth,
        });
      }
    }
  }
}
