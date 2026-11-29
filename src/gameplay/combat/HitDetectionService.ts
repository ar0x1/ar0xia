import type { EntityId } from '../../core/ecs/Entity';
import type { World } from '../../core/ecs/World';
import type { PhysicsWorld } from '../../physics/PhysicsWorld';
import {
  type AttackMoveDefinition,
  CombatantComponent,
  type CombatFaction,
  type DamageOutcome,
} from './CombatTypes';
import { HealthComponent, type HealthSystemService } from './HealthComponent';

export interface ActiveSwingRecord {
  swingId: number;
  readonly hitEntities: Set<EntityId>;
}

export interface SwingHitboxOrigin {
  readonly attackerEntityId: EntityId;
  readonly attackerFaction: CombatFaction;
  readonly footX: number;
  readonly footY: number;
  readonly footZ: number;
  readonly yawRad: number;
  readonly baseAttackPower: number;
}

export interface HitboxTickSummary {
  hitsLanded: number;
  evadedCount: number;
  maxHitstopSec: number;
}

/**
 * Authoritative Rapier-Backed Melee Hitbox & Hurtbox Detection Service (§5).
 *
 * - Queries dedicated Rapier `HURTBOX` colliders via `PhysicsWorld.queryHurtboxesInSphere`
 *   rather than relying on visual weapon mesh triangles.
 * - Filters by faction, directional cleave arc, and vertical reach.
 * - Prevents duplicate hits per swing via `swingRecord.hitEntities` while supporting
 *   multi-target cleaves up to `move.hitbox.maxTargets`.
 */
export class HitDetectionService {
  private nextSwingId = 1;
  private readonly queryScratch: EntityId[] = [];
  private readonly summaryMutable: HitboxTickSummary = {
    hitsLanded: 0,
    evadedCount: 0,
    maxHitstopSec: 0,
  };

  public constructor(
    private readonly world: World,
    private readonly physicsWorld: PhysicsWorld,
    private readonly healthService: HealthSystemService,
    private readonly onTargetDamagedReaction?: (
      targetEntityId: EntityId,
      outcome: DamageOutcome,
      knockbackVx: number,
      knockbackVz: number,
    ) => void,
  ) {}

  public beginNewSwing(record: ActiveSwingRecord): void {
    record.swingId = this.nextSwingId;
    this.nextSwingId += 1;
    record.hitEntities.clear();
  }

  public evaluateActiveMeleeWindow(
    origin: SwingHitboxOrigin,
    move: AttackMoveDefinition,
    swingRecord: ActiveSwingRecord,
  ): Readonly<HitboxTickSummary> {
    this.summaryMutable.hitsLanded = 0;
    this.summaryMutable.evadedCount = 0;
    this.summaryMutable.maxHitstopSec = 0;

    const fwdX = Math.sin(origin.yawRad);
    const fwdZ = Math.cos(origin.yawRad);
    const hb = move.hitbox;

    const centerX = origin.footX + fwdX * hb.forwardOffsetM;
    const centerY = origin.footY + hb.verticalOffsetM;
    const centerZ = origin.footZ + fwdZ * hb.forwardOffsetM;

    const candidateCount = this.physicsWorld.queryHurtboxesInSphere(
      centerX,
      centerY,
      centerZ,
      hb.radiusM,
      this.queryScratch,
      origin.attackerEntityId,
    );

    if (candidateCount === 0) {
      return this.summaryMutable;
    }

    const cosHalfArc = Math.cos((hb.halfArcDeg * Math.PI) / 180);
    const rawDamage = Math.max(1, Math.round(origin.baseAttackPower * move.damageMultiplier));

    for (let i = 0; i < candidateCount; i += 1) {
      if (swingRecord.hitEntities.size >= hb.maxTargets) break;

      const targetId = this.queryScratch[i]!;
      // Duplicate-hit guard: each target can be processed AT MOST ONCE per attack swing!
      if (swingRecord.hitEntities.has(targetId)) continue;

      const targetCombatant = this.world.getComponent(targetId, CombatantComponent);
      const targetHealth = this.world.getComponent(targetId, HealthComponent);
      if (!targetCombatant || !targetHealth || targetHealth.defeated) continue;
      if (targetCombatant.faction === origin.attackerFaction) continue;

      // Directional arc validation from attacker body center to target center
      const toTargetX = targetCombatant.x - origin.footX;
      const toTargetZ = targetCombatant.z - origin.footZ;
      const horizDist = Math.hypot(toTargetX, toTargetZ);

      let dirX = fwdX;
      let dirZ = fwdZ;
      if (horizDist > 0.08) {
        dirX = toTargetX / horizDist;
        dirZ = toTargetZ / horizDist;
        const dot = dirX * fwdX + dirZ * fwdZ;
        // Very close point-blank contact (< 0.85m) always connects; farther requires cleave arc
        if (horizDist > 0.85 && dot < cosHalfArc) {
          continue;
        }
      }

      // Mark processed for this swing BEFORE dispatching so even evaded swings don't spam every tick
      swingRecord.hitEntities.add(targetId);

      const hitX = (centerX + targetCombatant.x) * 0.5;
      const hitY = targetCombatant.y + targetCombatant.hurtboxHeightM * 0.58;
      const hitZ = (centerZ + targetCombatant.z) * 0.5;

      const outcome = this.healthService.applyDamage({
        attackerEntityId: origin.attackerEntityId,
        attackerFaction: origin.attackerFaction,
        targetEntityId: targetId,
        moveId: move.id,
        isHeavy: move.kind === 'heavy',
        rawDamage,
        element: move.element,
        poiseDamage: move.poiseDamage,
        knockbackDirX: dirX,
        knockbackDirZ: dirZ,
        knockbackSpeedMps: move.knockbackSpeedMps,
        hitX,
        hitY,
        hitZ,
      });

      if (outcome.evadedByIframe) {
        this.summaryMutable.evadedCount += 1;
      } else if (outcome.applied) {
        this.summaryMutable.hitsLanded += 1;
        this.summaryMutable.maxHitstopSec = Math.max(
          this.summaryMutable.maxHitstopSec,
          move.hitstopSec,
        );
        this.onTargetDamagedReaction?.(
          targetId,
          outcome,
          dirX * move.knockbackSpeedMps,
          dirZ * move.knockbackSpeedMps,
        );
      }
    }

    return this.summaryMutable;
  }
}
