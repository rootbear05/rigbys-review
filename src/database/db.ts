// SQLite engine (sql.js / WASM) shared by desktop, web and mobile builds.
// Queries are synchronous; persistence is asynchronous and debounced.
import initSqlJs, { type Database, type SqlJsStatic, type SqlValue } from 'sql.js';
import { MIGRATIONS, LATEST_VERSION } from './migrations';
import type { StorageAdapter } from './storage';

let SQL: SqlJsStatic | null = null;
let db: Database | null = null;
let storage: StorageAdapter | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let dirty = false;
let saving: Promise<void> | null = null;
let version = 0;
let lastSaveError: string | null = null;
const listeners = new Set<() => void>();

export type Params = SqlValue[] | Record<string, SqlValue>;

export interface InitOptions {
  storage: StorageAdapter;
  wasmUrl?: string;
  /** Bytes to start from instead of loading from storage (used for restore/tests). */
  bytes?: Uint8Array | null;
  /** gets the file as it is, before an older version is brought up to date */
  beforeUpgrade?: (bytes: Uint8Array, from: number) => Promise<void>;
}

export async function initDatabase(opts: InitOptions): Promise<{ created: boolean; migratedFrom: number }> {
  storage = opts.storage;
  if (!SQL) {
    SQL = await initSqlJs(opts.wasmUrl ? { locateFile: () => opts.wasmUrl! } : undefined);
  }
  const bytes = opts.bytes !== undefined ? opts.bytes : await storage.loadDb();
  db?.close();
  db = bytes ? new SQL.Database(bytes) : new SQL.Database();
  db.exec('PRAGMA foreign_keys = ON;');
  if (bytes && opts.beforeUpgrade) {
    const v = Number(db.exec('PRAGMA user_version')[0]?.values[0][0] ?? 0);
    if (v > 0 && v < LATEST_VERSION) await opts.beforeUpgrade(bytes, v);
  }
  const from = migrate();
  if (!bytes || from !== LATEST_VERSION) {
    dirty = true;
    await flush();
  }
  bump();
  return { created: !bytes, migratedFrom: from };
}

function migrate(): number {
  const d = requireDb();
  const current = Number(d.exec('PRAGMA user_version')[0]?.values[0][0] ?? 0);
  if (current > LATEST_VERSION) {
    throw new Error(`This database was created by a newer Rigby’s Review (schema v${current}). Please update the app.`);
  }
  for (const m of MIGRATIONS) {
    if (m.version > current) {
      d.exec('BEGIN');
      try {
        d.exec(m.sql);
        d.exec(`PRAGMA user_version = ${m.version}`);
        d.exec('COMMIT');
      } catch (e) {
        d.exec('ROLLBACK');
        throw new Error(`Migration ${m.name} failed: ${(e as Error).message}`);
      }
    }
  }
  return current;
}

function requireDb(): Database {
  if (!db) throw new Error('Database not initialised');
  return db;
}

export function isReady() { return !!db; }

export function all<T = any>(sql: string, params: Params = []): T[] {
  const stmt = requireDb().prepare(sql);
  try {
    stmt.bind(params as any);
    const out: T[] = [];
    while (stmt.step()) out.push(stmt.getAsObject() as T);
    return out;
  } finally {
    stmt.free();
  }
}

export function get<T = any>(sql: string, params: Params = []): T | undefined {
  return all<T>(sql, params)[0];
}

export function scalar<T = number>(sql: string, params: Params = []): T | undefined {
  const row = get<Record<string, unknown>>(sql, params);
  if (!row) return undefined;
  return Object.values(row)[0] as T;
}

/** For notes nobody is waiting for (what the companion said): saved like everything else, but screens do not ask
 *  the database again because of it. */
export function runQuiet(sql: string, params: Params = []) {
  requireDb().run(sql, params as any);
  if (!inTx) saveSoon();
}

let inTx = 0;
export function run(sql: string, params: Params = []): { lastId: number; changes: number } {
  const d = requireDb();
  d.run(sql, params as any);
  const lastId = Number(d.exec('SELECT last_insert_rowid()')[0]?.values[0][0] ?? 0);
  const changes = d.getRowsModified();
  if (!inTx) markDirty();
  return { lastId, changes };
}

/** Run several statements atomically. */
export function tx<T>(fn: () => T): T {
  const d = requireDb();
  if (inTx) return fn();
  inTx++;
  d.exec('BEGIN');
  try {
    const r = fn();
    d.exec('COMMIT');
    return r;
  } catch (e) {
    d.exec('ROLLBACK');
    throw e;
  } finally {
    inTx--;
    markDirty();
  }
}

export function exec(sql: string) {
  requireDb().exec(sql);
  markDirty();
}

// ---------- change notification ----------
function bump() {
  version++;
  listeners.forEach((l) => l());
}
export function subscribe(l: () => void) {
  listeners.add(l);
  return () => { listeners.delete(l); };
}
export function getVersion() { return version; }

// ---------- persistence ----------
export function markDirty() {
  bump();
  saveSoon();
}
function saveSoon() {
  dirty = true;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { void flush(); }, 700);
}

export async function flush(): Promise<void> {
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
  // someone who waits for this must really have everything written, so wait for a save that is under way first
  while (saving) await saving;
  if (!dirty || !db || !storage) return;
  dirty = false;
  const bytes = exportBytes();
  saving = storage.saveDb(bytes).then(
    () => { setSaveError(null); },
    (e) => {
      dirty = true;
      setSaveError(String(e?.message ?? e));
      console.error('Save failed', e);
      saveTimer ??= setTimeout(() => { void flush(); }, 15_000);
    },
  ).finally(() => { saving = null; });
  await saving;
}

const saveListeners = new Set<(error: string | null) => void>();
function setSaveError(e: string | null) {
  if (e === lastSaveError) return;
  lastSaveError = e;
  saveListeners.forEach((l) => l(e));
}
/** told when saving starts to fail, and when it works again */
export function onSaveProblem(l: (error: string | null) => void) {
  saveListeners.add(l);
  return () => { saveListeners.delete(l); };
}

export function getLastSaveError() { return lastSaveError; }

export function exportBytes(): Uint8Array {
  const bytes = requireDb().export();
  // sql.js export() resets PRAGMAs on the connection; restore FK enforcement.
  requireDb().exec('PRAGMA foreign_keys = ON;');
  return bytes;
}

/** Validate that bytes are a Rigby’s Review database before restoring. */
export function validateBackup(bytes: Uint8Array): { ok: boolean; error?: string; version?: number } {
  if (!SQL) return { ok: false, error: 'Database engine not loaded' };
  const header = new TextDecoder().decode(bytes.slice(0, 15));
  if (header !== 'SQLite format 3') return { ok: false, error: 'Not a SQLite database file.' };
  let test: Database | null = null;
  try {
    test = new SQL.Database(bytes);
    const v = Number(test.exec('PRAGMA user_version')[0]?.values[0][0] ?? 0);
    const tables = test.exec("SELECT name FROM sqlite_master WHERE type='table'")[0]?.values.flat() ?? [];
    for (const t of ['subjects', 'topics', 'settings', 'profile']) {
      if (!tables.includes(t)) return { ok: false, error: `Missing table "${t}": not a Rigby’s Review backup.` };
    }
    if (v > LATEST_VERSION) return { ok: false, error: `Backup is from a newer version (schema v${v}).` };
    return { ok: true, version: v };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  } finally {
    test?.close();
  }
}

export async function replaceDatabase(bytes: Uint8Array) {
  if (!storage) throw new Error('Storage not initialised');
  const check = validateBackup(bytes);
  if (!check.ok) throw new Error(check.error);
  await initDatabase({ storage, bytes });
  dirty = true;
  await flush();
}

/** Gives the space of removed things back to the disk. */
export function compact() {
  if (inTx) return;
  requireDb().exec('VACUUM');
  markDirty();
}

/** Opens another SQLite file (an Anki deck) by itself; the app's own database is not touched. */
export async function openSqlite(bytes: Uint8Array): Promise<Database> {
  SQL ??= await initSqlJs();
  return new SQL.Database(bytes);
}

export function getStorage() { return storage; }

/** For tests: close and forget the current connection. */
export function closeDatabase() {
  db?.close();
  db = null;
}
