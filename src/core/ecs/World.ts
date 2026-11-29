import {
  ComponentStore,
  type ComponentToken,
  type UntypedComponentStore,
} from './ComponentStore';
import {
  ENTITY_GENERATION_MASK,
  ENTITY_INDEX_MASK,
  type EntityId,
  packEntityId,
  unpackEntityGeneration,
  unpackEntityIndex,
} from './Entity';
import type { ISystem, SystemPhase, SystemTickContext } from './System';

const PHASE_ORDER: readonly SystemPhase[] = [
  'preUpdate',
  'fixedUpdate',
  'postUpdate',
  'render',
];

/**
 * Lightweight generational ECS World.
 * Coordinates entity lifetimes, sparse-set component stores, zero-allocation queries,
 * and priority-sorted deterministic system execution stages.
 */
export class World {
  private readonly generations: Uint16Array[] = [];
  private readonly aliveFlags: Uint8Array[] = [];
  private readonly freeIndices: number[] = [];
  private nextSlotIndex = 0;
  private aliveCount = 0;

  private readonly stores = new Map<string, UntypedComponentStore>();
  private readonly systemsByPhase: Record<SystemPhase, ISystem[]> = {
    preUpdate: [],
    fixedUpdate: [],
    postUpdate: [],
    render: [],
  };

  private readonly tickContext: SystemTickContext = {
    dtSec: 0,
    alpha: 0,
    fixedTick: 0,
  };

  private static readonly PAGE_SIZE = 1024;

  public get entityCount(): number {
    return this.aliveCount;
  }

  public createEntity(): EntityId {
    let index: number;
    if (this.freeIndices.length > 0) {
      index = this.freeIndices.pop()!;
    } else {
      if (this.nextSlotIndex > ENTITY_INDEX_MASK) {
        throw new Error('ECS maximum concurrent entity capacity exceeded (1,048,575).');
      }
      index = this.nextSlotIndex;
      this.nextSlotIndex += 1;
      this.ensureSlotPage(index);
    }

    const gen = this.getGeneration(index);
    this.setAlive(index, true);
    this.aliveCount += 1;
    return packEntityId(index, gen);
  }

  public isAlive(entity: EntityId): boolean {
    const index = unpackEntityIndex(entity);
    if (index >= this.nextSlotIndex) return false;
    if (!this.getAlive(index)) return false;
    return this.getGeneration(index) === unpackEntityGeneration(entity);
  }

  public destroyEntity(entity: EntityId): boolean {
    if (!this.isAlive(entity)) return false;

    for (const store of this.stores.values()) {
      store.remove(entity);
    }

    const index = unpackEntityIndex(entity);
    this.setAlive(index, false);
    const nextGen = (this.getGeneration(index) + 1) & ENTITY_GENERATION_MASK;
    this.setGeneration(index, nextGen);
    this.freeIndices.push(index);
    this.aliveCount -= 1;
    return true;
  }

  public addComponent<T>(entity: EntityId, token: ComponentToken<T>, data: T): T {
    if (!this.isAlive(entity)) {
      throw new Error(`Cannot attach component "${token.key}" to dead or invalid entity.`);
    }
    return this.getOrCreateStore(token).set(entity, data);
  }

  public getComponent<T>(entity: EntityId, token: ComponentToken<T>): T | undefined {
    const store = this.stores.get(token.key) as ComponentStore<T> | undefined;
    return store?.get(entity);
  }

  public hasComponent<T>(entity: EntityId, token: ComponentToken<T>): boolean {
    const store = this.stores.get(token.key);
    return store ? store.has(entity) : false;
  }

  public removeComponent<T>(entity: EntityId, token: ComponentToken<T>): boolean {
    const store = this.stores.get(token.key);
    return store ? store.remove(entity) : false;
  }

  /**
   * Zero-allocation single-component iteration.
   */
  public each<A>(
    tokenA: ComponentToken<A>,
    visitor: (entity: EntityId, a: A) => void,
  ): void {
    const storeA = this.stores.get(tokenA.key) as ComponentStore<A> | undefined;
    if (!storeA || storeA.size === 0) return;
    const entities = storeA.entities;
    const values = storeA.values;
    for (let i = 0; i < entities.length; i += 1) {
      visitor(entities[i]!, values[i]!);
    }
  }

  /**
   * Zero-allocation two-component join iterating the smaller dense store.
   */
  public each2<A, B>(
    tokenA: ComponentToken<A>,
    tokenB: ComponentToken<B>,
    visitor: (entity: EntityId, a: A, b: B) => void,
  ): void {
    const storeA = this.stores.get(tokenA.key) as ComponentStore<A> | undefined;
    const storeB = this.stores.get(tokenB.key) as ComponentStore<B> | undefined;
    if (!storeA || !storeB || storeA.size === 0 || storeB.size === 0) return;

    if (storeA.size <= storeB.size) {
      const entities = storeA.entities;
      const valuesA = storeA.values;
      for (let i = 0; i < entities.length; i += 1) {
        const entity = entities[i]!;
        const b = storeB.get(entity);
        if (b !== undefined) {
          visitor(entity, valuesA[i]!, b);
        }
      }
    } else {
      const entities = storeB.entities;
      const valuesB = storeB.values;
      for (let i = 0; i < entities.length; i += 1) {
        const entity = entities[i]!;
        const a = storeA.get(entity);
        if (a !== undefined) {
          visitor(entity, a, valuesB[i]!);
        }
      }
    }
  }

  public registerSystem(system: ISystem): void {
    const bucket = this.systemsByPhase[system.phase];
    if (bucket.some((existing) => existing.id === system.id)) {
      throw new Error(`Duplicate ECS system id "${system.id}" in phase "${system.phase}".`);
    }
    bucket.push(system);
    bucket.sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0));
    system.init?.(this);
  }

  public runPhase(
    phase: SystemPhase,
    dtSec: number,
    alpha: number,
    fixedTick: number,
  ): void {
    const bucket = this.systemsByPhase[phase];
    this.tickContext.dtSec = dtSec;
    this.tickContext.alpha = alpha;
    this.tickContext.fixedTick = fixedTick;

    for (let i = 0; i < bucket.length; i += 1) {
      bucket[i]!.execute(this, this.tickContext);
    }
  }

  public dispose(): void {
    for (const phase of PHASE_ORDER) {
      const bucket = this.systemsByPhase[phase];
      for (let i = bucket.length - 1; i >= 0; i -= 1) {
        bucket[i]!.dispose?.(this);
      }
      bucket.length = 0;
    }

    for (const store of this.stores.values()) {
      store.clear();
    }
    this.stores.clear();

    for (let p = 0; p < this.aliveFlags.length; p += 1) {
      this.aliveFlags[p]!.fill(0);
    }
    this.freeIndices.length = 0;
    this.nextSlotIndex = 0;
    this.aliveCount = 0;
  }

  private getOrCreateStore<T>(token: ComponentToken<T>): ComponentStore<T> {
    let store = this.stores.get(token.key) as ComponentStore<T> | undefined;
    if (!store) {
      store = new ComponentStore<T>(token.key);
      this.stores.set(token.key, store);
    }
    return store;
  }

  private ensureSlotPage(index: number): void {
    const page = Math.floor(index / World.PAGE_SIZE);
    while (this.generations.length <= page) {
      this.generations.push(new Uint16Array(World.PAGE_SIZE));
      this.aliveFlags.push(new Uint8Array(World.PAGE_SIZE));
    }
  }

  private getGeneration(index: number): number {
    const page = Math.floor(index / World.PAGE_SIZE);
    const offset = index % World.PAGE_SIZE;
    return this.generations[page]?.[offset] ?? 0;
  }

  private setGeneration(index: number, generation: number): void {
    const page = Math.floor(index / World.PAGE_SIZE);
    const offset = index % World.PAGE_SIZE;
    const arr = this.generations[page];
    if (arr) {
      arr[offset] = generation;
    }
  }

  private getAlive(index: number): boolean {
    const page = Math.floor(index / World.PAGE_SIZE);
    const offset = index % World.PAGE_SIZE;
    return (this.aliveFlags[page]?.[offset] ?? 0) === 1;
  }

  private setAlive(index: number, alive: boolean): void {
    const page = Math.floor(index / World.PAGE_SIZE);
    const offset = index % World.PAGE_SIZE;
    const arr = this.aliveFlags[page];
    if (arr) {
      arr[offset] = alive ? 1 : 0;
    }
  }
}
