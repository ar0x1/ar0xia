import { describe, expect, it } from 'vitest';
import { EventBus } from '../../src/core/EventBus';

interface TestEvents {
  ping: { count: number };
  notice: string;
}

describe('EventBus', () => {
  it('dispatches typed synchronous events and supports unsubscribe', () => {
    const bus = new EventBus<TestEvents>();
    const received: number[] = [];

    const off = bus.on('ping', ({ count }) => {
      received.push(count);
    });

    bus.emit('ping', { count: 1 });
    bus.emit('ping', { count: 2 });
    off();
    bus.emit('ping', { count: 3 });

    expect(received).toEqual([1, 2]);
    expect(bus.listenerCount('ping')).toBe(0);
  });

  it('handles once() and mid-dispatch unsubscription without skipping sibling listeners', () => {
    const bus = new EventBus<TestEvents>();
    const log: string[] = [];

    bus.once('notice', (msg) => log.push(`once:${msg}`));
    bus.on('notice', (msg) => log.push(`always:${msg}`));

    bus.emit('notice', 'first');
    bus.emit('notice', 'second');

    expect(log).toEqual(['once:first', 'always:first', 'always:second']);
  });

  it('queues deferred events and flushes them deterministically', () => {
    const bus = new EventBus<TestEvents>();
    const values: number[] = [];
    bus.on('ping', ({ count }) => values.push(count));

    bus.enqueue('ping', { count: 10 });
    bus.enqueue('ping', { count: 20 });
    expect(values).toEqual([]);

    const flushed = bus.flush();
    expect(flushed).toBe(2);
    expect(values).toEqual([10, 20]);
  });
});
