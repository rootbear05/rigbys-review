// Small pieces of a page: a symbol or a formula that stands in a sentence, exactly as it is printed. They are cut from the
// kept file as shapes without a colour of their own, so they take the colour of the text around them in every theme.
import { getDocument } from '@/database/repos/documents';
import type { Cut } from '@/utils/cuts';
import { drawSheet, type Sheet } from './draw';

/** A finished piece. The box may differ a little from the noted one: letters are never cut in half. All in tenths of a point. */
export interface Crop { url: string; x: number; y: number; w: number; h: number }

export const cropKey = (c: Cut) => `${c.doc}:${c.page}.${c.x}.${c.y}.${c.w}.${c.h}`;
const done = new Map<string, Crop>();
const asked = new Map<string, Promise<Crop>>();
/** a piece that was cut before, at once: no flicker when a page is shown again */
export const readyCrop = (c: Cut): Crop | null => done.get(cropKey(c)) ?? null;

export function cropOf(c: Cut): Promise<Crop> {
  const key = cropKey(c);
  const have = done.get(key);
  if (have) return Promise.resolve(have);
  let p = asked.get(key);
  if (!p) {
    p = (async () => {
      const doc = c.doc ? getDocument(c.doc) : null;
      if (!doc) throw new Error('The file of this formula is no longer there.');
      const crop = await cutOut(await drawSheet(doc, c.page), c);
      done.set(key, crop);
      if (done.size > 3000) { const [old, x] = done.entries().next().value!; done.delete(old); URL.revokeObjectURL(x.url); }
      return crop;
    })();
    asked.set(key, p);
    p.catch(() => undefined).finally(() => asked.delete(key));
  }
  return p;
}

/** from this darkness on a pixel is ink and not a shadow of the paper */
const INK = 120;
async function cutOut(sheet: Sheet, c: Cut): Promise<Crop> {
  const { canvas, k } = sheet;
  // a little more than the box, to see where its letters end
  const more = Math.round(c.size * 0.5 * k);
  const x0 = Math.max(0, Math.floor(c.x * k) - more), y0 = Math.max(0, Math.floor(c.y * k) - more);
  const x1 = Math.min(canvas.width, Math.ceil((c.x + c.w) * k) + more), y1 = Math.min(canvas.height, Math.ceil((c.y + c.h) * k) + more);
  const W = x1 - x0, H = y1 - y0;
  if (W < 2 || H < 2) throw new Error('This piece lies outside of its page.');
  const img = canvas.getContext('2d', { willReadFrequently: true })!.getImageData(x0, y0, W, H), d = img.data;
  const dark = new Uint8Array(W * H);
  for (let i = 0; i < dark.length; i++) dark[i] = 255 - Math.round(d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114);
  let left = Math.min(W - 1, Math.max(0, Math.round(c.x * k) - x0)), right = Math.min(W, left + Math.max(1, Math.round(c.w * k)));
  let top = Math.min(H - 1, Math.max(0, Math.round(c.y * k) - y0)), bottom = Math.min(H, top + Math.max(1, Math.round(c.h * k)));
  const column = (x: number) => { for (let y = top; y < bottom; y++) if (dark[y * W + x] > INK) return true; return false; };
  const row = (y: number) => { for (let x = left; x < right; x++) if (dark[y * W + x] > INK) return true; return false; };
  // a letter that sticks out is taken as a whole: up to the first empty column; without one the edge stays where it is
  const grow = (from: number, step: number, end: number, filled: (n: number) => boolean) => { let n = from; while (n !== end && filled(n)) n += step; return n === end ? from : n; };
  if (column(left)) left = grow(left, -1, -1, column) + 1; else { let n = left; while (n < right - 1 && !column(n)) n++; left = n < right - 1 ? n : left; }
  if (column(right - 1)) right = grow(right - 1, 1, W, column); else { let n = right; while (n > left + 1 && !column(n - 1)) n--; right = n > left + 1 ? n : right; }
  left = Math.max(0, Math.min(left, W - 1)); right = Math.max(left + 1, right);
  // the same above and below, but only a little: the next line of text is near
  const room = Math.round(c.size * 0.16 * k);
  if (row(top)) { let n = top; while (n > 0 && top - n < room && row(n)) n--; if (!row(n)) top = n + 1; }
  if (row(bottom - 1)) { let n = bottom - 1; while (n < H - 1 && n - bottom < room && row(n)) n++; if (!row(n)) bottom = n; }
  const w = right - left, h = bottom - top;
  const out = document.createElement('canvas');
  out.width = w; out.height = h;
  const g = out.getContext('2d')!, piece = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = dark[(y + top) * W + x + left];
    // grey paper disappears, thin strokes stay strong
    piece.data[(y * w + x) * 4 + 3] = v < 40 ? 0 : v > 205 ? 255 : Math.round(((v - 40) / 165) * 255);
  }
  g.putImageData(piece, 0, 0);
  const blob = await new Promise<Blob | null>((ok) => out.toBlob(ok, 'image/png'));
  out.width = 0;
  if (!blob) throw new Error('This formula could not be shown.');
  return { url: URL.createObjectURL(blob), x: (x0 + left) / k, y: (y0 + top) / k, w: w / k, h: h / k };
}
