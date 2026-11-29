/**
 * Generational 32-bit unsigned Entity ID:
 * - Lower 20 bits: dense slot index (up to 1,048,575 concurrent entities)
 * - Upper 12 bits: generation counter (0..4095, wraps cleanly)
 *
 * Packing index + generation into a primitive number avoids heap wrapper objects
 * while deterministically catching stale references to destroyed entities.
 */
export type EntityId = number;

export const ENTITY_INDEX_BITS = 20;
export const ENTITY_INDEX_MASK = (1 << ENTITY_INDEX_BITS) - 1;
export const ENTITY_GENERATION_MASK = 0xfff;
export const NULL_ENTITY: EntityId = 0xffffffff >>> 0;

export function packEntityId(index: number, generation: number): EntityId {
  const safeIndex = index & ENTITY_INDEX_MASK;
  const safeGen = generation & ENTITY_GENERATION_MASK;
  return ((safeGen << ENTITY_INDEX_BITS) | safeIndex) >>> 0;
}

export function unpackEntityIndex(entity: EntityId): number {
  return entity & ENTITY_INDEX_MASK;
}

export function unpackEntityGeneration(entity: EntityId): number {
  return (entity >>> ENTITY_INDEX_BITS) & ENTITY_GENERATION_MASK;
}
