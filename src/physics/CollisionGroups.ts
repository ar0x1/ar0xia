/**
 * 16-bit collision group bitmasks for AR0XIA's Rapier Physics System (M0 Doc 03 §08).
 *
 * Rapier encodes InteractionGroups as a 32-bit integer:
 *   upper 16 bits = memberships
 *   lower 16 bits = filter mask
 */
export const CollisionLayer = {
  ENVIRONMENT: 1 << 0,
  PLAYER: 1 << 1,
  ENEMY: 1 << 2,
  HITBOX: 1 << 3,
  HURTBOX: 1 << 4,
  INTERACTABLE: 1 << 5,
  CAMERA_OCCLUDER: 1 << 6,
  ALL: 0xffff,
} as const;

export function packInteractionGroups(memberships: number, filter: number): number {
  return (((memberships & 0xffff) << 16) | (filter & 0xffff)) >>> 0;
}

/** Static terrain, walls, cliffs, arches, and large rocks (collide with bodies AND camera). */
export const GROUPS_STATIC_ENVIRONMENT = packInteractionGroups(
  CollisionLayer.ENVIRONMENT | CollisionLayer.CAMERA_OCCLUDER,
  CollisionLayer.ALL,
);

/** Low curbs / small stepping stones (collide with feet, ignored by camera boom). */
export const GROUPS_LOW_OBSTACLE = packInteractionGroups(
  CollisionLayer.ENVIRONMENT,
  CollisionLayer.ALL,
);

/** Playable character capsule & hurtbox (collides with environment, enemies, interactables, hitboxes; ignored by camera). */
export const GROUPS_PLAYER_CHARACTER = packInteractionGroups(
  CollisionLayer.PLAYER | CollisionLayer.HURTBOX,
  CollisionLayer.ENVIRONMENT |
    CollisionLayer.ENEMY |
    CollisionLayer.INTERACTABLE |
    CollisionLayer.HITBOX,
);

/** Enemy character capsule & hurtbox (collides with environment, player, enemies, hitboxes; ignored by camera). */
export const GROUPS_ENEMY_CHARACTER = packInteractionGroups(
  CollisionLayer.ENEMY | CollisionLayer.HURTBOX,
  CollisionLayer.ENVIRONMENT |
    CollisionLayer.PLAYER |
    CollisionLayer.ENEMY |
    CollisionLayer.HITBOX,
);

/** Query filter for active melee/projectile hitbox shape overlaps against HURTBOX colliders. */
export const GROUPS_HITBOX_QUERY = packInteractionGroups(
  CollisionLayer.HITBOX,
  CollisionLayer.HURTBOX,
);

/** Query filter for third-person spring-arm camera obstruction casts. */
export const GROUPS_CAMERA_QUERY = packInteractionGroups(
  CollisionLayer.CAMERA_OCCLUDER,
  CollisionLayer.CAMERA_OCCLUDER,
);

/** Query filter for character downward ground/slope probes. */
export const GROUPS_GROUND_PROBE_QUERY = packInteractionGroups(
  CollisionLayer.PLAYER,
  CollisionLayer.ENVIRONMENT,
);
