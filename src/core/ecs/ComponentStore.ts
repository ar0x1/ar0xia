import { type EntityId, unpackEntityIndex } from './Entity';

export interface ComponentToken<T> {
  readonly key: string;
  readonly __phantom?: T;
}

export function defineComponent<T>(key: string): ComponentToken<T> {
  return Object.freeze({ key });
}

export interface UntypedComponentStore {
  readonly key: string;
  readonly size: number;
  has(entity: EntityId): boolean;
  remove(entity: EntityId): boolean;
  clear(): void;
}

const EMPTY_SLOT = -1;

/**
 * Sparse-set backed dense component store (swap-and-pop on removal).
 * Guarantees O(1) lookup, insertion, and removal, plus contiguous linear iteration
 * with zero per-frame array allocations.
 */
export class ComponentStore<T> implements UntypedComponentStore {
  public readonly key: string;

  private sparse: Int32Array;
  private readonly denseEntities: EntityId[] = [];
  private readonly denseValues: T[] = [];

  public constructor(key: string, initialSparseCapacity: number = 256) {
    this.key = key;
    this.sparse = new Int32Array(Math.max(16, initialSparseCapacity));
    this.sparse.fill(EMPTY_SLOT);
  }

  public get size(): number {
    return this.denseValues.length;
  }

  public get entities(): readonly EntityId[] {
    return this.denseEntities;
  }

  public get values(): readonly T[] {
    return this.denseValues;
  }

  public set(entity: EntityId, component: T): T {
    const index = unpackEntityIndex(entity);
    this.ensureSparseCapacity(index);

    const existingDenseIdx = this.sparse[index] ?? EMPTY_SLOT;
    if (existingDenseIdx !== EMPTY_SLOT && this.denseEntities[existingDenseIdx] === entity) {
      this.denseValues[existingDenseIdx] = component;
      return component;
    }

    const newDenseIdx = this.denseValues.length;
    this.sparse[index] = newDenseIdx;
    this.denseEntities.push(entity);
    this.denseValues.push(component);
    return component;
  }

  public get(entity: EntityId): T | undefined {
    const index = unpackEntityIndex(entity);
    if (index >= this.sparse.length) return undefined;
    const denseIdx = this.sparse[index] ?? EMPTY_SLOT;
    if (denseIdx === EMPTY_SLOT) return undefined;
    if (this.denseEntities[denseIdx] !== entity) return undefined;
    return this.denseValues[denseIdx];
  }

  public has(entity: EntityId): boolean {
    const index = unpackEntityIndex(entity);
    if (index >= this.sparse.length) return false;
    const denseIdx = this.sparse[index] ?? EMPTY_SLOT;
    return denseIdx !== EMPTY_SLOT && this.denseEntities[denseIdx] === entity;
  }

  public remove(entity: EntityId): boolean {
    const index = unpackEntityIndex(entity);
    if (index >= this.sparse.length) return false;

    const denseIdx = this.sparse[index] ?? EMPTY_SLOT;
    if (denseIdx === EMPTY_SLOT || this.denseEntities[denseIdx] !== entity) {
      return false;
    }

    const lastIdx = this.denseValues.length - 1;
    if (denseIdx !== lastIdx) {
      const movedEntity = this.denseEntities[lastIdx]!;
      const movedValue = this.denseValues[lastIdx]!;
      this.denseEntities[denseIdx] = movedEntity;
      this.denseValues[denseIdx] = movedValue;
      this.sparse[unpackEntityIndex(movedEntity)] = denseIdx;
    }

    this.denseEntities.pop();
    this.denseValues.pop();
    this.sparse[index] = EMPTY_SLOT;
    return true;
  }

  public clear(): void {
    this.sparse.fill(EMPTY_SLOT);
    this.denseEntities.length = 0;
    this.denseValues.length = 0;
  }

  private ensureSparseCapacity(index: number): void {
    if (index < this.sparse.length) return;
    let nextLen = this.sparse.length;
    while (nextLen <= index) {
      nextLen *= 2;
    }
    const grown = new Int32Array(nextLen);
    grown.fill(EMPTY_SLOT);
    grown.set(this.sparse);
    this.sparse = grown;
  }
}
