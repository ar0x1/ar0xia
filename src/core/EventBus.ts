export type EventHandler<TPayload> = (payload: TPayload) => void;

interface QueuedEvent<TEventMap extends object, K extends keyof TEventMap = keyof TEventMap> {
  type: K;
  payload: TEventMap[K];
}

/**
 * Strongly typed synchronous & deferred pub/sub event bus.
 * Enables cross-system notifications without direct upward or circular imports.
 */
export class EventBus<TEventMap extends object> {
  private readonly listeners = new Map<keyof TEventMap, Set<EventHandler<never>>>();
  private readonly queue: QueuedEvent<TEventMap>[] = [];

  public on<K extends keyof TEventMap>(
    type: K,
    handler: EventHandler<TEventMap[K]>,
  ): () => void {
    let bucket = this.listeners.get(type);
    if (!bucket) {
      bucket = new Set();
      this.listeners.set(type, bucket);
    }
    bucket.add(handler as EventHandler<never>);
    return () => {
      this.off(type, handler);
    };
  }

  public once<K extends keyof TEventMap>(
    type: K,
    handler: EventHandler<TEventMap[K]>,
  ): () => void {
    const wrapper: EventHandler<TEventMap[K]> = (payload) => {
      this.off(type, wrapper);
      handler(payload);
    };
    return this.on(type, wrapper);
  }

  public off<K extends keyof TEventMap>(type: K, handler: EventHandler<TEventMap[K]>): void {
    const bucket = this.listeners.get(type);
    if (!bucket) return;
    bucket.delete(handler as EventHandler<never>);
    if (bucket.size === 0) {
      this.listeners.delete(type);
    }
  }

  public emit<K extends keyof TEventMap>(type: K, payload: TEventMap[K]): void {
    const bucket = this.listeners.get(type);
    if (!bucket || bucket.size === 0) return;

    // Snapshot iteration handles listener removal/addition safely during dispatch.
    const snapshot = Array.from(bucket);
    for (let i = 0; i < snapshot.length; i += 1) {
      const fn = snapshot[i] as EventHandler<TEventMap[K]> | undefined;
      if (fn && bucket.has(fn as EventHandler<never>)) {
        fn(payload);
      }
    }
  }

  public enqueue<K extends keyof TEventMap>(type: K, payload: TEventMap[K]): void {
    this.queue.push({ type, payload });
  }

  public flush(maxEvents: number = 1024): number {
    let processed = 0;
    while (this.queue.length > 0 && processed < maxEvents) {
      const item = this.queue.shift();
      if (!item) break;
      this.emit(item.type, item.payload);
      processed += 1;
    }
    return processed;
  }

  public listenerCount<K extends keyof TEventMap>(type?: K): number {
    if (type !== undefined) {
      return this.listeners.get(type)?.size ?? 0;
    }
    let total = 0;
    for (const bucket of this.listeners.values()) {
      total += bucket.size;
    }
    return total;
  }

  public clear(): void {
    this.listeners.clear();
    this.queue.length = 0;
  }
}
