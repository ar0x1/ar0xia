/** Atomic IndexedDB current+backup saves. Pure snapshot validation stays outside storage. */
export interface SaveBackend {
  read(): Promise<unknown>;
  write(value: unknown): Promise<void>;
  close(): void;
}
export class IndexedWorldSave implements SaveBackend {
  private db: IDBDatabase | null = null;
  public constructor(private readonly databaseName = "ar0xia-world") {}
  private async open(): Promise<IDBDatabase> {
    if (this.db) return this.db;
    return new Promise((resolve, reject) => {
      const r = indexedDB.open(this.databaseName, 1);
      r.onupgradeneeded = () => {
        r.result.createObjectStore("checkpoints");
      };
      r.onsuccess = () => {
        this.db = r.result;
        resolve(r.result);
      };
      r.onerror = () => reject(r.error);
    });
  }
  public async read(): Promise<unknown> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("checkpoints", "readonly");
      const store = tx.objectStore("checkpoints");
      const current = store.get("current");
      const backup = store.get("backup");
      tx.oncomplete = () =>
        resolve({ current: current.result, backup: backup.result });
      tx.onerror = () => reject(tx.error);
    });
  }
  public async write(value: unknown): Promise<void> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("checkpoints", "readwrite");
      const store = tx.objectStore("checkpoints");
      const r = store.get("current");
      r.onsuccess = () => {
        if (r.result !== undefined) store.put(r.result, "backup");
        store.put(value, "current");
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }
  public close(): void {
    this.db?.close();
    this.db = null;
  }
}
export class MemoryWorldSave implements SaveBackend {
  public data: unknown;
  public async read(): Promise<unknown> {
    return { current: this.data };
  }
  public async write(value: unknown): Promise<void> {
    this.data = structuredClone(value);
  }
  public close(): void {}
}
export function checksum(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++)
    h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0).toString(16);
}
export function packSave(value: unknown): { json: string; checksum: string } {
  const json = JSON.stringify(value);
  return { json, checksum: checksum(json) };
}
export function unpackSave(value: unknown): unknown {
  if (!value || typeof value !== "object") return null;
  const v = value as { json?: unknown; checksum?: unknown };
  if (
    typeof v.json !== "string" ||
    v.json.length > 2_000_000 ||
    v.checksum !== checksum(v.json)
  )
    return null;
  try {
    return JSON.parse(v.json);
  } catch {
    return null;
  }
}
