// Equations inside PDFs are only letters scattered above and below drawn lines. This puts them back
// together with the help of those lines: fraction bars, root signs, tall brackets, and limits under "lim" or "∑".
import { frac, root } from './mathText';
import { clean, toSub, toSuper } from './textKit';
import type { Piece } from './layout';

export interface Box { x0: number; x1: number; y0: number; y1: number }
export interface Shapes { bars: Box[]; roots: Box[]; pairs: (Box & { open: string; shut: string })[] }

/** A piece that may already be a finished fraction or root: low and high are its outer baselines. */
interface Part extends Piece { low: number; high: number; order: number }

const mid = (p: { x: number; w: number }) => p.x + p.w / 2;

/** Pieces of one row (powers included) as text. */
function rowText(parts: Part[]): string {
  const sorted = [...parts].sort((a, b) => a.x - b.x);
  // the row is written in the biggest letters; powers and small numbers hang on it
  const big = Math.max(...sorted.map((q) => q.size));
  const by = new Map<number, { n: number; y: number; size: number }>();
  for (const q of sorted) { if (q.size < big * 0.9) continue; const k = Math.round(q.y); const e = by.get(k) ?? { n: 0, y: q.y, size: q.size }; e.n += q.str.trim().length; by.set(k, e); }
  const main = [...by.values()].sort((a, b) => b.n - a.n)[0];
  let out = '', end = sorted[0]?.x ?? 0;
  for (const q of sorted) {
    let s = q.str;
    const small = q.size < main.size * 0.86;
    if (small && q.y - main.y > main.size * 0.12) s = toSuper(s); else if (small && main.y - q.y > main.size * 0.06) s = toSub(s);
    if (out && q.x - end > main.size * 0.14 && !/\s$/.test(out) && !/^\s/.test(s)) out += ' ';
    out += s;
    end = Math.max(end, q.x + q.w);
  }
  return clean(out);
}

/** No big hole between the pieces: words of different table cells do not belong together. */
function tight(parts: Part[]): boolean {
  const s = [...parts].sort((a, b) => a.x - b.x);
  let end = s[0].x + s[0].w;
  for (const q of s.slice(1)) { if (q.x - end > q.size * 1.6) return false; end = Math.max(end, q.x + q.w); }
  return true;
}

export function stackMath(pieces: Piece[], shapes: Shapes): Piece[] {
  let list: Part[] = pieces.map((p, order) => ({ ...p, low: p.y, high: p.y, order }));
  const solid = () => list.filter((p) => p.str.trim());
  /** Puts one finished piece where its parts were; the blanks that kept the place of the drawn sign go too. */
  const replace = (used: Part[], made: Part, box?: Box) => {
    const drop = new Set(used);
    const em = made.size * 0.7;
    if (box) for (const p of list) if (!p.str.trim() && Math.abs(p.y - made.y) < made.size && p.x > box.x0 - em && p.x + p.w < box.x1 + em) drop.add(p);
    const at = Math.min(...used.map((u) => list.indexOf(u)));
    list = [...list.slice(0, at).filter((p) => !drop.has(p)), made, ...list.slice(at).filter((p) => !drop.has(p))];
  };

  // from the inside out: small bars and roots first
  const jobs = [
    ...shapes.bars.map((b) => ({ kind: 'bar' as const, b })),
    ...shapes.roots.map((b) => ({ kind: 'root' as const, b })),
    ...shapes.pairs.map((b) => ({ kind: 'pair' as const, b: b as Box, marks: b })),
  ].sort((a, b) => (a.b.x1 - a.b.x0) - (b.b.x1 - b.b.x0) || (a.kind === 'root' ? -1 : 1));
  const done: Box[] = [];
  const waiting: typeof jobs = [];

  /** Text such as "x − 5x" can start inside a drawn sign and run on after it: cut it at the edge. */
  const cutAt = (b: Box) => {
    for (const edge of [b.x0, b.x1]) {
      list = list.flatMap((p) => {
        const t = p.str;
        if (t.trim().length < 3 || p.y < b.y0 - p.size * 0.4 || p.y > b.y1 || edge < p.x + p.size * 0.3 || edge > p.x + p.w - p.size * 0.3) return [p];
        const guess = ((edge - p.x) / p.w) * t.length;
        let k = Math.round(guess);
        for (let d = 0; d <= 3; d++) { const hit = [Math.round(guess) - d, Math.round(guess) + d].find((i) => i > 0 && i < t.length && t[i] === ' '); if (hit) { k = hit; break; } }
        if (k <= 0 || k >= t.length) return [p];
        const left = t.slice(0, k), right = t.slice(k).trimStart();
        if (!left.trim() || !right.trim()) return [p];
        return edge === b.x0
          ? [{ ...p, str: left, w: Math.min((p.w * k) / t.length, edge - p.x) }, { ...p, str: right, x: edge + p.size * 0.2, w: p.x + p.w - edge - p.size * 0.2 }]
          : [{ ...p, str: left.trimEnd(), w: edge - p.x - p.size * 0.2 }, { ...p, str: right, x: edge + p.size * 0.2, w: p.x + p.w - edge - p.size * 0.2 }];
      });
    }
  };

  const doRoot = (b: Box): boolean => {
    const inside = solid().filter((p) => mid(p) > b.x0 && mid(p) < b.x1 && p.x > b.x0 - p.size * 0.2 && p.x + p.w < b.x1 + p.size * 0.5 && p.low > b.y0 - p.size * 0.35 && p.high < b.y1);
    if (!inside.length || !tight(inside)) return false;
    // a small number in the crook of the sign is the index: ³√
    const base = Math.max(...inside.map((p) => p.size));
    const index = inside.filter((p) => p.size < base * 0.75 && p.x < b.x0 + base * 0.45 && inside.some((q) => q !== p && q.x > p.x + p.w - 1));
    const rest = inside.filter((p) => !index.includes(p));
    if (!rest.length) return false;
    const main = rest.reduce((a, p) => (p.size > a.size ? p : a), rest[0]);
    replace(inside, { ...main, str: root(rowText(rest), index.map((p) => p.str.trim()).join('')), x: b.x0, w: b.x1 - b.x0, low: Math.min(...rest.map((p) => p.low)), high: Math.max(...rest.map((p) => p.high)) }, b);
    return true;
  };

  const doPair = (b: Box, open: string, shut: string): boolean => {
    const inside = solid().filter((p) => mid(p) > b.x0 && mid(p) < b.x1 && p.low > b.y0 - p.size * 0.4 && p.high < b.y1 + p.size * 0.1);
    if (!inside.length || !tight(inside)) return false;
    const main = inside.reduce((a, p) => (p.size > a.size || (p.size === a.size && p.str.length > a.str.length) ? p : a), inside[0]);
    // rows of a matrix or a system of equations stay as they are
    if (inside.some((p) => p.size > main.size * 0.86 && Math.abs(p.y - main.y) > main.size * 0.45)) return false;
    replace(inside, { ...main, str: `${open}${rowText(inside)}${shut}`, x: b.x0, w: b.x1 - b.x0, low: Math.min(...inside.map((p) => p.low)), high: Math.max(...inside.map((p) => p.high)) }, b);
    return true;
  };

  const doBar = (b: Box): boolean => {
    const w = b.x1 - b.x0;
    const all = solid();
    const over = (p: Part) => Math.min(p.x + p.w, b.x1) - Math.max(p.x, b.x0) > Math.min(p.w, w) * 0.3;
    const nextTo = (ps: Part[], far: (p: Part) => number) => { const least = Math.min(...ps.map(far)); const near = ps.find((p) => far(p) === least)!; return ps.filter((p) => far(p) <= least + near.size * 0.7); };
    const top = nextTo(all.filter((p) => over(p) && p.low - b.y1 > -p.size * 0.06 && p.low - b.y1 < p.size * 0.8), (p) => p.low - b.y1);
    const bottom = nextTo(all.filter((p) => over(p) && b.y0 - p.high > p.size * 0.42 && b.y0 - p.high < p.size * 1.5), (p) => b.y0 - p.high);
    if (!top.length || !bottom.length) return false;
    // powers over the top row
    for (const p of all) if (over(p) && !top.includes(p) && p.size < top[0].size * 0.86 && p.low - b.y1 > 0 && p.low - b.y1 < top[0].size * 1.3) top.push(p);
    const size = Math.max(...top.map((p) => p.size), ...bottom.map((p) => p.size));
    const fits = (p: Part) => p.x > b.x0 - size * 0.55 && p.x + p.w - (/\s$/.test(p.str) ? size * 0.3 : 0) < b.x1 + size * 0.55;
    if (![...top, ...bottom].every(fits)) return false;
    if (!tight(top) || !tight(bottom)) return false;
    const width = (ps: Part[]) => Math.max(...ps.map((p) => p.x + p.w)) - Math.min(...ps.map((p) => p.x));
    if (w > Math.max(width(top), width(bottom)) + size * 1.5) return false;
    // a real fraction stands in a line of text or beside another fraction
    const used = new Set([...top, ...bottom]);
    const y = (b.y0 + b.y1) / 2;
    let side: Part | null = null, power: Part | null = null, best = Infinity;
    for (const p of all) {
      if (used.has(p)) continue;
      // a small fraction high up behind a letter is a power: x²ᐟ⁵
      if (p.size > size * 1.3 && y - p.y > p.size * 0.4 && y - p.y < p.size * 1.05 && Math.abs(b.x0 - (p.x + p.w)) < p.size * 0.35) power = p;
      if (p.y > b.y1 + p.size * 0.02 || p.y < y - p.size * 0.62) continue;
      const gap = p.x >= b.x1 - p.size * 0.35 ? p.x - b.x1 : p.x + p.w <= b.x0 + p.size * 0.35 ? b.x0 - (p.x + p.w) : Infinity;
      if (gap < p.size * 3.4 && gap < best) { best = gap; side = p; }
    }
    const beside = done.some((d) => Math.abs((d.y0 + d.y1) / 2 - y) < size * 0.25 && Math.min(Math.abs(d.x0 - b.x1), Math.abs(b.x0 - d.x1)) < size * 3.4);
    const within = jobs.some((j) => j.b !== b && j.b.x0 <= b.x0 + 1 && j.b.x1 >= b.x1 - 1 && Math.abs((j.b.y0 + j.b.y1) / 2 - y) < size * 2.6 && Math.abs((j.b.y0 + j.b.y1) / 2 - y) > size * 0.3);
    if (power) {
      done.push(b);
      replace([...top, ...bottom], { ...top[0], str: `${rowText(top)}/${rowText(bottom)}`, x: b.x0, w, y: y - size * 0.28, size: Math.min(size, (power as Part).size * 0.75), low: y - size * 0.28, high: y - size * 0.28 }, b);
      return true;
    }
    if (!side && !beside && !within) return false;
    const main = side?.size && side.size > size * 0.9 ? side.size : size;
    const base = side ? side.y : y - main * 0.28;
    done.push(b);
    replace([...top, ...bottom], {
      str: ` ${frac(rowText(top), rowText(bottom))} `, x: Math.min(b.x0, ...top.map((p) => p.x), ...bottom.map((p) => p.x)), y: base, w, size: main, bold: side?.bold ?? false,
      low: Math.min(...bottom.map((p) => p.low)), high: Math.max(...top.map((p) => p.high)), order: Math.min(...top.map((p) => p.order)),
    }, b);
    return true;
  };

  const run = (j: (typeof jobs)[number]) => (j.kind === 'root' ? doRoot(j.b) : j.kind === 'pair' ? doPair(j.b, j.marks.open, j.marks.shut) : doBar(j.b));
  for (const b of [...shapes.pairs, ...shapes.roots]) cutAt(b);
  // "³⁄₂" with a slanted line, which some files store as the letter Τ
  for (const p of solid()) {
    if (!/^[Τ⁄∕]$/.test(p.str.trim())) continue;
    const up = solid().find((q) => q !== p && /^[\dA-Za-z]{1,3}$/.test(q.str.trim()) && q.size < p.size * 1.05 && q.y > p.y + p.size * 0.1 && Math.abs(q.x + q.str.trim().length * q.size * 0.5 - p.x) < p.size * 0.7);
    const down = solid().find((q) => q !== p && q !== up && /^[\dA-Za-z]{1,3}$/.test(q.str.trim()) && q.size < p.size * 1.05 && q.y < p.y - p.size * 0.1 && Math.abs(q.x - (p.x + p.w)) < p.size * 0.7);
    if (up && down) replace([up, p, down], { ...p, str: `${up.str.trim()}/${down.str.trim()}`, x: up.x, w: down.x + down.w - up.x });
  }
  for (const j of jobs) if (!run(j)) waiting.push(j);
  // some only make sense once their neighbours are finished
  for (let round = 0; round < 3 && waiting.length; round++) {
    const again = waiting.splice(0);
    let moved = false;
    for (const j of again) { if (run(j)) moved = true; else waiting.push(j); }
    if (!moved) break;
  }

  // "lim" with "x→0" under it, "∑" with its limits
  for (const p of solid()) {
    const t = p.str.trim();
    const big = /[∑∏]$/.test(t);
    if (!big && !/(^|[^\p{L}])(lim|max|min)$/u.test(t)) continue;
    const width = big ? p.size : p.size * 1.6;
    const centre = p.x + p.w - (/\s$/.test(p.str) ? p.size * 0.25 : 0) - (big ? p.size * 0.35 : p.size * 0.7);
    const near = (q: Part) => q !== p && q.size < p.size * 0.86 && mid(q) > centre - width * 1.1 && mid(q) < centre + width * 1.1;
    const below = solid().filter((q) => near(q) && p.y - q.y > p.size * 0.3 && p.y - q.y < p.size * (big ? 1.9 : 1.35));
    const above = big ? solid().filter((q) => near(q) && q.y - p.y > p.size * 0.6 && q.y - p.y < p.size * 1.9) : [];
    if (!below.length || !tight(below)) continue;
    const under = rowText(below);
    if (!under || (!big && !/→|∈|≤|≥|->/.test(under))) continue;
    const str = big ? `${t}${toSub(under)}${above.length ? toSuper(rowText(above)) : ''}` : `${p.str.trimEnd()}(${under.replace(/\s+/g, '')})`;
    replace([p, ...below, ...above], { ...p, str: `${str} ` });
  }
  return list.map(({ low: _l, high: _h, order: _o, ...p }) => p);
}

// ---------------- the drawn lines ----------------
type Matrix = [number, number, number, number, number, number];
const times = (a: Matrix, b: Matrix): Matrix => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];

/** Fraction bars (short thin lines) and root signs among everything a PDF page draws. */
export function shapesOf(ops: { fnArray: number[]; argsArray: any[] }, OPS: Record<string, number>, origin: [number, number]): Shapes {
  const out: Shapes = { bars: [], roots: [], pairs: [] };
  let m: Matrix = [1, 0, 0, 1, 0, 0];
  const stack: Matrix[] = [];
  for (let i = 0; i < ops.fnArray.length; i++) {
    const op = ops.fnArray[i], a = ops.argsArray[i];
    if (op === OPS.save) stack.push(m);
    else if (op === OPS.restore) m = stack.pop() ?? [1, 0, 0, 1, 0, 0];
    else if (op === OPS.transform) m = times(m, a as Matrix);
    else if (op === OPS.paintFormXObjectBegin) { stack.push(m); if (a?.[0]) m = times(m, a[0] as Matrix); } else if (op === OPS.paintFormXObjectEnd) m = stack.pop() ?? m;
    else if (op === OPS.constructPath && a?.[0] !== OPS.endPath && a?.[2]) {
      const [x0, y0, x1, y1] = a[2] as number[];
      const at = (x: number, y: number) => [m[0] * x + m[2] * y + m[4] - origin[0], m[1] * x + m[3] * y + m[5] - origin[1]];
      const [ax, ay] = at(x0, y0), [bx, by] = at(x1, y1);
      const b: Box = { x0: Math.min(ax, bx), x1: Math.max(ax, bx), y0: Math.min(ay, by), y1: Math.max(ay, by) };
      const w = b.x1 - b.x0, h = b.y1 - b.y0;
      if (w > 3 && w < 420 && h < 2.2 && w > h * 2.5) { out.bars.push(b); continue; }
      const data = a[1]?.[0] as ArrayLike<number> | undefined;
      if (!data || data.length < 18 || data.length > 420 || h < 7 || h > 130 || w < 7 || w > 460) continue;
      const subs: number[][][] = [];
      let straight = true;
      for (let k = 0; k < data.length;) {
        const c = data[k++];
        if (c === 0) subs.push([]);
        const now = subs[subs.length - 1];
        const size = c === 0 || c === 1 ? 2 : c === 2 ? 6 : c === 3 ? 4 : 0;
        if (size > 2) straight = false;
        for (let q = 0; q < size; q += 2) now?.push(at(data[k + q], data[k + q + 1]));
        k += size;
      }
      const parts = subs.filter((p) => p.length > 2);
      if (parts.length === 2) {
        // "( )" "[ ]" "| |": two narrow halves, one at each end
        const [p, q] = parts.map((pt) => ({ x0: Math.min(...pt.map((v) => v[0])), x1: Math.max(...pt.map((v) => v[0])), y0: Math.min(...pt.map((v) => v[1])), y1: Math.max(...pt.map((v) => v[1])), n: pt.length })).sort((c, d) => c.x0 - d.x0);
        const narrow = (v: typeof p) => v.x1 - v.x0 < h * 0.45 && v.x1 - v.x0 < 14 && v.y1 - v.y0 > h * 0.85;
        if (narrow(p) && narrow(q) && q.x0 - p.x1 > 1.5 && w < 460) { const [open, shut] = !straight ? ['(', ')'] : p.n >= 7 ? ['[', ']'] : ['|', '|']; out.pairs.push({ ...b, open, shut }); }
        continue;
      }
      const pts = parts[0] ?? [];
      if (!straight || parts.length !== 1 || pts.length < 6 || data.length > 160) continue;
      // a root sign is a thin bent line: it covers very little of the box around it, and touches the box's top right corner
      let area = 0;
      for (let k = 0; k < pts.length; k++) { const p = pts[k], q = pts[(k + 1) % pts.length]; area += p[0] * q[1] - q[0] * p[1]; }
      if (Math.abs(area / 2) > w * h * 0.34) continue;
      const corner = pts.some((p) => b.x1 - p[0] < 1 && b.y1 - p[1] < 2.2);
      const tip = pts.some((p) => p[1] - b.y0 < 1 && p[0] - b.x0 < Math.min(w * 0.75, h * 0.9));
      const flat = pts.some((p) => b.y1 - p[1] < 0.6 && b.x1 - p[0] > w * 0.15);
      if (corner && tip && flat) out.roots.push(b);
    }
  }
  return out;
}
