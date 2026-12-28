// Pictures worth showing in a lesson: diagrams on a page, in a slide or in a document. Only where they are
// is noted here; the picture itself is taken from the stored original when it is shown.
import type { Pic, Unit } from './types';

/** Formats every browser can show. */
export const SHOWN = /\.(png|jpe?g|jfif|gif|webp|bmp|svg)$/i;

export interface FoundPic extends Pic { unit: number }

/** Leaves out logos and backgrounds (the same picture on many pages) and keeps at most a few per page. */
export function addPics(units: Unit[], found: FoundPic[], perUnit = 3): Unit[] {
  const pages = new Map<string, Set<number>>();
  for (const p of found) pages.set(p.ref, (pages.get(p.ref) ?? new Set()).add(p.unit));
  const often = Math.max(2, units.length * 0.2);
  for (const u of units) {
    const seen = new Set<string>();
    const mine = found.filter((p) => p.unit === u.n && (pages.get(p.ref)?.size ?? 0) <= often && !seen.has(p.ref) && seen.add(p.ref)).slice(0, perUnit);
    if (mine.length) u.pics = [...(u.pics ?? []), ...mine.map(({ ref, after, alt }) => ({ ref, after, ...(alt ? { alt } : {}) }))];
  }
  return units;
}

/** Pictures and drawn curves of a PDF page, from its drawing commands. */
export function drawingsOf(ops: { fnArray: number[]; argsArray: any[] }, OPS: Record<string, number>, area: number): { images: { key: string; share: number }[]; curves: number } {
  const images: { key: string; share: number }[] = [];
  let curves = 0;
  let m = [1, 0, 0, 1];
  const stack: number[][] = [];
  const by = (t: number[]) => { m = [m[0] * t[0] + m[2] * t[1], m[1] * t[0] + m[3] * t[1], m[0] * t[2] + m[2] * t[3], m[1] * t[2] + m[3] * t[3]]; };
  for (let i = 0; i < ops.fnArray.length; i++) {
    const op = ops.fnArray[i], a = ops.argsArray[i];
    if (op === OPS.save) stack.push(m);
    else if (op === OPS.restore) m = stack.pop() ?? [1, 0, 0, 1];
    else if (op === OPS.transform) by(a);
    else if (op === OPS.paintFormXObjectBegin) { stack.push(m); if (a?.[0]) by(a[0]); } else if (op === OPS.paintFormXObjectEnd) m = stack.pop() ?? m;
    else if (op === OPS.paintImageXObject || op === OPS.paintInlineImageXObject || op === OPS.paintImageXObjectRepeat) images.push({ key: `${a?.[1] ?? a?.[0]?.width ?? ''}x${a?.[2] ?? a?.[0]?.height ?? ''}`, share: Math.abs(m[0] * m[3] - m[1] * m[2]) / area });
    else if (op === OPS.constructPath && a?.[0] !== OPS.endPath) { const d = a?.[1]?.[0] as ArrayLike<number> | undefined; if (d) for (let k = 0; k < d.length;) { const c = d[k++]; if (c === 2) { curves++; break; } k += c === 0 || c === 1 ? 2 : c === 3 ? 4 : 0; } }
  }
  return { images, curves };
}
