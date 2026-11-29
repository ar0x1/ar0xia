import { describe, expect, it } from 'vitest';
import { defineComponent } from '../../src/core/ecs/ComponentStore';
import { unpackEntityGeneration, unpackEntityIndex } from '../../src/core/ecs/Entity';
import { World } from '../../src/core/ecs/World';

const Position = defineComponent<{ x: number; y: number }>('test:position');
const Velocity = defineComponent<{ vx: number; vy: number }>('test:velocity');

describe('ECS World & Generational Entities', () => {
  it('recycles entity slots with incremented generation and rejects stale handles', () => {
    const world = new World();
    const e1 = world.createEntity();
    world.addComponent(e1, Position, { x: 4, y: 8 });

    expect(world.isAlive(e1)).toBe(true);
    expect(world.entityCount).toBe(1);

    expect(world.destroyEntity(e1)).toBe(true);
    expect(world.isAlive(e1)).toBe(false);
    expect(world.getComponent(e1, Position)).toBeUndefined();

    const e2 = world.createEntity();
    expect(unpackEntityIndex(e2)).toBe(unpackEntityIndex(e1));
    expect(unpackEntityGeneration(e2)).toBe(unpackEntityGeneration(e1) + 1);
    expect(world.isAlive(e1)).toBe(false);
    expect(world.isAlive(e2)).toBe(true);

    expect(() => world.addComponent(e1, Position, { x: 0, y: 0 })).toThrow();
  });

  it('maintains dense component integrity across middle-element swap-and-pop removals', () => {
    const world = new World();
    const a = world.createEntity();
    const b = world.createEntity();
    const c = world.createEntity();

    world.addComponent(a, Position, { x: 1, y: 0 });
    world.addComponent(b, Position, { x: 2, y: 0 });
    world.addComponent(c, Position, { x: 3, y: 0 });
    world.addComponent(a, Velocity, { vx: 10, vy: 0 });
    world.addComponent(c, Velocity, { vx: 30, vy: 0 });

    // Remove middle entity from Position store
    expect(world.removeComponent(b, Position)).toBe(true);
    expect(world.getComponent(b, Position)).toBeUndefined();
    expect(world.getComponent(a, Position)?.x).toBe(1);
    expect(world.getComponent(c, Position)?.x).toBe(3);

    // Execute priority-ordered system joining Position + Velocity
    const order: string[] = [];
    world.registerSystem({
      id: 'late-sys',
      phase: 'fixedUpdate',
      priority: 10,
      execute: () => order.push('late'),
    });
    world.registerSystem({
      id: 'integrate-sys',
      phase: 'fixedUpdate',
      priority: -5,
      execute: (w, ctx) => {
        order.push('integrate');
        w.each2(Position, Velocity, (_ent, pos, vel) => {
          pos.x += vel.vx * ctx.dtSec;
        });
      },
    });

    world.runPhase('fixedUpdate', 0.5, 0, 1);

    expect(order).toEqual(['integrate', 'late']);
    expect(world.getComponent(a, Position)?.x).toBeCloseTo(6);
    expect(world.getComponent(c, Position)?.x).toBeCloseTo(18);

    world.dispose();
    expect(world.entityCount).toBe(0);
  });
});
