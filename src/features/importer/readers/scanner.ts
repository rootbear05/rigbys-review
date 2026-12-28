// Reads the scanned pages of a PDF: draws each page, recognises its text with a few engines side by side, and keeps every
// page that was read on this device. A long book can so be used in parts while the rest is read, goes on where it stopped
// after the app was closed, and never has to be read twice.
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { throwIfAborted } from '../types';
import { CELL, readersHere, scanCanvas, type Glyph, type Scan, type ScanRow } from './ocr';
import { canvasOf, prepare } from './paper';
import { ScanStats, type PageScan } from './scan';
import { breath } from '@/utils';

/** height of a drawn page in pixels: enough for small print, and still quick */
const HEIGHT = 2200;
/** count up when the engine or what is kept of a page changes */
const VERSION = 1;

// ---------- pages in little space ----------
type Small = { w: number; h: number; pw: number; ph: number; t?: number; ink: string; rows: [number[], number, number, [string, number, number, number, number, number, number, string | string[], number[]][]][] };
export function shrink(s: PageScan): string {
  const small: Small = {
    w: s.w, h: s.h, pw: s.pw, ph: s.ph, ...(s.turned ? { t: s.turned } : {}),
    // long empty stretches as their length
    ink: s.ink.join('').replace(/0{4,}/g, (m) => `z${m.length}.`),
    rows: s.rows.map((r) => [r.base.map((v) => Math.round(v * 10) / 10), r.block, r.para, r.words.map((w) => {
      const same = w.glyphs.length === [...w.text].length && w.glyphs.every((g, i) => g[0] === [...w.text][i]);
      return [w.text, w.conf, w.x, w.y, w.x2 - w.x, w.y2 - w.y, Math.round(w.pen * 20) / 20, same ? '' : w.glyphs.map((g) => g[0]), w.glyphs.flatMap((g) => [g[2] - w.x, g[3] - w.y, g[4] - g[2], g[5] - g[3]])];
    })]),
  };
  return JSON.stringify(small);
}
export function grow(text: string, page: number): PageScan {
  const s = JSON.parse(text) as Small;
  const cols = Math.ceil(s.w / CELL), ink = s.ink.replace(/z(\d+)\./g, (_, n: string) => '0'.repeat(Number(n)));
  return {
    page, w: s.w, h: s.h, pw: s.pw, ph: s.ph, ...(s.t ? { turned: s.t } : {}), cell: CELL,
    ink: Array.from({ length: Math.ceil(s.h / CELL) }, (_, r) => ink.slice(r * cols, (r + 1) * cols)),
    rows: s.rows.map(([base, block, para, words]): ScanRow => ({
      base: base as ScanRow['base'], block, para, words: words.map(([t, conf, x, y, w, h, pen, own, g]) => {
        const chars = own === '' ? [...t] : (own as string[]);
        return { text: t, conf, x, y, x2: x + w, y2: y + h, pen, glyphs: chars.map((c, i): Glyph => [c, conf, x + g[i * 4], y + g[i * 4 + 1], x + g[i * 4] + g[i * 4 + 2], y + g[i * 4 + 1] + g[i * 4 + 3]]) };
      }),
    })),
  };
}
const zipped = typeof CompressionStream !== 'undefined';
async function through(data: BlobPart, make: () => GenericTransformStream): Promise<ArrayBuffer> { return new Response(new Blob([data]).stream().pipeThrough(make() as ReadableWritablePair<Uint8Array, Uint8Array>)).arrayBuffer(); }
const pack = async (s: PageScan): Promise<Uint8Array> => { const t = shrink(s); return zipped ? new Uint8Array(await through(t, () => new CompressionStream('gzip'))) : new TextEncoder().encode(t); };
const unpack = async (b: Uint8Array, page: number): Promise<PageScan> => grow(new TextDecoder().decode(b[0] === 0x1f && b[1] === 0x8b ? await through(b as BlobPart, () => new DecompressionStream('gzip')) : b), page);

// ---------- kept pages ----------
const shelf = async () => { const idb = await import('idb-keyval'); return { idb, store: idb.createStore('studyverse-scans', 'pages') }; };
const nameOf = (hash: string, page: number) => `${VERSION}:${hash}:${page}`;
/** Forgets the read pages of a file that was removed. */
export async function forgetScan(hash: string): Promise<void> {
  try { const { idb, store } = await shelf(); await idb.delMany((await idb.keys(store)).filter((k) => String(k).split(':')[1] === hash), store); } catch { /* nothing kept */ }
}

// ---------- pictures of pages ----------
/** Is there anything on it, and is it clean black on white (then it needs no preparing)? */
function look(c: HTMLCanvasElement): { ink: number; clean: boolean } {
  const d = c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height).data;
  let dark = 0, middle = 0, n = 0;
  for (let i = 0; i < d.length; i += 4 * 37) { const v = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114; n++; if (v < 110) dark++; else if (v < 225) middle++; }
  return { ink: dark + middle, clean: middle < n * 0.07 && dark < n * 0.35 };
}
const sureness = (s: Scan) => { let n = 0, c = 0; for (const r of s.rows) for (const w of r.words) { n += w.text.length; c += w.text.length * w.conf; } return { letters: n, conf: n ? c / n : 0 }; };
type About = Pick<PageScan, 'page' | 'pw' | 'ph'>;

/** Reads one page or photo; when the result is poor it may lie on its side, so the other ways up are tried too. */
export async function readSheet(c: HTMLCanvasElement, about: About, turns: number[], photo = false): Promise<PageScan> {
  const seen = look(c);
  if (seen.ink < 12) return { ...about, w: c.width, h: c.height, cell: CELL, ink: Array.from({ length: Math.ceil(c.height / CELL) }, () => '0'.repeat(Math.ceil(c.width / CELL))), rows: [] };
  const plain = seen.clean && !photo;
  const scan = async (turn: number) => {
    const flat = turn % 180 !== 0;
    if (plain && !turn) return scanCanvas(c);
    let t: HTMLCanvasElement;
    if (plain) {
      const [x, g] = canvasOf(flat ? c.height : c.width, flat ? c.width : c.height);
      g.translate(x.width / 2, x.height / 2); g.rotate((turn * Math.PI) / 180); g.drawImage(c, -c.width / 2, -c.height / 2); g.setTransform(1, 0, 0, 1, 0, 0);
      t = x;
    } else t = prepare(c, c.width, c.height, turn);
    try { return await scanCanvas(t); } finally { t.width = 0; }
  };
  let best: PageScan = { ...about, ...(await scan(0)) };
  let now = sureness(best);
  if (now.conf < 60 || now.letters < 12) for (const turn of turns) {
    const flat = turn % 180 !== 0, r = await scan(turn), s = sureness(r);
    if (s.conf * Math.min(300, s.letters) > now.conf * Math.min(300, now.letters) * 1.15) { best = { ...about, ...(flat ? { pw: about.ph, ph: about.pw } : {}), ...r, turned: turn }; now = s; }
    if (now.conf > 78 && now.letters > 40) break;
  }
  return best;
}

async function readOne(doc: PDFDocumentProxy, n: number, turns: number[]): Promise<PageScan> {
  const page = await doc.getPage(n);
  try {
    const size = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(5, HEIGHT / Math.max(size.height, size.width * 0.9)) });
    const [c, g] = canvasOf(viewport.width, viewport.height);
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    // "print": drawn at once and not in step with the screen, so that reading goes on while the window is minimised
    await page.render({ canvas: c, canvasContext: g, viewport, intent: 'print' } as never).promise;
    try { return await readSheet(c, { page: n, pw: size.width, ph: size.height }, turns); } finally { c.width = 0; }
  } finally { page.cleanup(); }
}

// ---------- a whole file ----------
export interface ScanOptions {
  /** identifies the file: pages read before are taken from the shelf */
  hash?: string;
  signal?: AbortSignal;
  onPage?: (done: number, total: number) => void;
  /** before a page is read, with the number of pages that are left: a chance to do something shorter first */
  between?: (left: number) => Promise<void>;
}

/** The scanned pages of one file: some of them read, the others still to come. */
export class ScannedPages {
  readonly stats = new ScanStats();
  readonly failed = new Set<number>();
  private kept = new Map<number, Uint8Array>();
  /** seconds that pages took lately */
  private pace: number[] = [];
  private turns = [90, 270, 180];
  constructor(private doc: PDFDocumentProxy, readonly pages: number[], private opts: ScanOptions = {}) {}

  get done() { return this.kept.size + this.failed.size; }
  has(page: number) { return this.kept.has(page); }
  /** all pages up to this one are there */
  get upTo(): number { let last = 0; for (const n of this.pages) { if (!this.kept.has(n) && !this.failed.has(n)) break; last = n; } return last; }
  /** about how many seconds the rest will take */
  get left(): number | null {
    if (this.pace.length < 4) return null;
    const last = this.pace.slice(-24);
    return (last.reduce((a, b) => a + b, 0) / last.length / readersHere()) * (this.pages.length - this.done);
  }
  async get(page: number): Promise<PageScan | null> { const b = this.kept.get(page); return b ? unpack(b, page) : null; }

  async read(): Promise<void> {
    const { hash, signal } = this.opts;
    // what was read before the app was closed
    if (hash) try {
      const { idb, store } = await shelf();
      const old = await idb.getMany<Uint8Array | undefined>(this.pages.map((n) => nameOf(hash, n)), store);
      for (const [i, b] of old.entries()) if (b) { try { this.stats.add(await unpack(b, this.pages[i])); this.kept.set(this.pages[i], b); } catch { /* damaged: read again */ } if (i % 40 === 39) await breath(); }
      if (this.kept.size) this.opts.onPage?.(this.done, this.pages.length);
    } catch (e) { console.warn('read pages could not be loaded', e); }
    const queue = this.pages.filter((n) => !this.kept.has(n));
    let bad: unknown = null;
    const lane = async () => {
      while (queue.length && !bad) {
        throwIfAborted(signal);
        await this.opts.between?.(queue.length);
        throwIfAborted(signal);
        const n = queue.shift();
        if (n === undefined) return;
        const t0 = performance.now();
        try {
          const s = await readOne(this.doc, n, this.turns);
          if (s.turned) this.turns = [s.turned, ...this.turns.filter((t) => t !== s.turned)];
          this.stats.add(s);
          const b = await pack(s);
          this.kept.set(n, b);
          if (hash) void shelf().then(({ idb, store }) => idb.set(nameOf(hash, n), b, store)).catch(() => undefined);
        } catch (e) {
          // the engine itself is missing: no page can be read
          if (this.done === this.failed.size && this.failed.size >= 2) { bad = e; return; }
          console.warn('page not read', n, e);
          this.failed.add(n);
        }
        this.pace.push((performance.now() - t0) / 1000);
        this.opts.onPage?.(this.done, this.pages.length);
      }
    };
    await Promise.all(Array.from({ length: Math.min(queue.length, readersHere()) }, lane));
    throwIfAborted(signal);
    if (bad && !this.kept.size) throw bad;
  }
}
