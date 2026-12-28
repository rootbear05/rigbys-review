// A folder the app keeps an eye on: every new or changed file in it becomes a reviewer. The files stay where they are;
// nothing is ever written, moved or deleted there.
//   desktop: any folder (default <app data>\materials\references) · browser: a folder picked with the folder dialog
import { create } from 'zustand';
import { desktop, isTauri } from '@/services/platform';
import { getDocumentByPath, listDocuments } from '@/database/repos/documents';
import { listSubjects } from '@/database/repos/subjects';
import { getSetting, setSetting } from '@/database/repos/settings';
import { run, tx } from '@/database/db';
import { getSettings, useSettings } from '@/stores/settingsStore';
import { addQuiet, isMade, type Target } from './importStore';
import { cleanSubject, IGNORED, PART, type Incoming } from './gather';

export interface FolderReport { files: number; fresh: number; missing: number; /** files the student took out of the app */ skipped: number; error?: string }
export const useFolder = create<{ busy: boolean; last: FolderReport | null; name: string | null }>(() => ({ busy: false, last: null, name: null }));

const HANDLE = 'studyverse-ref-dir';
const GONE = 'This file is no longer in its folder. Its lessons and questions still work.';

// A file the student removed from the app is still in the folder: it is left alone until it changes.
const SKIP = 'folder.skip';
type Skipped = Record<string, string>;
export const skipFile = (d: { path: string; size: number; mtime: number }) => setSetting(SKIP, { ...getSetting<Skipped>(SKIP, {}), [d.path]: `${d.size}:${d.mtime}` });
export const bringBack = () => setSetting(SKIP, {});

export const canPickFolder = () => isTauri() || (typeof window !== 'undefined' && 'showDirectoryPicker' in window);

export async function folderPath(): Promise<string | null> {
  if (!isTauri()) return null;
  return getSettings().references.folder ?? `${await desktop.appDataDir()}\\materials\\references`;
}

/** The first folder is the subject; "Week 3" and the like, or no folder at all, means the watched folder itself. */
export function subjectInFolder(rel: string, root: string): Target {
  const first = rel.split('/').slice(0, -1)[0];
  const own = root.split(/[\\/]/).filter(Boolean).pop() ?? '';
  const name = cleanSubject(first && !PART.test(first) ? first : !PART.test(own) ? own : first ?? 'My files');
  const there = listSubjects().find((s) => s.folder_name.toLowerCase() === name.toLowerCase() || s.name.toLowerCase() === name.toLowerCase());
  return there ? { id: there.id } : { name };
}

type Found = Incoming & { path: string };

async function browserFiles(ask: boolean): Promise<{ root: string; files: Found[] } | null> {
  const { get } = await import('idb-keyval');
  const handle = await get<any>(HANDLE);
  if (!handle) return null;
  const mode = { mode: 'read' };
  if ((await handle.queryPermission?.(mode)) !== 'granted' && (!ask || (await handle.requestPermission?.(mode)) !== 'granted')) return null;
  const files: Found[] = [];
  const walk = async (dir: any, at: string, depth: number) => {
    for await (const [name, h] of dir.entries()) {
      if (IGNORED.test(name) || files.length > 5000) continue;
      if (h.kind === 'directory') { if (depth < 12) await walk(h, `${at}${name}/`, depth + 1); continue; }
      const f: File = await h.getFile();
      files.push({ name, rel: `${at}${name}`, path: `web:${handle.name}/${at}${name}`, size: f.size, mtime: f.lastModified, load: async () => new Uint8Array(await (await h.getFile()).arrayBuffer()) });
    }
  };
  await walk(handle, '', 0);
  return { root: `web:${handle.name}/`, files };
}

/** Looks for new, changed and vanished files. `all`: read everything again. */
export async function checkFolder(opts: { all?: boolean; ask?: boolean } = {}): Promise<FolderReport> {
  const report: FolderReport = { files: 0, fresh: 0, missing: 0, skipped: 0 };
  if (useFolder.getState().busy) return useFolder.getState().last ?? report;
  useFolder.setState({ busy: true });
  try {
    let root: string, files: Found[];
    if (isTauri()) {
      root = (await folderPath())!;
      files = (await desktop.scanDir(root)).filter((f) => !IGNORED.test(f.name)).map((f) => ({ name: f.name, rel: f.rel, path: f.path, size: f.size, mtime: f.mtime, load: () => desktop.readFile(f.path) }));
    } else {
      const b = await browserFiles(!!opts.ask);
      if (!b) return report;
      ({ root, files } = b);
    }
    useFolder.setState({ name: root.replace(/^web:|\/$/g, '') });
    report.files = files.length;
    const skip = getSetting<Skipped>(SKIP, {});
    const fresh = files.flatMap((f) => {
      const d = getDocumentByPath(f.path);
      if (!d && skip[f.path] === `${f.size}:${f.mtime}`) { report.skipped++; return []; }
      const same = d && d.size === f.size && d.mtime === f.mtime;
      if (same && !opts.all && (d.status === 'indexed' ? isMade(d) : d.status !== 'pending')) return [];
      const home = d?.subject_id ? { id: d.subject_id } : subjectInFolder(f.rel, root.replace(/^web:/, ''));
      return [{ ...f, documentId: d?.id, keep: !isTauri(), subject: home }];
    });
    report.fresh = fresh.length;
    const here = new Set(files.map((f) => f.path));
    const base = root.replace(/[\\/]+$/, '').toLowerCase();
    tx(() => {
      for (const d of listDocuments()) {
        if (!d.path.toLowerCase().startsWith(base) || !/^[\\/]/.test(d.path.slice(base.length))) continue;
        if (here.has(d.path)) { if (d.status === 'indexed' && d.error === GONE) run('UPDATE documents SET error = NULL WHERE id = ?', [d.id]); continue; }
        if (d.status !== 'indexed') { run('DELETE FROM documents WHERE id = ?', [d.id]); continue; }
        // the reviewer keeps working without its file
        if (d.error !== GONE) run('UPDATE documents SET error = ? WHERE id = ?', [GONE, d.id]);
        report.missing++;
      }
    });
    addQuiet(fresh);
    return report;
  } catch (e) {
    report.error = (e as Error).message ?? String(e);
    return report;
  } finally { useFolder.setState({ busy: false, last: report }); }
}

export async function checkFolderAtStart() {
  if (!getSettings().references.autoScan) return;
  const r = await checkFolder();
  if (r.error) console.warn('the folder could not be checked', r.error);
}

/** Lets the student pick another folder; nothing is changed when they cancel. */
export async function pickFolder(): Promise<boolean> {
  if (isTauri()) {
    const folder = await desktop.pickFolder('Choose a folder to keep an eye on');
    if (!folder) return false;
    useSettings.getState().update({ references: { folder } });
    return true;
  }
  try {
    const handle = await (window as any).showDirectoryPicker({ id: 'studyverse-references', mode: 'read' });
    const { set } = await import('idb-keyval');
    await set(HANDLE, handle);
    useFolder.setState({ name: handle.name });
    return true;
  } catch (e) { if ((e as Error).name === 'AbortError') return false; throw e; }
}
export async function forgetFolder() {
  if (isTauri()) { useSettings.getState().update({ references: { folder: null } }); return; }
  const { del } = await import('idb-keyval');
  await del(HANDLE);
  useFolder.setState({ name: null, last: null });
}
/** the name of the folder picked in this browser earlier */
export async function rememberFolder() {
  if (isTauri()) return;
  try { const { get } = await import('idb-keyval'); const h = await get<any>(HANDLE); if (h?.name) useFolder.setState({ name: h.name }); } catch { /* none */ }
}
