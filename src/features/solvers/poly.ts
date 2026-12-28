// Tiny exact multivariate polynomial engine used by the increment (three-step) method
// so that expansions like f(x+Δx) and the division by Δx are shown exactly.
import type { MathNode } from 'mathjs';

export type Mono = Record<string, number>;          // variable -> power
export type Poly = Map<string, { c: number; m: Mono }>;

const keyOf = (m: Mono) => Object.keys(m).filter((k) => m[k]).sort().map((k) => `${k}^${m[k]}`).join('*');

function add(p: Poly, c: number, m: Mono) {
  const k = keyOf(m);
  const cur = p.get(k);
  const nc = (cur?.c ?? 0) + c;
  if (Math.abs(nc) < 1e-12) p.delete(k);
  else p.set(k, { c: nc, m: cur?.m ?? Object.fromEntries(Object.entries(m).filter(([, e]) => e)) });
}

export const constPoly = (c: number): Poly => { const p: Poly = new Map(); if (c) add(p, c, {}); return p; };
export const varPoly = (v: string): Poly => { const p: Poly = new Map(); add(p, 1, { [v]: 1 }); return p; };

export function plus(a: Poly, b: Poly, sign = 1): Poly {
  const p: Poly = new Map();
  a.forEach((t) => add(p, t.c, t.m));
  b.forEach((t) => add(p, sign * t.c, t.m));
  return p;
}

export function times(a: Poly, b: Poly): Poly {
  const p: Poly = new Map();
  a.forEach((x) => b.forEach((y) => {
    const m: Mono = { ...x.m };
    for (const [k, e] of Object.entries(y.m)) m[k] = (m[k] ?? 0) + e;
    add(p, x.c * y.c, m);
  }));
  return p;
}

export function pow(a: Poly, n: number): Poly {
  let r = constPoly(1);
  for (let i = 0; i < n; i++) r = times(r, a);
  return r;
}

export function scale(a: Poly, k: number): Poly {
  const p: Poly = new Map();
  a.forEach((t) => add(p, t.c * k, t.m));
  return p;
}

/** Convert a math.js tree into a polynomial; returns null if it is not a polynomial. */
export function toPoly(node: MathNode): Poly | null {
  const n: any = node;
  switch (n.type) {
    case 'ConstantNode': return typeof n.value === 'number' ? constPoly(n.value) : null;
    case 'SymbolNode': return n.name === 'pi' || n.name === 'e' ? null : varPoly(n.name);
    case 'ParenthesisNode': return toPoly(n.content);
    case 'OperatorNode': {
      const [a, b] = n.args;
      if (n.fn === 'unaryMinus') { const p = toPoly(a); return p && scale(p, -1); }
      if (n.fn === 'unaryPlus') return toPoly(a);
      const pa = toPoly(a);
      if (!pa) return null;
      if (n.fn === 'pow') {
        const e = toPoly(b);
        if (!e || e.size > 1) return e && e.size === 0 ? constPoly(1) : null;
        const t = [...e.values()][0];
        if (!t || Object.keys(t.m).length || !Number.isInteger(t.c) || t.c < 0 || t.c > 12) return null;
        return pow(pa, t.c);
      }
      const pb = toPoly(b);
      if (!pb) return null;
      if (n.fn === 'add') return plus(pa, pb);
      if (n.fn === 'subtract') return plus(pa, pb, -1);
      if (n.fn === 'multiply') return times(pa, pb);
      if (n.fn === 'divide') {
        const t = pb.size === 1 ? [...pb.values()][0] : null;
        if (!t || Object.keys(t.m).length) return null;
        return scale(pa, 1 / t.c);
      }
      return null;
    }
    default: return null;
  }
}

/** Divide every term by v (returns null if some term has no v). */
export function divideByVar(p: Poly, v: string): Poly | null {
  const r: Poly = new Map();
  for (const t of p.values()) {
    if (!t.m[v]) return null;
    const m = { ...t.m, [v]: t.m[v] - 1 };
    add(r, t.c, m);
  }
  return r;
}

/** Substitute v = 0. */
export function atZero(p: Poly, v: string): Poly {
  const r: Poly = new Map();
  p.forEach((t) => { if (!t.m[v]) add(r, t.c, t.m); });
  return r;
}

function fmtCoef(c: number): string {
  const r = Math.round(c);
  if (Math.abs(c - r) < 1e-9) return String(r);
  for (let q = 2; q <= 64; q++) {
    const pq = c * q;
    if (Math.abs(pq - Math.round(pq)) < 1e-9) return `${Math.round(pq)}/${q}`;
  }
  return String(Number(c.toPrecision(6)));
}

/** Pretty print with a display map (e.g. h → Δx). Highest degree first. */
export function polyToString(p: Poly, display: Record<string, string> = {}, order: string[] = []): string {
  if (p.size === 0) return '0';
  const deg = (m: Mono) => Object.values(m).reduce((a, b) => a + b, 0);
  const terms = [...p.values()].sort((a, b) => {
    const d = deg(b.m) - deg(a.m);
    if (d) return d;
    for (const v of order) { const x = (b.m[v] ?? 0) - (a.m[v] ?? 0); if (x) return x; }
    return 0;
  });
  const vars = (m: Mono) => Object.keys(m).sort((a, b) => order.indexOf(a) - order.indexOf(b))
    .map((k) => `${display[k] ?? k}${m[k] > 1 ? `²³⁴⁵⁶⁷⁸⁹`[m[k] - 2] ?? `^${m[k]}` : ''}`).join('');
  return terms.map((t, i) => {
    const neg = t.c < 0;
    const abs = Math.abs(t.c);
    const v = vars(t.m);
    let body = v ? (Math.abs(abs - 1) < 1e-12 ? v : `${fmtCoef(abs)}${v}`) : fmtCoef(abs);
    if (fmtCoef(abs).includes('/') && v) body = `(${fmtCoef(abs)})${v}`;
    if (i === 0) return (neg ? '−' : '') + body;
    return (neg ? ' − ' : ' + ') + body;
  }).join('');
}

/** In the usual order and still readable by the parser: "-15*x² + 2*x + 3" (one variable) */
export const polyInOrder = (p: Poly): string => polyToString(p).replace(/−/g, '-').replace(/([\d)])(?=[a-z])/gi, '$1*');

/** As a math.js-parsable string (for checking answers). */
export function polyToExpr(p: Poly): string {
  if (p.size === 0) return '0';
  return [...p.values()].map((t) => {
    const v = Object.entries(t.m).map(([k, e]) => (e === 1 ? k : `${k}^${e}`)).join('*');
    return `(${t.c})${v ? '*' + v : ''}`;
  }).join(' + ');
}
