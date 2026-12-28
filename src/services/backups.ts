// Safety copies of the database, made by the app itself: before an update changes something and once a day.
// Desktop: files in <app data>\backups. Browser and phone: IndexedDB. Passwords and tokens are never part of them.
import { exportBytes, scalar } from '@/database/db';
import { desktop, isTauri } from './platform';
import { localDate } from '@/utils';

export interface Backup { id: string; at: string; size: number; reason: string }
export const REASONS: Record<string, string> = { daily: 'Daily copy', update: 'Before the update', cleanup: 'Before the old course was removed', restore: 'Before a restore', manual: 'Made by you' };
const KEEP = { tauri: 7, web: 3 };
const INDEX = 'studyverse-backups';
const NAME = /^(\d{4}-\d\d-\d\d) (\d\d)-(\d\d)-(\d\d) ([a-z]+)\.db$/;

const stamp = () => new Date().toTimeString().slice(0, 8).replace(/:/g, '-');
async function folder(): Promise<string> { return `${await desktop.appDataDir()}\\backups`; }

export async function listBackups(): Promise<Backup[]> {
  try {
    if (isTauri()) {
      return (await desktop.scanDir(await folder())).flatMap((f) => { const m = NAME.exec(f.name); return m ? [{ id: f.path, at: `${m[1]} ${m[2]}:${m[3]}`, size: f.size, reason: m[5] }] : []; }).sort((a, b) => b.id.localeCompare(a.id));
    }
    const { get } = await import('idb-keyval');
    return (await get<Backup[]>(INDEX)) ?? [];
  } catch { return []; }
}

/** Saves a copy now. Throws when it could not be written: the caller decides whether it may go on without one. */
export async function makeBackup(reason: keyof typeof REASONS, bytes: Uint8Array = exportBytes()): Promise<Backup> {
  const b: Backup = { id: '', at: `${localDate()} ${stamp().slice(0, 5).replace('-', ':')}`, size: bytes.length, reason };
  if (isTauri()) {
    b.id = `${await folder()}\\${localDate()} ${stamp()} ${reason}.db`;
    await desktop.writeFile(b.id, bytes);
    if (!(await desktop.pathExists(b.id))) throw new Error('The backup file could not be written.');
  } else {
    const { get, set } = await import('idb-keyval');
    b.id = `studyverse-backup:${localDate()} ${stamp()} ${reason}`;
    await set(b.id, bytes);
    await set(INDEX, [b, ...((await get<Backup[]>(INDEX)) ?? [])]);
  }
  await tidy();
  return b;
}

export async function readBackup(b: Backup): Promise<Uint8Array> {
  if (isTauri()) return desktop.readFile(b.id);
  const { get } = await import('idb-keyval');
  const bytes = await get<Uint8Array>(b.id);
  if (!bytes) throw new Error('This backup is no longer there.');
  return bytes;
}

export async function removeBackup(b: Backup) {
  if (isTauri()) { await desktop.removeOwnFile(b.id); return; }
  const { get, set, del } = await import('idb-keyval');
  await del(b.id);
  await set(INDEX, ((await get<Backup[]>(INDEX)) ?? []).filter((x) => x.id !== b.id));
}

/** keep the newest daily copies; the ones made before a change stay longer */
async function tidy() {
  const all = await listBackups();
  const most = isTauri() ? KEEP.tauri : KEEP.web;
  const daily = all.filter((b) => b.reason === 'daily'), other = all.filter((b) => b.reason !== 'daily');
  for (const b of [...daily.slice(most), ...other.slice(isTauri() ? 6 : 2)]) { try { await removeBackup(b); } catch { /* try again next time */ } }
}

/** One copy per day, when there is something worth keeping. Never gets in the way. */
export async function dailyBackup(): Promise<void> {
  try {
    const something = (scalar<number>('SELECT (SELECT COUNT(*) FROM attempts) + (SELECT COUNT(*) FROM documents) + (SELECT COUNT(*) FROM questions) + (SELECT COUNT(*) FROM notes)') ?? 0) > 0;
    if (!something || (await listBackups()).some((b) => b.at.startsWith(localDate()))) return;
    await makeBackup('daily');
  } catch (e) { console.warn('daily backup failed', e); }
}
