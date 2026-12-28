// The text recognition engine (Tesseract, shipped in public/engines/ocr): everything runs on this device. A few copies
// work side by side, so that a scanned book takes minutes and not an hour. What comes out is plain data: every word with its
// place, how sure the reading is and how thick its strokes are. scan.ts makes lines, key terms and pictures out of it.
type Engine = import('tesseract.js').Worker;

/** One recognised letter: the letter, how sure (0–100), left, top, right, bottom in pixels. */
export type Glyph = [string, number, number, number, number, number];
export interface ScanWord { text: string; conf: number; x: number; y: number; x2: number; y2: number; /** thickness of the strokes in pixels */ pen: number; glyphs: Glyph[] }
export interface ScanRow { words: ScanWord[]; /** the line the letters stand on, at its left and right end */ base: [number, number, number, number]; block: number; para: number }
export interface Scan {
  w: number; h: number; rows: ScanRow[];
  /** a coarse picture of the page: one character ('0'–'9', more = more ink) per square of `cell` pixels, row by row */
  cell: number; ink: string[];
}

const place = (file: string) => new URL(`${import.meta.env.BASE_URL}engines/ocr/${file}`, document.baseURI).href;

async function start(): Promise<Engine> {
  const { createWorker, PSM } = await import('tesseract.js');
  const w = await createWorker('eng', 1, {
    workerPath: place('worker.min.js'), corePath: place('tesseract-core-simd-lstm.wasm.js'), langPath: place('').replace(/\/$/, ''),
    gzip: true, workerBlobURL: false, cacheMethod: 'none', errorHandler: (e: unknown) => console.warn('text recognition', e),
  });
  await w.setParameters({ tessedit_pageseg_mode: PSM.AUTO, preserve_interword_spaces: '1' });
  return w;
}

/** How many pages can be read at the same time without making the device slow. */
export function readersHere(): number {
  const cores = navigator.hardwareConcurrency || 2, memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 4;
  const phone = window.matchMedia?.('(pointer: coarse)').matches;
  return Math.max(1, Math.min(phone ? 2 : 4, Math.floor(cores / 2), memory <= 2 ? 1 : 4));
}

const free: Engine[] = [];
let made = 0;
const queue: ((e: Engine) => void)[] = [];
let idle: ReturnType<typeof setTimeout> | null = null;

async function take(): Promise<Engine> {
  if (idle) { clearTimeout(idle); idle = null; }
  const f = free.pop();
  if (f) return f;
  if (made < readersHere()) {
    made++;
    try { return await start(); } catch (e) { made--; throw e; }
  }
  return new Promise((ok) => queue.push(ok));
}
function give(e: Engine) {
  const next = queue.shift();
  if (next) { next(e); return; }
  free.push(e);
  // closed after a quiet minute, to free the memory
  if (idle) clearTimeout(idle);
  if (free.length === made) idle = setTimeout(() => { idle = null; made -= free.length; for (const x of free.splice(0)) void x.terminate().catch(() => undefined); }, 60_000);
}

/** Thickness of the strokes of a word: the usual length of dark runs across the middle of its letters. */
function penOf(dark: Uint8Array, W: number, x0: number, y0: number, x1: number, y1: number): number {
  const count = new Uint32Array(64);
  let n = 0;
  const top = Math.round(y0 + (y1 - y0) * 0.3), low = Math.round(y0 + (y1 - y0) * 0.78);
  for (let y = top; y <= low; y++) {
    let run = 0;
    for (let x = x0; x <= x1 + 1; x++) {
      if (x <= x1 && dark[y * W + x]) run++;
      else if (run) { if (run < 64) { count[run]++; n++; } run = 0; }
    }
  }
  if (!n) return 0;
  // the median, with a fraction from the neighbours so that small differences show
  let before = 0;
  for (let k = 1; k < 64; k++) { if (before + count[k] >= n / 2) return k - 0.5 + (n / 2 - before) / Math.max(1, count[k]); before += count[k]; }
  return 0;
}

export const CELL = 8;

/** Reads one page that is black on white. */
export async function scanCanvas(canvas: HTMLCanvasElement): Promise<Scan> {
  const W = canvas.width, H = canvas.height;
  const px = canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, W, H).data;
  const dark = new Uint8Array(W * H);
  for (let i = 0, j = 0; j < dark.length; i += 4, j++) dark[j] = px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114 < 140 ? 1 : 0;
  const cols = Math.ceil(W / CELL), rows = Math.ceil(H / CELL);
  const sum = new Uint16Array(cols * rows);
  for (let y = 0; y < H; y++) { const r = Math.floor(y / CELL) * cols; for (let x = 0; x < W; x++) if (dark[y * W + x]) sum[r + Math.floor(x / CELL)]++; }
  const ink: string[] = [];
  for (let r = 0; r < rows; r++) { let s = ''; for (let c = 0; c < cols; c++) { const v = sum[r * cols + c]; s += v === 0 ? '0' : String(Math.min(9, 1 + Math.floor((v / (CELL * CELL)) * 9))); } ink.push(s); }

  const e = await take();
  let data: any;
  try { ({ data } = await e.recognize(canvas, {}, { text: false, blocks: true } as any)); } finally { give(e); }
  const out: ScanRow[] = [];
  let block = 0;
  for (const b of data.blocks ?? []) {
    let para = 0;
    for (const p of b.paragraphs ?? []) {
      for (const l of p.lines ?? []) {
        const words: ScanWord[] = [];
        for (const w of l.words ?? []) {
          const t = String(w.text).trim();
          if (!t) continue;
          const { x0, y0, x1, y1 } = w.bbox;
          words.push({
            text: t, conf: Math.round(w.confidence), x: x0, y: y0, x2: x1, y2: y1,
            pen: Math.round(penOf(dark, W, Math.max(0, x0), Math.max(0, y0), Math.min(W - 1, x1), Math.min(H - 1, y1)) * 100) / 100,
            glyphs: (w.symbols ?? []).map((s: any): Glyph => [String(s.text), Math.round(s.confidence), s.bbox.x0, s.bbox.y0, s.bbox.x1, s.bbox.y1]),
          });
        }
        if (words.length) out.push({ words, base: [l.baseline?.x0 ?? l.bbox.x0, l.baseline?.y0 ?? l.bbox.y1, l.baseline?.x1 ?? l.bbox.x1, l.baseline?.y1 ?? l.bbox.y1], block, para });
      }
      para++;
    }
    block++;
  }
  return { w: W, h: H, rows: out, cell: CELL, ink };
}
