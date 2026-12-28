// The import queue. Every file the student adds, and every new file in the watched folder, goes through here one by one:
// open → read → make the reviewer → save. A file that needs an answer (password, "replace?") steps aside for the others.
// A long scan steps aside too: it is read page by page in the background while other files go first. Its first chapters
// can be studied after a minute, and when the app is closed in the middle it goes on at the next start.
import { create } from 'zustand';
import { getDocument, findByHash, listDocuments, upsertDocument, setDocumentStatus } from '@/database/repos/documents';
import { createSubject, findSubject, getSubject, listSubjects } from '@/database/repos/subjects';
import { getSetting, setSetting } from '@/database/repos/settings';
import { addNotification } from '@/database/repos/misc';
import { get, run } from '@/database/db';
import type { Answered, Saved } from '@/features/reviewer/save';
import { dropOriginal, keepOriginal, loadOriginal } from '@/services/originals';
import { desktop, isTauri } from '@/services/platform';
import { checkAchievements } from '@/services/rewards';
import { emit } from '@/services/events';
import { getSettings } from '@/stores/settingsStore';
import type { DocMeta, DocumentRow } from '@/types';
import { breath, localDate, sha256Hex } from '@/utils';
import { metaOf } from '@/utils/cite';
import { buildAway } from './buildAway';
import { extOf } from './detect';
import { fromBytes, IGNORED, subjectFromName, subjectsOf, type Incoming } from './gather';
import { lettersIn, readFile, readPictures, textOfBlock } from './read';
import { CannotRead, READER, throwIfAborted, type Detected, type InnerFile, type ParsedDoc } from './types';
import { DAMAGED } from './zip';

/** loaded with the first file: it brings the whole question writer along */
const saving = () => import('@/features/reviewer/save');

/** ready: waits for the start button · opened: a folder or email whose files are now in the list themselves */
export type Stage = 'ready' | 'waiting' | 'reading' | 'password' | 'building' | 'saving' | 'done' | 'same' | 'choice' | 'failed' | 'cancelled' | 'opened';
export type Target = { id: number } | { name: string };

export interface Job {
  id: number;
  name: string;
  size: number;
  mtime: number;
  /** the archive or email it came in */
  from?: string;
  depth: number;
  /** a file of the watched folder: its real place, which is where it stays */
  path?: string;
  /** where the file is kept when it can not be opened from `path` later (a folder picked in a browser) */
  keep?: boolean;
  /** found by a folder scan, not added by hand */
  quiet?: boolean;
  /** its own subject; null = the one chosen for all */
  subject: Target | null;
  /** several photos that become one reviewer */
  photos?: number;
  stage: Stage;
  progress: number;
  note: string;
  error: string;
  ask?: 'needed' | 'wrong';
  existing?: { id: number; name: string };
  /** the file this one updates */
  documentId?: number;
  /** keep both files although they have the same name */
  both?: boolean;
  /** what is in the library: the finished reviewer, or the chapters that are ready while the rest is read */
  saved?: Saved;
  /** a long scan: read in the background, other files go first */
  long?: boolean;
  /** so many of its scanned pages are in the reviewer already */
  part?: { done: number; total: number };
  /** started by the app itself: the rest of a long scan, or a scan that an older version of the app could not read */
  resumed?: 'rest' | 'repair';
}

interface ImportState {
  jobs: Job[];
  /** the import window is on screen */
  open: boolean;
  /** the subject for every file without its own */
  target: Target | null;
  /** the "type or paste notes" editor */
  note: { title: string; text: string; html?: string } | null;
  working: boolean;
}

export const useImport = create<ImportState>(() => ({ jobs: [], open: false, target: null, note: null, working: false }));
const { getState: now, setState: set } = useImport;

const sources = new Map<number, { load: () => Promise<Uint8Array>; parts?: Incoming[] }>();
const stops = new Map<number, AbortController>();
const passwords = new Map<number, string>();
let nextId = 1;

const jobOf = (id: number) => now().jobs.find((j) => j.id === id);
const tell = (id: number, patch: Partial<Job>) => set((s) => ({ jobs: s.jobs.map((j) => (j.id === id ? { ...j, ...patch } : j)) }));

export const PENDING: Stage[] = ['ready', 'waiting'];
export const BUSY: Stage[] = ['reading', 'building', 'saving'];
export const ENDED: Stage[] = ['done', 'same', 'failed', 'cancelled', 'opened'];
export const PICTURE = /\.(png|jpe?g|jfif|webp|heic|heif|tiff?|bmp|gif|avif)$/i;
const MAX_BYTES = 400 * 1024 * 1024;
/** about a thousand pages of text */
const MAX_LETTERS = 3_500_000;
const LAST_SUBJECT = 'import.subject';

/** made with this version of the app (older ones only kept the text) */
export const isMade = (d: Pick<DocumentRow, 'status' | 'meta'>): boolean => d.status === 'indexed' && !!metaOf(d).label;
/** A scan from which an older version of the app got nothing, because it saw empty pages. */
export const isUnread = (d: Pick<DocumentRow, 'status' | 'meta' | 'ext' | 'page_count' | 'char_count'>): boolean =>
  d.status === 'indexed' && d.ext === 'pdf' && (metaOf(d).reader ?? 1) < READER && d.page_count >= 2 && (d.char_count ?? 0) < d.page_count * 40;
/** there is more to come than what is in the reviewer now */
const isPart = (d: DocumentRow): boolean => !!metaOf(d).reading || isUnread(d);

// ---------- subjects ----------
export const COLORS = ['#8FA77F', '#C9A27E', '#9DB2D3', '#D7A6B3', '#B9A8D3', '#D9C99A', '#7FA7A0', '#A68A73'];
export const sameTarget = (a: Target | null, b: Target | null): boolean => (!a || !b ? a === b : 'id' in a && 'id' in b ? a.id === b.id : 'name' in a && 'name' in b && a.name.toLowerCase() === b.name.toLowerCase());
/** a name that already exists means that subject */
export const targetFor = (name: string): Target => { const s = findSubject(name); return s ? { id: s.id } : { name: name.trim() }; };
export const targetName = (t: Target | null): string => (!t ? '' : 'id' in t ? getSubject(t.id)?.name ?? '' : t.name);
const knownId = (t: Target | null): number | undefined => (!t ? undefined : 'id' in t ? t.id : findSubject(t.name)?.id);
export function subjectIdFor(t: Target): number {
  if ('id' in t && getSubject(t.id)) return t.id;
  const name = ('name' in t ? t.name.trim() : '') || 'My subject';
  const there = findSubject(name);
  return there ? there.id : createSubject({ name, color: COLORS[listSubjects().length % COLORS.length], icon: 'subjects', solver_kit: 'none' });
}
/** "Chem 101 quiz.pdf" belongs to an existing subject called Chemistry */
function subjectByName(file: string): Target | null {
  const words = file.toLowerCase().split(/[^\p{L}]+/u).filter((w) => w.length >= 3);
  const best = listSubjects().map((s) => {
    const own = s.name.toLowerCase().split(/[^\p{L}]+/u).filter((w) => w.length >= 3 && !/^(the|and|for|introduction|general|basic|part)$/.test(w));
    return { s, n: own.filter((o) => words.some((w) => w === o || (w.length >= 4 && o.length >= 4 && (w.startsWith(o.slice(0, 5)) || o.startsWith(w))))).length / Math.max(1, own.length) };
  }).filter((x) => x.n > 0.45).sort((a, b) => b.n - a.n);
  return best.length && (best.length === 1 || best[0].n > best[1].n) ? { id: best[0].s.id } : null;
}
function firstTarget(files: Incoming[]): Target {
  const last = getSetting<number | null>(LAST_SUBJECT, null);
  if (last && getSubject(last)) return { id: last };
  const all = listSubjects();
  if (all.length === 1) return { id: all[0].id };
  return targetFor(subjectFromName(files[0]?.name ?? 'My notes'));
}
export const setTarget = (target: Target | null) => set({ target });
export const setJobSubject = (id: number, subject: Target | null) => tell(id, { subject });
/** every file without a subject of its own gets one from its name */
export const subjectPerFile = () => { for (const j of now().jobs) if (j.stage === 'ready' && !j.subject) setJobSubject(j.id, targetFor(subjectFromName(j.name))); };

// ---------- adding ----------
const newJob = (f: Pick<Incoming, 'name' | 'size' | 'mtime' | 'load'>, more: Partial<Job> = {}, parts?: Incoming[]): Job => {
  const id = nextId++;
  sources.set(id, { load: f.load, parts });
  return { id, name: f.name, size: f.size, mtime: f.mtime, depth: 0, subject: null, stage: 'ready', progress: 0, note: '', error: '', ...more };
};
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, undefined, { numeric: true });

function photosJob(photos: Incoming[], more: Partial<Job> = {}): Job {
  const parts = [...photos].sort(byName);
  const folder = parts[0].rel.split('/').slice(0, -1).pop();
  return newJob({ name: folder ? `${folder} (photos).zip` : `Photos ${localDate()} ${new Date().toTimeString().slice(0, 5).replace(':', '.')}.zip`, size: parts.reduce((n, p) => n + p.size, 0), mtime: Date.now(), load: () => pack(parts) }, { photos: parts.length, ...more }, parts);
}
/** several pictures in one file, so they can be kept and shown like the pages of a document */
async function pack(parts: Incoming[]): Promise<Uint8Array> {
  const zip = new (await import('jszip')).default();
  for (const [i, p] of parts.entries()) zip.file(`${String(i + 1).padStart(3, '0')} ${p.name.replace(/[/\\]/g, '_')}`, await p.load());
  return zip.generateAsync({ type: 'uint8array', compression: 'STORE' });
}

/** Puts files into the window; they are read when the student presses start (or at once with `go`). */
export function addFiles(list: Incoming[], opts: { subjectId?: number | null; go?: boolean } = {}): number {
  const files = list.filter((f) => !IGNORED.test(f.name));
  if (!files.length) {
    if (list.length) emit('toast', { title: 'Nothing to read there', body: 'These are only system files.', kind: 'warning' });
    return 0;
  }
  const by = subjectsOf(files);
  const chosen: Target | null = opts.subjectId && getSubject(opts.subjectId) ? { id: opts.subjectId } : null;
  const own = files.map((f, i): Target | null => (chosen ? null : by[i] ? targetFor(by[i]!) : subjectByName(f.name)));
  const photos = files.filter((f) => PICTURE.test(f.name));
  const together = photos.length > 1 && photos.length <= 80 && photos.every((p) => p.rel.split('/').length === photos[0].rel.split('/').length);
  const jobs: Job[] = files.flatMap((f, i) => (together && photos.includes(f) ? [] : [newJob(f, { subject: own[i] })]));
  if (together) jobs.push(photosJob(photos, { subject: own[files.indexOf(photos[0])] }));
  set((s) => {
    const idle = !s.jobs.some((j) => !ENDED.includes(j.stage));
    return { open: true, note: null, target: chosen ?? (idle || !s.target ? firstTarget(files) : s.target), jobs: [...(idle ? [] : s.jobs), ...jobs] };
  });
  if (opts.go) startImport();
  return jobs.length;
}
/** the photos of one row each become their own reviewer */
export function splitPhotos(id: number) {
  const parts = sources.get(id)?.parts;
  if (!parts) return;
  set((s) => ({ jobs: s.jobs.flatMap((j) => (j.id === id ? parts.map((p) => newJob(p, { subject: j.subject, stage: j.stage })) : [j])) }));
  sources.delete(id);
}
export function addNote(title: string, text: string, html?: string) {
  const name = title.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim() || `Notes ${localDate()}`;
  return addFiles([fromBytes(`${name}${html ? '.html' : ''}`, new TextEncoder().encode(html ?? text))]);
}
/** files of the watched folder: read right away, in the background */
export function addQuiet(files: (Incoming & { path: string; documentId?: number; keep?: boolean; subject: Target })[]) {
  const waiting = new Set(now().jobs.filter((j) => !ENDED.includes(j.stage)).map((j) => j.path));
  const jobs = files.filter((f) => !waiting.has(f.path)).map((f) => newJob(f, { path: f.path, documentId: f.documentId, keep: f.keep, subject: f.subject, quiet: true, stage: 'waiting' }));
  if (!jobs.length) return;
  set((s) => ({ jobs: [...s.jobs.filter((j) => !(j.quiet && ENDED.includes(j.stage))), ...jobs] }));
  void work();
}
/** Reads a file of the library once more, from the kept original. Progress, stars and own changes stay. */
export function readAgain(docs: DocumentRow[], opts: { show?: boolean; more?: (d: DocumentRow) => Partial<Job> } = {}) {
  const jobs = docs.map((d) => newJob({
    name: d.name, size: d.size, mtime: d.mtime,
    load: async () => (await loadOriginal(d)) ?? (() => { throw new CannotRead('The file itself is no longer there. Add it again to update this reviewer; your progress stays.', 'empty'); })(),
  }, { path: /^(import:|web:)/.test(d.path) ? undefined : d.path, documentId: d.id, subject: d.subject_id ? { id: d.subject_id } : null, stage: 'waiting', ...partOf(d), ...opts.more?.(d) }));
  set((s) => ({ open: opts.show !== false || s.open, note: null, jobs: [...s.jobs.filter((j) => !ENDED.includes(j.stage)), ...jobs] }));
  void work();
}
const partOf = (d: DocumentRow): Pick<Job, 'part'> => { const r = metaOf(d).reading; return r?.done ? { part: { done: r.done, total: r.total } } : {}; };
/** What happens to the files that are being worked on when the app is closed now. */
export function unfinished(): { lost: number; goesOn: string[] } {
  const left = now().jobs.filter((j) => !ENDED.includes(j.stage) && j.stage !== 'ready');
  const kept = left.filter((j) => j.part || j.resumed || j.quiet);
  return { lost: left.length - kept.length, goesOn: kept.map((j) => j.name) };
}
/** the file is being read right now, or waits for it */
export const isReading = (docId: number) => now().jobs.some((j) => j.documentId === docId && !ENDED.includes(j.stage));
/** At the start of the app: what is not finished goes on by itself. */
export function readOn(): number {
  const docs = listDocuments().filter((d) => d.status === 'indexed' && !isReading(d.id) && isPart(d) && !metaOf(d).reading?.stopped);
  if (!docs.length) return 0;
  const repair = docs.filter((d) => !metaOf(d).reading);
  readAgain(docs, { show: false, more: (d) => ({ quiet: true, resumed: metaOf(d).reading ? 'rest' : 'repair' }) });
  if (repair.length) emit('toast', { title: 'I can read scanned books now', body: `${repair.length === 1 ? `“${titleOf(repair[0])}” is` : `${repair.length} files are`} being read again. The first chapters are ready in about a minute.`, kind: 'info' });
  return docs.length;
}
const titleOf = (d: DocumentRow) => d.title || d.name.replace(/\.[a-z0-9]{1,5}$/i, '');

// ---------- controls ----------
export const openImport = (subjectId?: number | null) => set((s) => ({
  open: true, note: null,
  target: subjectId && getSubject(subjectId) ? { id: subjectId } : s.target,
  jobs: s.jobs.some((j) => !ENDED.includes(j.stage)) ? s.jobs : [],
}));
export const closeImport = () => set((s) => ({ open: false, note: null, jobs: s.jobs.filter((j) => j.stage !== 'ready') }));
export const writeNote = (note: ImportState['note']) => set({ note, open: true });

export function startImport() {
  const { target } = now();
  const fallback = target ?? { name: 'My subject' };
  // the new subject is made once, so that every file finds it by its id
  const wanted = now().jobs.filter((j) => j.stage === 'ready');
  if (!wanted.length) return;
  let id: number | null = null;
  if (wanted.some((j) => !j.subject)) { id = subjectIdFor(fallback); setSetting(LAST_SUBJECT, id); }
  set((s) => ({ target: id ? { id } : s.target, jobs: s.jobs.map((j) => (j.stage === 'ready' ? { ...j, stage: 'waiting', subject: j.subject ?? { id: id! } } : j)) }));
  void work();
}
export function stopJob(id: number) {
  stops.get(id)?.abort();
  const j = jobOf(id);
  if (j && !ENDED.includes(j.stage) && !BUSY.includes(j.stage)) tell(id, { stage: 'cancelled', note: '' });
}
export function stopAll() { for (const j of now().jobs) if (!ENDED.includes(j.stage)) stopJob(j.id); }
/** a file is taken out of the app: nothing more is written about it */
export function forgetReading(docId: number) { for (const j of now().jobs) if (j.documentId === docId && !ENDED.includes(j.stage)) stopJob(j.id); }
export function dropJob(id: number) {
  stopJob(id);
  sources.delete(id); passwords.delete(id);
  set((s) => ({ jobs: s.jobs.filter((j) => j.id !== id) }));
}
export const clearEnded = () => { for (const j of now().jobs) if (ENDED.includes(j.stage)) dropJob(j.id); };
export const tryAgain = (id: number) => again(id, {});
export function givePassword(id: number, password: string) { passwords.set(id, password); again(id, { ask: undefined }); }
export const choose = (id: number, what: 'replace' | 'both') => again(id, what === 'replace' ? { documentId: jobOf(id)?.existing?.id } : { both: true });
/** the same file is already there: read it again anyway */
export const readTwin = (id: number) => again(id, { documentId: jobOf(id)?.existing?.id });
function again(id: number, patch: Partial<Job>) { tell(id, { stage: 'waiting', progress: 0, note: '', error: '', ...patch }); void work(); }

// ---------- the work ----------
/** a scan with this many pages left takes long enough to step aside */
const LONG = 20;
/** the long scans that are being read, in the order they came, and how often each has saved a part */
const longs = new Map<number, { parts: number }>();
/** the file that is worked on in front of them */
let front: number | null = null;
let ring: () => void = () => undefined;
let bell: Promise<void>;
/** rings whenever it may be somebody else's turn */
const hang = () => { bell = new Promise((r) => { ring = () => { hang(); r(); }; }); };
hang();
/** Nothing shorter is waiting, and no other long scan has fewer chapters ready. */
const hasTurn = (id: number) => front === null && [...longs].sort((a, b) => a[1].parts - b[1].parts)[0]?.[0] === id;
async function turnOf(id: number, left: number, signal: AbortSignal, stepAside: () => void): Promise<void> {
  if (!longs.has(id)) {
    if (left < LONG) return;
    longs.set(id, { parts: 0 });
    tell(id, { long: true });
    stepAside();
  }
  while (!signal.aborted && longs.has(id) && !hasTurn(id)) await bell;
}

let running: Promise<void> | null = null;
/** resolves when nothing is left to do */
export function work(): Promise<void> {
  ring();
  running ??= (async () => {
    set({ working: true });
    const seen: number[] = [], behind = new Map<number, Promise<void>>();
    try {
      for (;;) {
        const job = now().jobs.find((j) => j.stage === 'waiting');
        if (job) {
          front = job.id;
          let stepAside: () => void = () => undefined;
          const aside = new Promise<boolean>((r) => { stepAside = () => r(true); });
          const all = runJob(job.id, () => stepAside());
          if (await Promise.race([all.then(() => false), aside])) behind.set(job.id, all.then(() => { longs.delete(job.id); behind.delete(job.id); finish([job.id]); ring(); }));
          else seen.push(job.id);
          front = null;
          ring();
          // let the screen breathe between two files
          await breath();
          continue;
        }
        if (seen.length) finish(seen.splice(0));
        if (!behind.size) break;
        await Promise.race([bell, ...behind.values()]);
      }
    } finally { running = null; front = null; longs.clear(); set({ working: false }); }
  })();
  return running;
}

/** what a job is about, for errors of files in the watched folder */
function noteTrouble(job: Job, message: string, reason: string) {
  if (!job.quiet || !job.path) return;
  const mine = job.documentId ? getDocument(job.documentId) : undefined;
  // the reviewer of the version before stays, and this version is not tried again at every start
  if (mine && isMade(mine)) { run('UPDATE documents SET size = ?, mtime = ?, error = ? WHERE id = ?', [job.size, job.mtime, `The newer version of this file could not be read. ${message}`, mine.id]); return; }
  const id = upsertDocument({ path: job.path, name: job.name, ext: extOf(job.name), size: job.size, mtime: job.mtime, subject_id: job.subject && 'id' in job.subject ? job.subject.id : null });
  setDocumentStatus(id, reason === 'unsupported' ? 'unsupported' : 'error', { error: message });
}

// A file that makes the whole app stop (out of memory, for example) must not do that again at every start.
const READING = 'studyverse-reading';
const readingKey = (j: Job) => `${j.path ?? `file ${j.documentId}`}|${j.size}|${j.mtime}`;
/** how often the app began with a file and did not get any further */
function began(j: Job, change?: (times: number) => number): number {
  try {
    const all = JSON.parse(localStorage.getItem(READING) ?? '{}') as Record<string, number>, key = readingKey(j), times = Number(all[key]) || 0;
    if (!change) return times;
    const next = change(times);
    if (next === times) return times;
    if (next) all[key] = next; else delete all[key];
    if (Object.keys(all).length) localStorage.setItem(READING, JSON.stringify(all)); else localStorage.removeItem(READING);
  } catch { /* works without */ }
  return 0;
}
const watchOver = (j: Job) => !!j.quiet && (!!j.path || !!j.resumed);
function readingBegins(j: Job) {
  if (began(j) >= 2) throw new CannotRead('The app stopped twice while it was reading this file, so it is no longer read by itself. You can try once more with the button next to it, or split it into smaller files.', 'damaged');
  began(j, (n) => n + 1);
}
/** The app is closed in the usual way: that is no reason to be careful with a file next time. */
export function closing() { for (const j of now().jobs) if (watchOver(j) && BUSY.includes(j.stage)) began(j, () => 0); }

/** A long scan is not read any further by itself: the student stopped it, or something went wrong. */
function restStays(docId: number | undefined, part: Job['part'], error?: string) {
  const d = docId ? getDocument(docId) : undefined;
  if (!d) return;
  const meta: DocMeta = { ...metaOf(d) };
  const at = part ?? meta.reading ?? (isUnread(d) ? { done: 0, total: d.page_count } : null);
  if (!at) return;
  meta.reading = { done: at.done, total: at.total, stopped: true };
  run('UPDATE documents SET meta = ?, error = ? WHERE id = ?', [JSON.stringify(meta), error ?? null, d.id]);
}
const questionsIn = (b: { topics: { questions: unknown[]; cards: unknown[]; subs: { questions: unknown[]; cards: unknown[] }[] }[] }) => b.topics.reduce((n, t) => n + t.questions.length + t.cards.length + t.subs.reduce((m, s) => m + s.questions.length + s.cards.length, 0), 0);

async function runJob(id: number, stepAside: () => void): Promise<void> {
  const job = jobOf(id)!;
  const source = sources.get(id);
  const stop = new AbortController();
  stops.set(id, stop);
  let asked: 'needed' | 'wrong' | null = null;
  // some readers cannot be interrupted: the queue goes on without waiting for them
  const stopped = new Promise<never>((_, no) => stop.signal.addEventListener('abort', () => no(new CannotRead('Import cancelled.', 'cancelled')), { once: true }));
  stopped.catch(() => undefined);
  const or = <T,>(p: Promise<T>): Promise<T> => Promise.race([p, stopped]);
  try {
    tell(id, { stage: 'reading', progress: 0.01, note: 'Opening the file' });
    if (!source) throw new CannotRead('This file is no longer available. Add it again.');
    if (watchOver(job)) readingBegins(job);
    if (job.size > MAX_BYTES) throw new CannotRead(`This file is very big (${Math.round(job.size / 1048576)} MB). Split it into parts and import those.`);
    let bytes: Uint8Array;
    try { bytes = await or(source.load()); } catch (e) { if (e instanceof CannotRead) throw e; throw new CannotRead('This file could not be opened. It may have been moved, renamed or still be open in another program.', 'damaged'); }
    const hash = await or(sha256Hex(bytes));

    let mine = job.documentId ? getDocument(job.documentId) : undefined;
    if (job.documentId && !mine) throw new CannotRead('Import cancelled.', 'cancelled');
    if (mine && isMade(mine)) {
      // only touched or copied, not changed: nothing to read
      if (job.quiet && !job.resumed && mine.hash === hash) { run('UPDATE documents SET mtime = ?, size = ?, error = NULL WHERE id = ?', [job.mtime, bytes.length, mine.id]); tell(id, { stage: 'same', existing: { id: mine.id, name: mine.name }, progress: 1, note: '' }); return; }
    } else {
      const twin = findByHash(hash, mine?.id);
      // (the same file again, while the first one is still being read or could not be read before: that one goes on)
      if (twin && isMade(twin) && (!isPart(twin) || isReading(twin.id) || job.path)) { await sameFile(job, twin, hash); return; }
      // a file from an older version of the app gets its lessons and questions now
      if (twin && !mine) { mine = twin; tell(id, { documentId: twin.id, ...partOf(twin) }); }
      else if (!mine && !job.path && !job.both) {
        const home = knownId(job.subject ?? now().target);
        const old = home ? get<DocumentRow>("SELECT * FROM documents WHERE subject_id = ? AND lower(name) = lower(?) AND status = 'indexed' AND path LIKE 'import:%' ORDER BY id DESC LIMIT 1", [home, job.name]) : undefined;
        if (old && isMade(old)) { tell(id, { stage: 'choice', existing: { id: old.id, name: old.name }, note: '' }); return; }
      }
    }

    let original: string | undefined, first = true;
    /** Makes the reviewer from what was read and puts it into the library. */
    const put = async (read: ParsedDoc, type: Detected, reading?: DocMeta['reading']): Promise<Saved | null> => {
      const doc = notTooLong(read);
      const subject = job.subject ?? now().target ?? { name: 'My subject' };
      const built = await or(buildAway(doc, job.name, targetName(subject), stop.signal));
      throwIfAborted(stop.signal);
      // so far only the cover and the preface
      if (reading && questionsIn(built) < 12) return null;
      if (!reading) tell(id, { stage: 'saving', progress: 0.96, note: 'Saving' });
      const docId = jobOf(id)!.documentId, before = docId ? getDocument(docId) : undefined;
      if (docId && !before) throw new CannotRead('Import cancelled.', 'cancelled');
      if (!(job.path && !job.keep) && first) {
        const old = before && before.hash === hash ? metaOf(before).original : undefined;
        try { original = old && (await loadOriginal(before!)) ? old : await keepOriginal(hash, job.name, bytes); } catch (e) {
          console.warn('original not kept', e);
          built.warnings.push('There was no room to keep a copy of the file itself, so its pages cannot be shown later. The reviewer works without it.');
        }
      }
      const { saveReviewer } = await saving();
      throwIfAborted(stop.signal);
      // the student may have renamed or moved the file since its first part was saved
      const same = !first && before;
      const saved = saveReviewer({
        built, reading, pages: doc.pages ?? Math.max(doc.units.length, doc.units.at(-1)?.n ?? 0),
        chars: doc.units.reduce((n, u) => n + u.blocks.reduce((m, b) => m + textOfBlock(b).length, 0), 0) || lettersIn(doc),
        file: { path: before && same ? before.path : job.path ?? `import:${hash}/${job.name}`, name: same ? before.name : job.name, ext: type.ext || extOf(job.name), size: bytes.length, mtime: job.mtime, hash, label: job.photos ? 'Photos' : type.label, original, from: job.from },
        subjectId: (same && before.subject_id) || subjectIdFor(subject), documentId: before?.id,
      });
      const old = before && metaOf(before).original;
      if (old && original && old !== original) void dropOriginal(old);
      first = false;
      share(saved);
      return saved;
    };
    // a complete reviewer stays as it is until the new one is complete
    const grows = !mine || !isMade(mine) || isPart(mine);
    const opts = {
      ocr: getSettings().references.ocr, signal: stop.signal, hash,
      onProgress: (f: number, note?: string) => tell(id, { progress: 0.02 + 0.78 * Math.max(0, Math.min(1, f)), ...(note ? { note } : {}) }),
      password: async (reason: 'needed' | 'wrong') => { const p = passwords.get(id); if (p !== undefined && reason === 'needed') return p; asked = reason; return null; },
      between: async (left: number) => { if (watchOver(job)) began(job, (n) => Math.min(n, 1)); await turnOf(id, left, stop.signal, stepAside); },
      ...(grows ? {
        onPart: async (doc: ParsedDoc, done: number, total: number, type?: Detected) => {
          if (done <= (jobOf(id)?.part?.done ?? 0)) return;
          const saved = await put(doc, type ?? { kind: 'pdf', ext: 'pdf', label: 'PDF' }, { done, total });
          if (!saved || stop.signal.aborted) return;
          const news = !jobOf(id)?.part;
          tell(id, { saved, documentId: saved.documentId, part: { done, total } });
          const turn = longs.get(id);
          if (turn) turn.parts++;
          ring();
          if (news) begun(jobOf(id)!);
        },
      } : {}),
    };
    const r = await or(readFile(job.name, bytes, opts));
    let doc = r.doc;
    if (r.inner?.length) {
      const pictures = r.inner.filter((f) => PICTURE.test(f.name));
      if (!doc && pictures.length === r.inner.length) doc = await or(readPictures(pictures.sort(byName), opts));
      else { unfold(id, r.inner); if (!doc) { tell(id, { stage: 'opened', progress: 1, note: r.left ? `It is very full: only the first ${r.inner.length} files were taken, ${r.left} were not.` : '' }); return; } }
    }
    if (!doc) throw new CannotRead('No text was found in this file.', 'empty');

    tell(id, { stage: 'building', progress: 0.82, note: 'Writing lessons and questions' });
    const saved = (await put(doc, r.type))!;
    tell(id, { stage: 'done', progress: 1, note: '', saved, documentId: saved.documentId });
    if (!job.documentId && job.depth) sources.delete(id);
  } catch (e) {
    const err = e as Error;
    if (asked) { tell(id, { stage: 'password', ask: asked, note: '', progress: 0 }); return; }
    const { part, documentId } = jobOf(id) ?? {};
    if (stop.signal.aborted || (e instanceof CannotRead && e.reason === 'cancelled')) { restStays(documentId, part); tell(id, { stage: 'cancelled', note: '' }); return; }
    if (!(e instanceof CannotRead)) console.error(`import of ${job.name} failed`, e);
    const message = e instanceof CannotRead ? err.message : `Something in this file could not be handled (${err.message.split('\n')[0].slice(0, 120)}). Try saving it as PDF or Word and import that.`;
    tell(id, { stage: 'failed', error: message, note: '' });
    if (part || job.resumed) restStays(documentId, part, message); else noteTrouble(job, message, e instanceof CannotRead ? e.reason : 'damaged');
  } finally { if (stops.get(id) === stop) stops.delete(id); if (watchOver(job)) began(job, () => 0); }
}

/** The very same content is already in the library. */
async function sameFile(job: Job, twin: DocumentRow, hash: string): Promise<void> {
  if (!job.path) { tell(job.id, { stage: 'same', existing: { id: twin.id, name: twin.name }, progress: 1, note: '' }); return; }
  // a file of the watched folder that was renamed or moved keeps its reviewer
  const still = isTauri() && !/^(import:|web:)/.test(twin.path) ? await desktop.pathExists(twin.path) : /^import:/.test(twin.path);
  if (still || job.keep && /^web:/.test(twin.path) && twin.path !== job.path) {
    const id = upsertDocument({ path: job.path, name: job.name, ext: extOf(job.name), size: job.size, mtime: job.mtime, subject_id: twin.subject_id });
    setDocumentStatus(id, 'duplicate', { hash, duplicate_of: twin.id, error: `The same file as "${twin.name}".` });
  } else {
    run('DELETE FROM documents WHERE path = ? AND id != ?', [job.path, twin.id]);
    run('UPDATE documents SET path = ?, mtime = ?, error = NULL WHERE id = ?', [job.path, job.mtime, twin.id]);
    if (twin.name !== job.name) (await saving()).renameFile(twin.id, job.name);
  }
  tell(job.id, { stage: 'same', existing: { id: twin.id, name: job.name }, progress: 1, note: '' });
}

/** The files of an archive or email join the list, right after it. */
function unfold(id: number, inner: InnerFile[]) {
  const job = jobOf(id)!;
  if (job.depth >= 4) throw new CannotRead('There are too many folders packed inside each other here. Unpack them on your computer first.');
  const files = inner.filter((f) => !IGNORED.test(f.name.split('/').pop()!)).map((f) => ({ ...fromBytes(f.name.split('/').pop()!, f.bytes), rel: f.name, ...(f.broken ? { load: async () => { throw new CannotRead(DAMAGED, 'damaged'); } } : {}) }));
  const more: Partial<Job> = { from: job.name, depth: job.depth + 1, subject: job.subject, quiet: job.quiet, stage: 'waiting' };
  const photos = files.filter((f) => PICTURE.test(f.name));
  const jobs = files.filter((f) => photos.length < 2 || !photos.includes(f)).sort((a, b) => a.rel.localeCompare(b.rel, undefined, { numeric: true })).map((f) => newJob(f, more));
  if (photos.length > 1) jobs.push(photosJob(photos, more));
  set((s) => ({ jobs: s.jobs.flatMap((j) => (j.id === id ? [j, ...jobs] : [j])) }));
}

export function notTooLong(doc: ParsedDoc, most = MAX_LETTERS): ParsedDoc {
  const letters = doc.units.map((u) => u.blocks.reduce((m, b) => m + textOfBlock(b).length, 0)), all = letters.reduce((a, b) => a + b, 0);
  if (all <= most) return doc;
  const units: ParsedDoc['units'] = [];
  let room = most;
  for (const [i, u] of doc.units.entries()) {
    if (letters[i] <= room) { units.push(u); room -= letters[i]; continue; }
    // one part that is longer than everything allowed: as much of it as fits
    if (!units.length) { let k = 0; while (k < u.blocks.length && (room -= textOfBlock(u.blocks[k]).length) >= 0) k++; units.push({ ...u, blocks: u.blocks.slice(0, Math.max(1, k)) }); }
    break;
  }
  return { ...doc, units, warnings: [...doc.warnings, `This file is very long, so only about the first ${Math.max(1, Math.round((most / all) * 100))}% of it was used. Split it into smaller files to get the rest.`] };
}

/** The answers for a quiz came with another file: the row of the quiz counts them as well. */
function share(saved: Saved) {
  for (const a of saved.answered) {
    const quiz = a.documentId === saved.documentId ? undefined : now().jobs.find((j) => j.saved?.documentId === a.documentId);
    if (quiz) tell(quiz.id, { saved: { ...quiz.saved!, questions: quiz.saved!.questions + a.n, waiting: Math.max(0, quiz.saved!.waiting - a.n) } });
  }
}

// ---------- afterwards ----------
export interface Outcome { done: Job[]; failed: Job[]; topics: number; questions: number; cards: number; lessons: number; answered: Answered[]; warnings: string[] }
export function outcomeOf(jobs: Job[]): Outcome {
  const done = jobs.filter((j) => j.stage === 'done' && j.saved);
  const sum = (f: (s: Saved) => number) => done.reduce((n, j) => n + f(j.saved!), 0);
  return { done, failed: jobs.filter((j) => j.stage === 'failed'), topics: sum((s) => s.topics), questions: sum((s) => s.questions), cards: sum((s) => s.cards), lessons: sum((s) => s.lessons), answered: done.flatMap((j) => j.saved!.answered), warnings: done.flatMap((j) => j.saved!.warnings) };
}
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
/** a file without anything to practise */
export const isEmpty = (s: Pick<Saved, 'questions' | 'cards'>) => !s.questions && !s.cards;
const andList = (l: string[]) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`);
/** a quiz without answers, or the answers of a quiz: nothing is wrong with such a file */
const isHalf = (s: Saved) => !!(s.answered.length || s.waiting || s.keys);
/** why nothing could be made from a file, and what helps */
export function emptyText(s: Saved): string {
  if (s.answered.length) return `An answer key. It has the answers for ${andList([...new Set(s.answered.map((a) => a.quiz))])}.`;
  if (s.waiting) return `A quiz without answers: ${plural(s.waiting, 'question')}. Add the file with the answers to the same subject and they are matched by themselves.`;
  if (s.keys) return `An answer key with ${plural(s.keys, 'answer')}. Add the quiz to the same subject and they are matched by themselves.`;
  const why = s.warnings.find((w) => /pictures without text|could not be read|No readable text|damaged/i.test(w));
  return why ?? 'There is too little text in it to make questions from. Files with full sentences, definitions or lists work best.';
}
export const madeText = (s: Pick<Saved, 'topics' | 'questions' | 'cards'>) => [plural(s.topics, 'topic'), plural(s.questions, 'question'), ...(s.cards ? [plural(s.cards, 'flashcard')] : [])].join(' · ');

/** The first chapters of a long scan are ready while the rest is being read. */
function begun(job: Job) {
  const s = job.saved!;
  addNotification(`The first chapters are ready: ${s.title}`, `${madeText(s)} so far. The other pages are read while you study.`, 'info');
  if (!now().open) emit('toast', { title: 'The first chapters are ready', body: `“${s.title}”: ${madeText(s)} so far. The rest is read while you study.`, kind: 'info' });
  emit('companion', { event: 'import_part', context: { name: s.title } });
}

function finish(ids: number[]) {
  const jobs = now().jobs.filter((j) => ids.includes(j.id));
  const o = outcomeOf(jobs);
  if (!o.done.length && !o.failed.length) return;
  try { checkAchievements(); } catch { /* not important here */ }
  const quiet = jobs.every((j) => j.quiet && !j.resumed);
  const good = o.done.filter((j) => !isEmpty(j.saved!)), one = o.done[0]?.saved;
  const found = o.answered.reduce((n, a) => n + a.n, 0);
  if (one && !good.length) {
    // the answers for a quiz that was added before, half of a quiz, or really nothing
    const title = found ? `Answers found: ${plural(found, 'question')} added` : o.done.length > 1 ? `${o.done.length} files have nothing to practise yet` : isHalf(one) ? `“${one.title}” needs its ${one.waiting ? 'answers' : 'quiz'}` : `Nothing to practise in “${one.title}” yet`;
    const body = emptyText(o.done.find((j) => j.saved!.answered.length)?.saved ?? one), kind = found || isHalf(one) ? 'info' : 'warning';
    addNotification(title, body, kind);
    if (!now().open) emit('toast', { title, body, kind });
  } else if (o.done.length) {
    const book = o.done.length === 1 && o.done[0].part;
    const title = book ? `Read to the end: ${one!.title}` : good.length === 1 ? `Reviewer ready: ${good[0].saved!.title}` : `${good.length} reviewers ready`;
    const bad = o.failed.length + o.done.filter((j) => isEmpty(j.saved!) && !isHalf(j.saved!)).length;
    addNotification(title, `${madeText(o)}${bad ? `. ${plural(bad, 'file')} gave nothing to practise.` : ''}`, 'info');
    if (quiet || !now().open) emit('toast', { title, body: madeText(o), kind: 'info' });
    if (!quiet) emit('companion', { event: 'import_done', context: { name: good[0].saved!.title, files: good.length, questions: plural(o.questions, 'question'), topics: plural(o.topics, 'topic') } });
  } else if (!now().open) emit('toast', { title: `${plural(o.failed.length, 'file')} could not be read`, body: quiet ? 'See your files for the reason.' : o.failed[0].error, kind: 'warning' });
}
