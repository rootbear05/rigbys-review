// Reads the text inside pictures: photos of notes, screenshots, scanned pages. Everything runs on this
// device with the engine shipped in public/engines/ocr, so nothing is uploaded and no internet is needed.
import type { Block, FileKind, ParsedDoc, ReadOptions, Unit } from '../types';
import { CannotRead, throwIfAborted } from '../types';
import { canvasOf } from './paper';
import { readSheet } from './scanner';
import { scansToUnits } from './scanText';
import type { PageScan } from './scan';

/** One frame of any picture format as something that can be drawn. */
async function frames(bytes: Uint8Array, kind: FileKind): Promise<{ src: CanvasImageSource; w: number; h: number; done: () => void }[]> {
  if (kind === 'tiff') {
    const UTIF = (await import('utif2')) as any;
    const lib = UTIF.default ?? UTIF;
    const buf = bytes.slice().buffer;
    const ifds = lib.decode(buf) as any[];
    const out = [];
    for (const f of ifds) {
      lib.decodeImage(buf, f);
      if (!f.width || !f.height) continue;
      const [c, g] = canvasOf(f.width, f.height);
      g.putImageData(new ImageData(new Uint8ClampedArray(lib.toRGBA8(f)), f.width, f.height), 0, 0);
      out.push({ src: c, w: f.width, h: f.height, done: () => { c.width = 0; } });
    }
    return out;
  }
  if (kind === 'heic') {
    const make = ((await import('libheif-js/libheif-wasm/libheif-bundle.mjs')) as any).default;
    const lib = await make();
    const images = new lib.HeifDecoder().decode(bytes) as any[];
    const out = [];
    for (const im of images) {
      const w = im.get_width(), h = im.get_height();
      const [c, g] = canvasOf(w, h);
      const data = g.createImageData(w, h);
      await new Promise<void>((ok, no) => im.display(data, (r: unknown) => (r ? ok() : no(new Error('photo could not be decoded')))));
      g.putImageData(data, 0, 0);
      out.push({ src: c, w, h, done: () => { c.width = 0; } });
    }
    return out;
  }
  const blob = new Blob([bytes as BlobPart], kind === 'svg' ? { type: 'image/svg+xml' } : undefined);
  if (kind === 'svg') {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    await new Promise<void>((ok, no) => { img.onload = () => ok(); img.onerror = () => no(new Error('drawing could not be shown')); img.src = url; });
    const w = img.naturalWidth || 1200, h = img.naturalHeight || 900;
    return [{ src: img, w, h, done: () => URL.revokeObjectURL(url) }];
  }
  const bmp = await createImageBitmap(blob);
  return [{ src: bmp, w: bmp.width, h: bmp.height, done: () => bmp.close() }];
}

/** A picture as a canvas, for showing formats the browser cannot open by itself (HEIC, TIFF). */
export async function pictureToCanvases(bytes: Uint8Array, kind: FileKind): Promise<HTMLCanvasElement[]> {
  const list = await frames(bytes, kind);
  return list.map((f) => { const [c, g] = canvasOf(f.w, f.h); g.drawImage(f.src, 0, 0); f.done(); return c; });
}

/** A picture as a page: its longer side is as long as a sheet of paper (842 points). */
export const pictureSize = (w: number, h: number): { pw: number; ph: number } => { const k = 842 / Math.max(w, h); return { pw: w * k, ph: h * k }; };
async function readPicture(src: CanvasImageSource, w: number, h: number, page: number): Promise<PageScan> {
  // big photos are made smaller first, small ones are drawn larger while they are cleaned
  const k = Math.min(1, 2600 / Math.max(w, h));
  const [c, g] = canvasOf(w * k, h * k);
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, c.width, c.height);
  try { return await readSheet(c, { page, ...pictureSize(w, h) }, [90, 270, 180], true); } finally { c.width = 0; }
}

/** Text of a picture that is part of another file. */
export async function ocrImage(bytes: Uint8Array, name: string): Promise<Block[]> {
  const ext = name.toLowerCase().split('.').pop() ?? '';
  const [f] = await frames(bytes, /^tiff?$/.test(ext) ? 'tiff' : 'image');
  if (!f || f.w < 120 || f.h < 60) return [];
  try { return scansToUnits([await readPicture(f.src, f.w, f.h, 1)], { cuts: false }).get(1)?.blocks ?? []; } finally { f.done(); }
}

export async function readImage(bytes: Uint8Array, kind: FileKind, opts: ReadOptions = {}): Promise<ParsedDoc> {
  opts.onProgress?.(0.05, 'Opening the picture');
  let list: Awaited<ReturnType<typeof frames>>;
  try { list = await frames(bytes, kind); } catch { throw new CannotRead('This picture could not be opened. Save it as JPG or PNG and try again.', 'damaged'); }
  const scans: PageScan[] = [];
  for (const [i, f] of list.entries()) {
    throwIfAborted(opts.signal);
    opts.onProgress?.(0.15 + (0.8 * i) / list.length, list.length > 1 ? `Reading page ${i + 1} of ${list.length}` : 'Reading the text in the picture');
    scans.push(await readPicture(f.src, f.w, f.h, i + 1));
    f.done();
  }
  if (!scans.length) throw new CannotRead('This picture could not be opened. Save it as JPG or PNG and try again.', 'damaged');
  const read = scansToUnits(scans, { cuts: true });
  const units: Unit[] = scans.map((s): Unit => { const blocks = read.get(s.page)?.blocks ?? []; return { n: s.page, blocks, ocr: true, pics: [{ ref: `page:${s.page}`, after: blocks.length }] }; });
  const good = units.filter((u) => u.blocks.length).length;
  const warnings = [good === units.length ? 'The text was read from a picture, so check for small mistakes.' : good ? `${units.length - good} of ${units.length} pages could not be read (handwriting or a drawing), so they are only shown as pictures.` : 'No readable text was found, so this is only kept as a picture. A straight, sharp photo of printed text works best.'];
  return { title: null, unitName: 'page', units, warnings };
}
