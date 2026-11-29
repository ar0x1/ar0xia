import type { EngineEventMap } from '../core/EngineEvents';
import type { EventBus } from '../core/EventBus';

export type AssetKind = 'geometry' | 'material' | 'texture' | 'gltf' | 'audio' | 'data';

export interface AssetDescriptor<T> {
  readonly id: string;
  readonly kind: AssetKind;
  readonly load: (signal: AbortSignal) => Promise<T> | T;
  readonly estimateBytes?: (asset: T) => number;
  readonly dispose?: (asset: T) => void;
}

export interface AssetHandle<T> {
  readonly id: string;
  readonly kind: AssetKind;
  readonly data: T;
  readonly isReleased: boolean;
  release(): void;
}

export interface AssetDiagnosticsSnapshot {
  readonly residentCount: number;
  readonly inFlightCount: number;
  readonly accountedBytes: number;
  readonly totalLoadedCount: number;
  readonly totalDisposedCount: number;
}

interface ResidentAssetEntry<T = unknown> {
  readonly id: string;
  readonly kind: AssetKind;
  readonly data: T;
  readonly bytes: number;
  readonly dispose?: (asset: T) => void;
  refCount: number;
}

interface InFlightEntry<T = unknown> {
  readonly promise: Promise<ResidentAssetEntry<T>>;
  readonly abortController: AbortController;
  pendingWaiters: number;
}

/**
 * Single authoritative gateway for loading, caching, reference-counting, and disposing
 * GPU/runtime assets (ADR-05 & Document 03 System #19).
 *
 * Guarantees:
 * 1. Concurrent acquire() calls for the same id share a single load execution.
 * 2. Every acquired AssetHandle is idempotent on release() (double-release cannot underflow).
 * 3. When refCount reaches 0, the asset's dispose hook executes immediately and deterministically.
 */
export class AssetManager {
  private readonly resident = new Map<string, ResidentAssetEntry>();
  private readonly inFlight = new Map<string, InFlightEntry>();

  private accountedBytes = 0;
  private totalLoadedCount = 0;
  private totalDisposedCount = 0;
  private disposed = false;

  public constructor(private readonly eventBus?: EventBus<EngineEventMap>) {}

  public async acquire<T>(descriptor: AssetDescriptor<T>): Promise<AssetHandle<T>> {
    this.assertNotDisposed();

    const existing = this.resident.get(descriptor.id) as ResidentAssetEntry<T> | undefined;
    if (existing) {
      existing.refCount += 1;
      return this.createHandle(existing);
    }

    let pending = this.inFlight.get(descriptor.id) as InFlightEntry<T> | undefined;
    if (pending) {
      pending.pendingWaiters += 1;
    } else {
      const abortController = new AbortController();
      const loadPromise = Promise.resolve()
        .then(() => descriptor.load(abortController.signal))
        .then((data) => {
          this.inFlight.delete(descriptor.id);
          if (this.disposed) {
            descriptor.dispose?.(data);
            throw new Error(`AssetManager disposed while loading "${descriptor.id}".`);
          }

          const bytes = Math.max(0, Math.floor(descriptor.estimateBytes?.(data) ?? 0));
          const entry: ResidentAssetEntry<T> = {
            id: descriptor.id,
            kind: descriptor.kind,
            data,
            bytes,
            dispose: descriptor.dispose,
            refCount: 0,
          };
          this.resident.set(descriptor.id, entry as ResidentAssetEntry);
          this.accountedBytes += bytes;
          this.totalLoadedCount += 1;
          this.emitChanged();
          return entry;
        })
        .catch((err) => {
          this.inFlight.delete(descriptor.id);
          this.emitChanged();
          throw err;
        });

      pending = {
        promise: loadPromise,
        abortController,
        pendingWaiters: 1,
      };
      this.inFlight.set(descriptor.id, pending as InFlightEntry);
      this.emitChanged();
    }

    const resolvedEntry = await pending.promise;
    resolvedEntry.refCount += 1;
    return this.createHandle(resolvedEntry);
  }

  /**
   * Synchronous registration helper for runtime-constructed GPU resources
   * (e.g., procedural textures, calibration geometries, shader materials)
   * so they participate in identical ref-count and disposal tracking.
   */
  public registerImmediate<T>(
    id: string,
    kind: AssetKind,
    data: T,
    options?: {
      bytes?: number;
      dispose?: (asset: T) => void;
    },
  ): AssetHandle<T> {
    this.assertNotDisposed();

    const existing = this.resident.get(id) as ResidentAssetEntry<T> | undefined;
    if (existing) {
      existing.refCount += 1;
      return this.createHandle(existing);
    }

    const bytes = Math.max(0, Math.floor(options?.bytes ?? 0));
    const entry: ResidentAssetEntry<T> = {
      id,
      kind,
      data,
      bytes,
      dispose: options?.dispose,
      refCount: 1,
    };
    this.resident.set(id, entry as ResidentAssetEntry);
    this.accountedBytes += bytes;
    this.totalLoadedCount += 1;
    this.emitChanged();
    return this.createHandle(entry);
  }

  public getRefCount(id: string): number {
    return this.resident.get(id)?.refCount ?? 0;
  }

  public hasResident(id: string): boolean {
    return this.resident.has(id);
  }

  public getDiagnostics(): AssetDiagnosticsSnapshot {
    return {
      residentCount: this.resident.size,
      inFlightCount: this.inFlight.size,
      accountedBytes: this.accountedBytes,
      totalLoadedCount: this.totalLoadedCount,
      totalDisposedCount: this.totalDisposedCount,
    };
  }

  public disposeAll(): void {
    for (const pending of this.inFlight.values()) {
      pending.abortController.abort();
    }
    this.inFlight.clear();

    const entries = Array.from(this.resident.values());
    this.resident.clear();
    this.accountedBytes = 0;

    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i]!;
      entry.refCount = 0;
      entry.dispose?.(entry.data);
      this.totalDisposedCount += 1;
    }

    this.disposed = true;
    this.emitChanged();
  }

  private createHandle<T>(entry: ResidentAssetEntry<T>): AssetHandle<T> {
    let released = false;
    return {
      id: entry.id,
      kind: entry.kind,
      data: entry.data,
      get isReleased(): boolean {
        return released;
      },
      release: (): void => {
        if (released) return;
        released = true;
        this.decrementEntry(entry.id);
      },
    };
  }

  private decrementEntry(id: string): void {
    const entry = this.resident.get(id);
    if (!entry) return;

    entry.refCount = Math.max(0, entry.refCount - 1);
    if (entry.refCount === 0) {
      this.resident.delete(id);
      this.accountedBytes = Math.max(0, this.accountedBytes - entry.bytes);
      entry.dispose?.(entry.data);
      this.totalDisposedCount += 1;
      this.emitChanged();
    }
  }

  private emitChanged(): void {
    this.eventBus?.emit('assets:changed', {
      residentCount: this.resident.size,
      inFlightCount: this.inFlight.size,
      accountedBytes: this.accountedBytes,
    });
  }

  private assertNotDisposed(): void {
    if (this.disposed) {
      throw new Error('AssetManager has already been disposed.');
    }
  }
}
