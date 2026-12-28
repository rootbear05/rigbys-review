// Safety copies of the database (the way the browser and the phone keep them).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const box = new Map<string, unknown>();
vi.mock('idb-keyval', () => ({
  get: async (k: string) => box.get(k), set: async (k: string, v: unknown) => { box.set(k, v); }, del: async (k: string) => { box.delete(k); },
}));

import { exportBytes, initDatabase, replaceDatabase, scalar, validateBackup } from '@/database/db';
import { MemoryStorage } from '@/database/storage';
import { createSubject, listSubjects } from '@/database/repos/subjects';
import { saveNote } from '@/database/repos/misc';
import { dailyBackup, listBackups, makeBackup, readBackup, removeBackup } from '@/services/backups';

const day = (n: number, h = 9, m = 0) => vi.setSystemTime(new Date(2026, 11, n, h, m));
beforeEach(async () => { box.clear(); vi.useFakeTimers({ toFake: ['Date'] }); day(1); await initDatabase({ storage: new MemoryStorage(), bytes: null }); });
afterEach(() => vi.useRealTimers());

describe('safety copies', () => {
  it('one a day, only when there is something to keep', async () => {
    await dailyBackup();
    expect(await listBackups()).toEqual([]);
    saveNote({ title: 'a', body: 'b' });
    await dailyBackup(); day(1, 20); await dailyBackup();
    expect(await listBackups()).toHaveLength(1);
    day(2); await dailyBackup();
    expect((await listBackups()).map((b) => b.at)).toEqual(['2026-12-02 09:00', '2026-12-01 09:00']);
  });

  it('keeps the newest ones, and the ones made before a change longer', async () => {
    saveNote({ title: 'a', body: 'b' });
    await makeBackup('update');
    for (let i = 2; i < 9; i++) { day(i); await dailyBackup(); }
    const all = await listBackups();
    expect(all.filter((b) => b.reason === 'daily').map((b) => b.at.slice(0, 10))).toEqual(['2026-12-08', '2026-12-07', '2026-12-06']);
    expect(all.filter((b) => b.reason === 'update')).toHaveLength(1);
    // nothing is left behind of the ones that went
    expect([...box.keys()].filter((k) => k.startsWith('studyverse-backup:'))).toHaveLength(4);
  });

  it('brings everything back the way it was', async () => {
    createSubject({ name: 'Before' });
    const b = await makeBackup('manual');
    createSubject({ name: 'After' });
    const bytes = await readBackup(b);
    expect(validateBackup(bytes)).toMatchObject({ ok: true });
    await replaceDatabase(bytes);
    expect(listSubjects().map((s) => s.name)).toEqual(['Before']);
    expect(scalar('PRAGMA foreign_keys')).toBe(1);
  });

  it('refuses a file that is no backup, and says when one is gone', async () => {
    expect(validateBackup(new Uint8Array([1, 2, 3])).ok).toBe(false);
    expect(validateBackup(new TextEncoder().encode('SQLite format 3\0 but not really')).ok).toBe(false);
    const cut = exportBytes().slice(0, 5000);
    expect(validateBackup(cut).ok).toBe(false);
    const b = await makeBackup('manual');
    await removeBackup(b);
    expect(await listBackups()).toEqual([]);
    await expect(readBackup(b)).rejects.toThrow(/no longer there/);
  });
});
