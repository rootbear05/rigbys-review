// Draws pages and pictures of the student's own files from the kept original. One file is open at a time and is
// closed again after a quiet minute.
import type { DocumentRow } from '@/types';
import { getDocument } from '@/database/repos/documents';
import { loadOriginal } from '@/services/originals';
import { detectFile } from '@/features/importer/detect';
import type { ZipFile } from '@/features/importer/zip';
import { promptDialog } from '@/components/ui';
import { readRef } from '@/utils/cuts';

type Pdf = Awaited<ReturnType<typeof import('@/features/importer/readers/pdf')['openPdf']>>;
interface Opened { key: string; bytes: Uint8Array; kind: string; pdf?: Pdf; zip?: ZipFile; pictures?: string[]; frames?: HTMLCanvasElement[] }

export class NotThere extends Error { constructor() { super('The file itself is no longer there, so its pages cannot be shown. Add it again to see them; your reviewer stays as it is.'); } }

const passwords = new Map<number, string>();
let current: { key: string; file: Promise<Opened> } | null = null;
let idle: ReturnType<typeof setTimeout> | null = null;

function closeSoon() {
  if (idle) clearTimeout(idle);
  idle = setTimeout(() => { const c = current; current = null; void c?.file.then((f) => f.pdf?.close()).catch(() => undefined); for (const [k, s] of sheets) { sheets.delete(k); void s.then((x) => { x.canvas.width = 0; }, () => undefined); } }, 60_000);
}
const keyOf = (d: DocumentRow) => `${d.id}:${d.hash}`;

function open(doc: DocumentRow): Promise<Opened> {
  closeSoon();
  const key = keyOf(doc);
  if (current?.key === key) return current.file;
  void current?.file.then((f) => f.pdf?.close()).catch(() => undefined);
  const file = (async (): Promise<Opened> => {
    const bytes = await loadOriginal(doc);
    if (!bytes) throw new NotThere();
    const type = await detectFile(doc.name, bytes);
    const out: Opened = { key, bytes, kind: type.kind };
    const pdf = async (b: Uint8Array) => (await import('@/features/importer/readers/pdf')).openPdf(b, async (reason) => {
      const known = passwords.get(doc.id);
      if (known !== undefined && reason === 'needed') return known;
      const p = await promptDialog('This file has a password', reason === 'wrong' ? 'That password did not work. Try again:' : `Password for “${doc.name}”:`, '', { okLabel: 'Open', secret: true });
      if (p) passwords.set(doc.id, p);
      return p;
    });
    if (type.kind === 'pdf') out.pdf = await pdf(bytes);
    else if (['zip', 'docx', 'pptx', 'odt', 'odp', 'epub', 'pages', 'keynote', 'xps'].includes(type.kind)) {
      const { openZip } = await import('@/features/importer/zip');
      out.zip = await openZip(bytes);
      const preview = type.kind === 'pages' || type.kind === 'keynote' ? out.zip.names.find((n) => /preview\.pdf$/i.test(n)) : undefined;
      if (preview) out.pdf = await pdf((await out.zip.bytes(preview))!);
      if (type.kind === 'zip') out.pictures = out.zip.names.filter((n) => /\.(png|jpe?g|jfif|webp|heic|heif|tiff?|bmp|gif|avif)$/i.test(n)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    } else if (['image', 'heic', 'tiff', 'svg'].includes(type.kind)) out.frames = await (await import('@/features/importer/readers/image')).pictureToCanvases(bytes, type.kind);
    return out;
  })();
  current = { key, file };
  file.catch(() => { if (current?.key === key) current = null; });
  return file;
}

/** pages of this kind of file look like something; of others only the text can be shown */
export const hasLooks = (d: Pick<DocumentRow, 'ext' | 'meta'>): boolean => /^(pdf|png|jpe?g|jfif|gif|webp|bmp|avif|heic|heif|tiff?|svg|pages|key)$/i.test(d.ext) || /"label":"Photos"/.test(d.meta);

function fit(src: HTMLCanvasElement | ImageBitmap, width: number): HTMLCanvasElement {
  const k = Math.min(1, width / src.width);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(src.width * k)); c.height = Math.max(1, Math.round(src.height * k));
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, c.width, c.height);
  return c;
}
async function picture(bytes: Uint8Array, name: string, width: number): Promise<HTMLCanvasElement> {
  const { kind } = await detectFile(name, bytes);
  const [c] = await (await import('@/features/importer/readers/image')).pictureToCanvases(bytes, kind);
  if (!c) throw new Error('This picture could not be shown.');
  return fit(c, width);
}

// ---------- one page, sharp enough to cut pieces out of it ----------
/** k: pixels for a tenth of a point */
export interface Sheet { canvas: HTMLCanvasElement; k: number }
const sheets = new Map<string, Promise<Sheet>>();
/** one page after the other: drawing several at once is slower and needs a lot of memory */
let line: Promise<unknown> = Promise.resolve();
export function drawSheet(doc: DocumentRow, page: number): Promise<Sheet> {
  const key = `${keyOf(doc)}|${page}`;
  let s = sheets.get(key);
  if (s) { sheets.delete(key); sheets.set(key, s); closeSoon(); return s; }
  s = line.then(async (): Promise<Sheet> => {
    const f = await open(doc);
    let wide: number;
    if (f.pdf) wide = (await f.pdf.doc.getPage(Math.min(page, f.pdf.doc.numPages))).getViewport({ scale: 1 }).width;
    else {
      const src = f.frames?.[page - 1];
      const { pictureSize } = await import('@/features/importer/readers/image');
      wide = src ? pictureSize(src.width, src.height).pw : 595;
    }
    const canvas = await drawRef(doc, `page:${page}`, Math.min(2600, wide * 3), true);
    // a photo in a folder of photos: its size is known now
    if (f.pictures) wide = (await import('@/features/importer/readers/image')).pictureSize(canvas.width, canvas.height).pw;
    return { canvas, k: canvas.width / wide / 10 };
  });
  line = s.catch(() => undefined);
  sheets.set(key, s);
  s.catch(() => sheets.delete(key));
  if (sheets.size > 3) { const [old, x] = sheets.entries().next().value!; sheets.delete(old); void x.then((y) => setTimeout(() => { y.canvas.width = 0; }, 4000), () => undefined); }
  return s;
}

/** ref: "page:12", "page:12@604,1094,3000,420,152" (a piece of it) or "zip:word/media/image1.png"; width in real pixels */
export async function drawRef(doc: DocumentRow, ref: string, width: number, /** its pixels are looked at many times */ toRead = false): Promise<HTMLCanvasElement> {
  const at = readRef(ref);
  if (at) {
    const { canvas, k } = await drawSheet(doc, at.page);
    const c = document.createElement('canvas');
    const x = Math.max(0, Math.round(at.x * k)), y = Math.max(0, Math.round(at.y * k));
    const w = Math.min(canvas.width - x, Math.round(at.w * k)), h = Math.min(canvas.height - y, Math.round(at.h * k));
    if (w < 2 || h < 2) throw new Error('This picture lies outside of its page.');
    c.width = w; c.height = h;
    c.getContext('2d')!.drawImage(canvas, x, y, w, h, 0, 0, w, h);
    return fit(c, width);
  }
  const f = await open(doc);
  closeSoon();
  if (ref.startsWith('zip:')) {
    const b = await f.zip?.bytes(ref.slice(4));
    if (!b) throw new Error('This picture is no longer in the file.');
    return picture(b, ref, width);
  }
  const n = Math.max(1, Number(ref.replace(/^page:/, '')) || 1);
  if (f.pdf) {
    const page = await f.pdf.doc.getPage(Math.min(n, f.pdf.doc.numPages));
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(6, width / base.width) });
    const c = document.createElement('canvas');
    c.width = Math.round(viewport.width); c.height = Math.round(viewport.height);
    const g = c.getContext('2d', { willReadFrequently: toRead })!;
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    await page.render({ canvas: c, canvasContext: g, viewport } as any).promise;
    return c;
  }
  if (f.pictures?.length) { const name = f.pictures[Math.min(n, f.pictures.length) - 1]; return picture((await f.zip!.bytes(name))!, name, width); }
  if (f.frames?.length) return fit(f.frames[Math.min(n, f.frames.length) - 1], width);
  throw new Error('Pages of this kind of file cannot be shown here.');
}

// ---------- pictures for lessons ----------
const urls = new Map<string, Promise<string>>();
/** A picture for an <img>; the last ones are kept so scrolling back is instant. */
export function refUrl(documentId: number, ref: string, width: number): Promise<string> {
  const doc = getDocument(documentId);
  if (!doc) return Promise.reject(new NotThere());
  const key = `${keyOf(doc)}|${ref}|${width}`;
  let url = urls.get(key);
  if (url) { urls.delete(key); urls.set(key, url); return url; }
  url = (async () => {
    const c = await drawRef(doc, ref, width);
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/webp', 0.9));
    if (!blob) throw new Error('This picture could not be shown.');
    return URL.createObjectURL(blob);
  })();
  urls.set(key, url);
  url.catch(() => urls.delete(key));
  if (urls.size > 60) { const [old, u] = urls.entries().next().value!; urls.delete(old); void u.then((x) => URL.revokeObjectURL(x), () => undefined); }
  return url;
}
/** "doc:12#page:3" → what to draw */
export function parseSrc(src: string): { documentId: number; ref: string } | null {
  const m = /^doc:(\d+)#((?:page|zip):.+)$/.exec(src);
  return m ? { documentId: Number(m[1]), ref: m[2] } : null;
}
