// Storage adapters: where the SQLite bytes and local secrets are persisted.
import { isTauri, invoke } from '@/services/platform';

export interface StorageAdapter {
  kind: string;
  loadDb(): Promise<Uint8Array | null>;
  saveDb(bytes: Uint8Array): Promise<void>;
  /** Secrets (API keys, tokens) are stored apart from the database so backups never contain them. */
  getSecret(key: string): Promise<string | null>;
  setSecret(key: string, value: string | null): Promise<void>;
  describeLocation(): Promise<string>;
}

/** Desktop: the Rust side writes %APPDATA%/com.studyverse.app/studyverse.db atomically. */
export class TauriStorage implements StorageAdapter {
  kind = 'tauri';
  async loadDb() {
    const r = await invoke<ArrayBuffer | number[] | null>('load_db');
    if (!r) return null;
    const bytes = r instanceof ArrayBuffer ? new Uint8Array(r) : new Uint8Array(r);
    return bytes.length ? bytes : null;
  }
  async saveDb(bytes: Uint8Array) {
    await invoke('save_db', bytes);
  }
  async getSecret(key: string) {
    return invoke<string | null>('get_secret', { key });
  }
  async setSecret(key: string, value: string | null) {
    await invoke('set_secret', { key, value });
  }
  async describeLocation() {
    const dir = await invoke<string>('app_data_dir');
    return `${dir}\\studyverse.db`;
  }
}

/** Browser / Capacitor: IndexedDB. */
export class IndexedDbStorage implements StorageAdapter {
  kind = 'indexeddb';
  private idb = import('idb-keyval');
  async loadDb() {
    const { get } = await this.idb;
    const v = await get<Uint8Array>('studyverse-db');
    return v ?? null;
  }
  async saveDb(bytes: Uint8Array) {
    const { set } = await this.idb;
    await set('studyverse-db', bytes);
  }
  async getSecret(key: string) {
    try { return localStorage.getItem(`studyverse-secret:${key}`); } catch { return null; }
  }
  async setSecret(key: string, value: string | null) {
    try {
      if (value === null) localStorage.removeItem(`studyverse-secret:${key}`);
      else localStorage.setItem(`studyverse-secret:${key}`, value);
    } catch { /* storage disabled */ }
  }
  async describeLocation() {
    return 'Browser storage (IndexedDB "studyverse-db")';
  }
}

/** Tests / fallback. */
export class MemoryStorage implements StorageAdapter {
  kind = 'memory';
  bytes: Uint8Array | null = null;
  secrets = new Map<string, string>();
  async loadDb() { return this.bytes; }
  async saveDb(b: Uint8Array) { this.bytes = b; }
  async getSecret(k: string) { return this.secrets.get(k) ?? null; }
  async setSecret(k: string, v: string | null) { if (v === null) this.secrets.delete(k); else this.secrets.set(k, v); }
  async describeLocation() { return 'Memory (not persisted)'; }
}

export function defaultStorage(): StorageAdapter {
  if (isTauri()) return new TauriStorage();
  if (typeof indexedDB !== 'undefined') return new IndexedDbStorage();
  return new MemoryStorage();
}
