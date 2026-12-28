// PDF files: text with its size and weight (for headings and key terms), bookmarks, and text
// recognition for scanned pages.
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { BookTerm, ParsedDoc, ReadOptions, Unit } from '../types';
import { CannotRead, throwIfAborted } from '../types';
import { clean, fromMathsFont, fromSymbolFont, hasMathsFont, letterCount, plainMaths, wordCount } from '../textKit';
import { parasToUnits, type Para } from '../structure';
import { dropFurniture, isDeck, linesToParas, markOutline, markSlideTitles, pullSections, toLines, type Line, type Piece } from '../layout';
import { appendixHeads, applyContents, dropRunningHeads, markTasks, readContents, readIndex } from '../book';
import { shapesOf, stackMath } from '../mathStack';
import { drawingsOf } from '../pics';
import { breath } from '@/utils';

type PdfLib = typeof import('pdfjs-dist');
let lib: Promise<PdfLib> | null = null;
let parts: ((dir: string) => string) | null = (dir) => new URL(`${import.meta.env.BASE_URL}engines/pdf/${dir}/`, document.baseURI).href;

/** Tests run without a browser and pass their own copy of the library. */
export function usePdfLib(l: PdfLib) { lib = Promise.resolve(l); parts = null; }

/**
 * Files the PDF engine fetches when a page needs them. Without the decoders in "wasm" the pages of many scanned books (fax,
 * JBIG2 and JPEG 2000 pictures) stay white; without the fonts and character maps some texts have wrong or missing letters.
 */
const helpers = () => (parts ? { wasmUrl: parts('wasm'), cMapUrl: parts('cmaps'), cMapPacked: true, standardFontDataUrl: parts('standard_fonts'), iccUrl: parts('iccs') } : {});

export function pdfjs(): Promise<PdfLib> {
  lib ??= (async () => {
    const l = await import('pdfjs-dist');
    const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
    l.GlobalWorkerOptions.workerSrc = worker.default;
    return l;
  })();
  return lib;
}

/** Opens a PDF, asking for the password when it has one. */
export async function openPdf(bytes: Uint8Array, password?: ReadOptions['password']): Promise<{ doc: PDFDocumentProxy; close: () => Promise<void> }> {
  const l = await pdfjs();
  const task = l.getDocument({ data: bytes.slice(), verbosity: 0, isEvalSupported: false, fontExtraProperties: true, ...helpers() } as any);
  let cancelled = false;
  if (password) {
    task.onPassword = (give: (p: string) => void, reason: number) => {
      void password(reason === 2 ? 'wrong' : 'needed').then((p) => { if (p === null) { cancelled = true; void task.destroy(); } else give(p); });
    };
  }
  try {
    const doc = await task.promise;
    return { doc, close: () => task.destroy() };
  } catch (e) {
    const name = (e as Error).name ?? '';
    if (cancelled || /password/i.test(name)) throw new CannotRead('This PDF is locked with a password.', 'locked');
    if (/invalidpdf|missingpdf|formaterror/i.test(name)) throw new CannotRead('This PDF is damaged and could not be opened. Try downloading it again.', 'damaged');
    throw e;
  }
}

interface FontInfo { bold: boolean; symbol: boolean }

/** Which of the page's fonts are bold. Fonts are only described after the page is prepared for drawing. */
async function describeFonts(page: any, names: Set<string>, known: Map<string, FontInfo>) {
  if ([...names].every((n) => known.has(n))) return;
  try { await page.getOperatorList(); } catch { /* text is still readable */ }
  for (const n of names) {
    if (known.has(n)) continue;
    const info: FontInfo = { bold: false, symbol: false };
    try {
      const f = page.commonObjs.has(n) ? page.commonObjs.get(n) : null;
      const name = String(f?.name ?? '');
      info.bold = !!f && (f.bold === true || f.black === true || /bold|black|heavy|semibold|demi/i.test(name));
      info.symbol = /(^|\+|[,-])symbol(mt)?($|[,-])/i.test(name);
    } catch { /* unknown font */ }
    known.set(n, info);
  }
}

/** Bookmarks: title, depth and page. */
async function bookmarks(doc: PDFDocumentProxy): Promise<{ title: string; depth: number; page: number }[]> {
  const out: { title: string; depth: number; page: number }[] = [];
  try {
    const walk = async (items: any[], depth: number): Promise<void> => {
      for (const it of items) {
        if (out.length > 600) return;
        const title = clean(String(it.title ?? '')).replace(/^slide\s*(number)?\s*\d+\s*[:.-]?\s*/i, '');
        let page = 0;
        try {
          const dest = typeof it.dest === 'string' ? await doc.getDestination(it.dest) : it.dest;
          if (dest?.[0]) page = typeof dest[0] === 'object' ? (await doc.getPageIndex(dest[0])) + 1 : Number(dest[0]) + 1;
        } catch { /* broken link */ }
        if (title && page) out.push({ title, depth, page });
        if (it.items?.length) await walk(it.items, depth + 1);
      }
    };
    await walk((await doc.getOutline()) ?? [], 1);
  } catch { /* no bookmarks */ }
  return out;
}

/** Signs that a page has formulas on it. */
const MATHS = /[=≡≈≤≥∫∑∏√→∞]|\blim\b|[\u{1D400}-\u{1D7FF}]/u;

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

export interface PageIn { page: number; lines: Line[]; width: number; height: number; notes?: Line[]; scan?: boolean }
/** after so many read pages of a long scan, what is there so far can be used */
const PARTS = [30, 80, 180, 380, 750, 1400];
/** "about 7 minutes left" */
export const timeLeft = (seconds: number | null): string => (seconds === null ? '' : seconds < 50 ? 'less than a minute left' : `about ${Math.max(1, Math.round(seconds / 60))} minute${Math.round(seconds / 60) > 1 ? 's' : ''} left`);

/** The lines of all pages → paragraphs, headings, chapters. */
export async function joinPages(now: PageIn[], about: { marks: { title: string; depth: number; page: number }[]; last: number; total: number; visual: Set<number> }): Promise<{ units: Unit[]; deck: boolean; sure: boolean; terms?: BookTerm[]; part?: ParsedDoc['part'] }> {
  dropFurniture(now);
  const deck = isDeck(now);
  const sections = deck ? pullSections(now) : new Map<number, string>();
  // a book: its running heads go, its contents pages tell the chapters and its index the words that matter
  const firsts = now.map((p) => p.lines[0]);
  const { offset, names } = deck ? { offset: null, names: [] } : dropRunningHeads(now);
  // a rule at the top of a page closes what stands at the end of the page before (unless every page has one)
  const topped = now.filter((p, i) => i > 0 && firsts[i]?.rule && !p.lines.includes(firsts[i]));
  if (topped.length < now.length * 0.3) for (const p of topped) { const end = now[now.indexOf(p) - 1].lines.at(-1); if (end) end.rule = true; }
  const contents = deck || about.total < 12 ? null : readContents(now);
  const index = deck || about.total < 40 ? null : readIndex(now, offset, contents?.entries ?? []);
  const aside = new Set([...(contents?.pages ?? []), ...(index?.pages ?? [])]);
  for (const p of now) if (aside.has(p.page)) { p.lines = []; p.notes = []; about.visual.delete(p.page); }
  if (now.some((p) => p.scan)) (await import('./scan')).finishScan(now);

  let paras: Para[] = linesToParas(now.flatMap((p) => p.lines), deck);
  if (about.marks.length >= 3 && about.marks.length < Math.max(60, about.total * 3)) {
    for (const m of about.marks) {
      const key = norm(m.title);
      const hit = paras.find((p) => p.unit === m.page && !p.block && p.level === undefined && (norm(p.text) === key || (key.length > 8 && norm(p.text).startsWith(key) && p.text.length < m.title.length + 12)));
      if (hit && wordCount(hit.text) <= 16) { hit.level = Math.min(5, m.depth); hit.list = undefined; }
    }
  }
  if (contents) { paras = applyContents(paras, contents.entries, offset, about.last, names); appendixHeads(paras); }
  if (deck) markSlideTitles(now, paras, sections);
  markOutline(paras);
  if (!deck) markTasks(paras);
  // a contents list with its sections names every heading
  const deep = contents ? contents.entries.filter((e) => e.level === 2).length : 0;
  const sure = deep >= 6 && deep >= contents!.entries.filter((e) => e.level === 1).length * 1.5;
  if (sure) for (const p of paras) if (p.level === undefined && !p.block) p.body = true;
  // footnotes stand behind the paragraph that ends their page
  for (const p of now) if (p.notes?.length) {
    const own = linesToParas(p.notes).filter((x) => !x.block).map((x): Para => ({ text: x.text, unit: p.page, note: true }));
    const at = paras.findIndex((x) => (x.unit ?? 0) > p.page);
    if (paras.some((x) => x.unit === p.page)) paras.splice(at < 0 ? paras.length : at, 0, ...own);
  }
  const byPage = parasToUnits(paras);
  let units: Unit[] = now.map((p): Unit => {
    const blocks = byPage.get(p.page) ?? [];
    return { n: p.page, blocks, ...(p.scan ? { ocr: true } : {}), ...(about.visual.has(p.page) ? { pics: [{ ref: `page:${p.page}`, after: blocks.length }] } : {}) };
  }).filter((u) => u.blocks.length || u.pics);
  let part: ParsedDoc['part'];
  if (about.last < about.total) {
    const tops = contents?.entries.filter((e) => e.level === 1) ?? [];
    part = { book: tops.filter((e) => /^(?:chapter|unit|module|lesson|part)\b/i.test(e.label)).length >= 2 || (tops.length >= 3 && about.total >= 60) };
    if (sure) units = whole(units);
  }
  return { units, deck, sure, ...(index ? { terms: index.terms } : {}), ...(part ? { part } : {}) };
}

/** While a book is still being read: the section that is cut off at the end waits until it is complete. */
function whole(units: Unit[]): Unit[] {
  const count = (list: Unit[]) => list.reduce((n, u) => n + u.blocks.length, 0);
  for (let i = units.length - 1; i > 0; i--) {
    const at = units[i].blocks.findLastIndex((b) => b.t === 'h' && b.level <= 3);
    if (at < 0) continue;
    const kept = [...units.slice(0, i), { ...units[i], blocks: units[i].blocks.slice(0, at) }].filter((u) => u.blocks.length || u.pics);
    // a chapter and its first section begin together
    while (kept.at(-1)?.blocks.at(-1)?.t === 'h') { const last = kept.pop()!; if (last.blocks.length > 1) kept.push({ ...last, blocks: last.blocks.slice(0, -1) }); }
    return count(kept) >= count(units) * 0.5 ? kept : units;
  }
  return units;
}

export async function readPdf(bytes: Uint8Array, opts: ReadOptions = {}): Promise<ParsedDoc> {
  const { OPS } = await pdfjs();
  const { doc, close } = await openPdf(bytes, opts.password);
  try {
    const pages: PageIn[] = [];
    const drawn = new Map<number, ReturnType<typeof drawingsOf>>();
    const fonts = new Map<string, FontInfo>();
    const blank: number[] = [], bad: number[] = [];
    const readPage = async (n: number) => {
      const page = await doc.getPage(n);
      const [x0, y0, x1, y1] = page.view;
      const turned = page.rotate % 180 !== 0;
      const width = turned ? y1 - y0 : x1 - x0, height = turned ? x1 - x0 : y1 - y0;
      const tc = await page.getTextContent();
      const items = (tc.items as any[]).filter((i) => 'str' in i);
      await describeFonts(page, new Set(items.filter((i) => i.str.trim()).map((i) => i.fontName as string)), fonts);
      const pieces: Piece[] = [];
      const all = items.map((i) => i.str as string).join(' ');
      const oddMaths = hasMathsFont(all) && (all.match(/[A-Za-z]/g)?.length ?? 0) > 40;
      for (const it of items) {
        const [a, b, c, d, e, f] = it.transform as number[];
        const size = Math.hypot(c, d) || it.height || Math.hypot(a, b);
        const angle = Math.atan2(b, a);
        const straight = page.rotate === 0 ? Math.abs(angle) < 0.2 : true;
        if (!straight) continue; // slanted watermarks and text along the margin
        // turned pages: give the text the position it has on screen
        const [x, y] = page.rotate === 90 ? [f - y0, x1 - e] : page.rotate === 270 ? [y1 - f, e - x0] : page.rotate === 180 ? [x1 - e, y1 - f] : [e - x0, f - y0];
        const font = fonts.get(it.fontName);
        pieces.push({ str: font?.symbol ? fromSymbolFont(it.str) : plainMaths(oddMaths ? fromMathsFont(it.str) : it.str), x, y, w: it.width, size, bold: font?.bold ?? false });
      }
      let parts = pieces;
      // equations: letters above and below drawn lines
      if (page.rotate === 0 && (oddMaths || MATHS.test(all))) {
        try { const shapes = shapesOf(await page.getOperatorList() as any, OPS, [x0, y0]); if (shapes.bars.length < 900) parts = stackMath(pieces, shapes); } catch { /* keep the plain text */ }
      }
      const lines = toLines({ page: n, width, height, pieces: parts });
      pages.push({ page: n, lines, width, height });
      // web addresses, dates and file names around a printed picture are not its text
      const letters = lines.reduce((k, l) => k + letterCount(l.text.replace(/https?:\S+|\S+\.(png|jpe?g|pdf|heic|webp)\b|\d+[/:]\d+\S*|\b[AP]M\b/gi, '')), 0);
      if (letters < 25) blank.push(n);
      if ((letters < 700 && !(letters < 25 && opts.ocr)) || (letters >= 25 && doc.numPages <= 60)) { try { drawn.set(n, drawingsOf(await page.getOperatorList() as any, OPS, width * height)); } catch { /* text only */ } }
      page.cleanup();
    };
    for (let n = 1; n <= doc.numPages; n++) {
      throwIfAborted(opts.signal);
      // one damaged page must not cost the others; it keeps its place, and maybe its picture still works
      try { await readPage(n); } catch (e) {
        console.warn('page not read', n, e);
        bad.push(n);
        const { width, height } = pages.at(-1) ?? { width: 612, height: 792 };
        if (pages.length < n) pages.push({ page: n, lines: [], width, height });
        if (!blank.includes(n)) blank.push(n);
      }
      opts.onProgress?.((n / doc.numPages) * (opts.ocr && blank.length ? 0.06 : 0.95), `Page ${n} of ${doc.numPages}`);
      if (n % 20 === 0) await breath();
    }
    if (bad.length === doc.numPages) throw new CannotRead('This PDF is damaged and could not be opened. Try downloading it again.', 'damaged');
    const marks = await bookmarks(doc);
    let title = '';
    try {
      const info = (await doc.getMetadata()).info as { Title?: string };
      title = clean(info?.Title ?? '');
      // programs often store a file name or their own name as the title
      if (/\.(docx?|pptx?|pdf|indd|xlsx?|odt)$/i.test(title) || /^(untitled|powerpoint presentation|microsoft word|presentation\d*|document\d*|slide \d+|module|title)\b/i.test(title) || letterCount(title) < 4) title = '';
    } catch { /* no details stored */ }

    // scanned pages have no text of their own
    const reader = blank.length && opts.ocr ? await import('./scanner') : null;
    let book: InstanceType<typeof import('./scanner')['ScannedPages']> | null = null;

    /** everything up to a page as one document */
    const assemble = async (last: number): Promise<ParsedDoc> => {
      const warnings: string[] = [];
      const now: PageIn[] = pages.filter((p) => p.page <= last).map((p) => ({ ...p, lines: p.lines.map((l) => ({ ...l, keys: [...l.keys] })) }));
      const lost: number[] = [];
      let scanned = 0;
      if (book) {
        const { readScanPage } = await import('./scan');
        const { readable, withoutCuts } = await import('./scanText');
        for (const p of now) {
          if (!blank.includes(p.page)) continue;
          const s = await book.get(p.page);
          if (!s) { if (!bad.includes(p.page)) lost.push(p.page); continue; }
          const r = readScanPage(s, book.stats);
          if (!readable(s, r)) { p.lines = []; if (/[1-9]{3}/.test(s.ink.join(''))) lost.push(p.page); continue; }
          Object.assign(p, { lines: s.turned ? withoutCuts(r.lines) : r.lines, notes: r.notes, width: s.pw, height: s.ph, scan: true });
          if (++scanned % 6 === 0) await breath();
        }
        if (lost.length) warnings.push(`${lost.length === 1 ? 'One page' : `${lost.length} pages`} could not be read (handwriting or a drawing). You can still open ${lost.length === 1 ? 'it' : 'them'} as ${lost.length === 1 ? 'a picture' : 'pictures'} in the lesson.`);
        if (scanned) warnings.push(`${scanned === 1 ? 'One page is a scan' : `${scanned} pages are scans`}: ${scanned === 1 ? 'its' : 'their'} text was read automatically, and formulas and figures are shown as they are printed. Check for small mistakes.`);
      } else if (blank.length >= doc.numPages * 0.5) warnings.push(`${blank.length} of ${doc.numPages} pages are pictures without text. Turn on "Read text in pictures" to include them.`);

      const gone = bad.filter((n) => n <= last && !now[n - 1]?.scan);
      if (gone.length) warnings.push(`${gone.length === 1 ? `Page ${gone[0]} is` : `${gone.length} pages (${gone.slice(0, 8).join(', ')}${gone.length > 8 ? '…' : ''}) are`} damaged, so ${gone.length === 1 ? 'its' : 'their'} text${gone.includes(doc.numPages) ? ' and anything after it' : ''} is missing. Try downloading the PDF again.`);

      // pages with a real picture or drawing (not the logo or background that is on every page) can be shown in the lesson
      const often = new Map<string, number>();
      for (const d of drawn.values()) for (const k of new Set(d.images.map((x) => x.key))) often.set(k, (often.get(k) ?? 0) + 1);
      const usualCurves = [...drawn.values()].map((d) => d.curves).sort((a, b) => a - b)[Math.floor(drawn.size / 2)] ?? 0;
      const visual = new Set<number>(blank.filter((n) => !now[n - 1]?.scan && (!book || lost.includes(n))));
      for (const [n, d] of drawn) if (d.images.some((x) => x.share > 0.04 && (often.get(x.key) ?? 0) <= Math.max(2, drawn.size * 0.3)) || d.curves > usualCurves + 11) visual.add(n);

      const { units, deck, sure, terms, part } = await joinPages(now, { marks, last, total: doc.numPages, visual });
      return { title: title || null, unitName: 'page', units, pages: doc.numPages, deck, warnings, ...(sure ? { sure } : {}), ...(terms ? { terms } : {}), ...(part ? { part } : {}) };
    };

    if (reader) {
      let part = 0, making: Promise<void> | null = null;
      const show = (done: number, total: number) => {
        const b = book!;
        opts.onProgress?.(0.06 + (0.92 * done) / total, [`Reading page ${Math.min(done + 1, total)} of ${total}`, total - done > 5 ? timeLeft(b.left) : ''].filter(Boolean).join(' · '));
        // enough for the first chapters: those can be studied while the rest is read
        if (!opts.onPart || making || total < 50 || total - done < 15 || (b.left ?? 1e9) < 40) return;
        const upTo = b.upTo, had = blank.indexOf(upTo) + 1;
        if (had < PARTS[part]) return;
        while (had >= PARTS[part]) part++;
        making = (async () => { const d = await assemble(upTo); if (d.units.length > 6) await opts.onPart!(d, had, total); })().catch((e) => { console.warn('the part so far could not be used', e); }).finally(() => { making = null; });
      };
      book = new reader.ScannedPages(doc, blank, { hash: opts.hash, signal: opts.signal, between: opts.between, onPage: show });
      await book.read();
      await making;
      throwIfAborted(opts.signal);
      opts.onProgress?.(0.98, 'Putting the pages together');
    }
    const whole = await assemble(doc.numPages);
    if (!whole.units.some((u) => u.blocks.length) && !blank.length) throw new CannotRead('No text was found in this PDF.', 'empty');
    return whole;
  } finally {
    await close().catch(() => undefined);
  }
}
