// Formulas from a file ("KE = ½mv²", "Current ratio = Current assets / Current liabilities") turned into something
// that can be practised: read into a small expression tree, solved for any of its letters, and used to make problems.
// The text is only ever read by the parser below; nothing in it is run as code.
import { rng, randInt, pick, shuffle } from '@/utils';
import { SUPERSCRIPT_CHARS, supify, unsupify } from '@/utils/superscript';
import type { Difficulty, SolverResult, SolveStep } from '@/types';

export interface FVar { id: string; name?: string; unit?: string; /** a constant with its value in the file ("9.8 m/s²") */ fixed?: number }
export interface Formula { name: string; text: string; vars: FVar[]; words?: boolean; percent?: boolean }

// ---------- the tree ----------
type Op = '+' | '-' | '*' | '/' | '^';
export type Node = { k: 'n'; v: number } | { k: 'v'; id: string } | { k: 'b'; op: Op; a: Node; b: Node } | { k: 'f'; fn: string; a: Node };
export interface Equation { left: Node; right: Node }
const num = (v: number): Node => ({ k: 'n', v });
const bin = (op: Op, a: Node, b: Node): Node => ({ k: 'b', op, a, b });
const fun = (fn: string, a: Node): Node => ({ k: 'f', fn, a });

const FUNCS = ['arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh', 'sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'log', 'ln', 'exp', 'sqrt'];
const FRACS: Record<string, [number, number]> = { '½': [1, 2], '⅓': [1, 3], '⅔': [2, 3], '¼': [1, 4], '¾': [3, 4], '⅕': [1, 5], '⅛': [1, 8] };
const SUBS = '₀₁₂₃₄₅₆₇₈₉ₐₑₒₓₕₖₗₘₙₚₛₜᵢⱼᵣᵤᵥ₊₋';
/** letters that belong together although they are two or more: initial and final values, usual constants */
const PAIRS = ['pKw', 'pKa', 'pKb', 'pOH', 'pH', 'Ksp', 'Ka', 'Kb', 'Kw', 'Kc', 'Kp', 'Vi', 'Vf', 'vi', 'vf', 'Ti', 'Tf', 'Pi', 'Pf', 'xi', 'xf', 'yi', 'yf', 'ti', 'tf', 'Fg', 'Fn', 'Ff', 'Fc', 'Fb', 'Ek', 'Ep', 'Eg', 'vo', 'Vo'];

type Tok = { t: 'num'; v: number; pct?: boolean } | { t: 'var'; id: string } | { t: 'fn'; id: string } | { t: 'op'; v: string };

const isWordy = (w: string, known: Set<string>) => w.length >= 3 && /[aeiouy]/i.test(w.slice(1)) && !FUNCS.includes(w.toLowerCase()) && !known.has(w) && !/^[A-Z]{2,6}s?$/.test(w) && !PAIRS.includes(w) && ![...w].every((c) => known.has(c));
/** "Density = mass / volume": the names are written out instead of letters */
export function inWords(text: string, known: Set<string> = new Set()): boolean {
  return (text.replace(/\([^()]*\)/g, (m) => (/[+×*/−-]|\s-\s/.test(m) ? m : ' ')).match(/\p{L}+/gu) ?? []).some((w) => isWordy(w, known));
}

function lex(src: string, known: Set<string>, words: boolean): Tok[] | null {
  const out: Tok[] = [];
  const s = src.trim();
  const longest = [...known, ...PAIRS].filter((x) => x.length > 1).sort((a, b) => b.length - a.length);
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    const rest = s.slice(i);
    if (/\s/.test(c)) { i++; continue; }
    if (FRACS[c]) { out.push({ t: 'op', v: '(' }, { t: 'num', v: FRACS[c][0] }, { t: 'op', v: '/' }, { t: 'num', v: FRACS[c][1] }, { t: 'op', v: ')' }); i++; continue; }
    const n = rest.match(/^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|^\.\d+/);
    if (n) {
      i += n[0].length;
      let v = Number(n[0].replace(/,/g, ''));
      const pct = /^\s*%/.exec(s.slice(i));
      if (pct) { i += pct[0].length; if (v !== 100) v /= 100; }
      out.push({ t: 'num', v, ...(pct && v === 100 ? { pct: true } : {}) });
      continue;
    }
    if (SUPERSCRIPT_CHARS.includes(c)) {
      let j = i;
      while (j < s.length && SUPERSCRIPT_CHARS.includes(s[j])) j++;
      const inner = lex(unsupify(s.slice(i, j)).replace(/^\^/, '').replace(/^\((.*)\)$/, '$1'), known, false);
      if (!inner) return null;
      out.push({ t: 'op', v: '^' }, { t: 'op', v: '(' }, ...inner, { t: 'op', v: ')' });
      i = j;
      continue;
    }
    if ('+/^()|'.includes(c)) { out.push({ t: 'op', v: c }); i++; continue; }
    if ('−–—-'.includes(c)) { out.push({ t: 'op', v: '-' }); i++; continue; }
    if ('×·∙⋅*•'.includes(c)) { out.push({ t: 'op', v: '*' }); i++; continue; }
    if (c === '÷' || c === '⁄') { out.push({ t: 'op', v: '/' }); i++; continue; }
    if (c === '√') { out.push({ t: 'fn', id: 'sqrt' }); i++; continue; }
    if (c === '∛') { out.push({ t: 'fn', id: 'cbrt' }); i++; continue; }
    if (c === '[') {
      const m = rest.match(/^\[[A-Z][A-Za-z0-9₀-₉⁺⁻²³()–]*\]/);
      if (m) { out.push({ t: 'var', id: m[0] }); i += m[0].length; continue; }
      out.push({ t: 'op', v: '(' }); i++; continue;
    }
    if (c === ']') { out.push({ t: 'op', v: ')' }); i++; continue; }
    if (words) {
      if (c === 'π') { out.push({ t: 'num', v: Math.PI }); i++; continue; }
      if (/^x\s/i.test(rest) && /\s$/.test(s.slice(0, i)) && out.length) { out.push({ t: 'op', v: '*' }); i++; continue; }
      const f = FUNCS.find((x) => new RegExp(`^${x}\\s*\\(`, 'i').test(rest));
      if (f) { out.push({ t: 'fn', id: f }); i += f.length; continue; }
      const m = rest.match(/^[\p{L}#][\p{L}\p{M}\p{N}'’&.#₀-₉_]*(?:-(?=\p{L})[\p{L}\p{M}'’.]+)*(?:\s+(?!x\s)\p{L}[\p{L}\p{M}'’&.]*(?:-(?=\p{L})[\p{L}\p{M}'’.]+)*)*/u);
      if (!m) return null;
      const id = m[0].replace(/\s+/g, ' ').replace(/[.\s]+$/, '');
      if (id.split(' ').length > 8) return null;
      out.push({ t: 'var', id });
      i += m[0].length;
      // "weight (kg)": the unit is not part of the calculation
      const unit = s.slice(i).match(/^\s*\(([^()+*/=]{1,12}|[^()+=]{1,6}\/[^()+=]{1,6})\)/);
      if (unit && !known.has(unit[1]) && looksUnit(unit[1])) i += unit[0].length;
      continue;
    }
    const f = FUNCS.find((x) => rest.toLowerCase().startsWith(x) && !known.has(x));
    if (f) { out.push({ t: 'fn', id: f }); i += f.length; const base = f === 'log' && /^(?:₁₀|_\{?10\}?)/.exec(s.slice(i)); if (base) i += base[0].length; else if (f === 'log' && /^[₀-₉_]/.test(s.slice(i))) return null; continue; }
    if (c === 'π') { out.push({ t: 'num', v: Math.PI }); i++; continue; }
    const hit = longest.find((x) => rest.startsWith(x) && (known.has(x) || !/^\p{L}/u.test(rest.slice(x.length))));
    const m = hit ? [hit] : rest.match(/^[A-Z]{2,5}(?![a-z])/) ?? rest.match(/^[ΔδΣ∆]?\p{L}/u);
    if (!m) return null;
    let id = m[0];
    i += id.length;
    const tail = s.slice(i).match(new RegExp(`^(?:[${SUBS}]+|_\\{[^}]{1,8}\\}|_[A-Za-z0-9]{1,6})?[′'’]{0,2}`));
    if (tail?.[0] && !hit) { id += tail[0]; i += tail[0].length; } else if (tail?.[0] && hit && known.has(hit + tail[0])) { id += tail[0]; i += tail[0].length; }
    out.push({ t: 'var', id });
  }
  return out;
}

/** two capital letters side by side are one name ("TR = P × Q"), except in "PV = nRT" */
function splitCaps(toks: Tok[], known: Set<string>, whole: string): Tok[] {
  return toks.flatMap((t) => (t.t === 'var' && /^[A-Z]{2}$/.test(t.id) && !known.has(t.id) && (([...t.id].every((c) => known.has(c))) || (t.id === 'PV' && /n\s*R\s*T/.test(whole))) ? [...t.id].map((c): Tok => ({ t: 'var', id: c })) : [t]));
}

function build(toks: Tok[]): Node | null {
  let p = 0;
  const op = (v: string) => { const t = toks[p]; return !!t && t.t === 'op' && t.v === v; };
  const eat = (v: string) => (op(v) ? (p++, true) : false);
  const fail = () => { throw new Error('unreadable'); };
  const sum = (): Node => {
    let a = eat('-') ? fun('neg', term()) : (eat('+'), term());
    for (;;) { if (eat('+')) a = bin('+', a, term()); else if (eat('-')) a = bin('-', a, term()); else return a; }
  };
  const starts = () => { const t = toks[p]; return !!t && (t.t !== 'op' || t.v === '(') && !(t.t === 'op' && t.v === ')'); };
  const run = (): Node => { let a = factor(); while (starts()) a = bin('*', a, factor()); return a; };
  const term = (): Node => {
    let a = run();
    for (;;) {
      if (eat('*')) a = bin('*', a, run());
      else if (eat('/')) {
        // "1/2mv²" is half of mv², but "a/bc" divides by all of bc
        if (toks[p]?.t === 'num') { a = bin('/', a, factor()); while (starts()) a = bin('*', a, factor()); } else a = bin('/', a, run());
      } else return a;
    }
  };
  const factor = (): Node => {
    let a = atom();
    if (eat('^')) a = bin('^', a, eat('-') ? fun('neg', atom()) : atom());
    return a;
  };
  const atom = (): Node => {
    const t = toks[p++];
    if (!t) return fail();
    if (t.t === 'num') return num(t.v);
    if (t.t === 'var') return { k: 'v', id: t.id };
    if (t.t === 'fn') {
      let pow: Node | null = null;
      if (eat('^')) pow = atom();
      const arg = op('(') ? atom() : factor();
      const f = fun(t.id === 'log' ? 'log10' : t.id, arg);
      return pow ? bin('^', f, pow) : f;
    }
    if (t.v === '(') { const a = sum(); if (!eat(')')) fail(); return a; }
    if (t.v === '|') { const a = sum(); if (!eat('|')) fail(); return fun('abs', a); }
    if (t.v === '-') return fun('neg', factor());
    return fail();
  };
  try { const a = sum(); return p === toks.length ? a : null; } catch { return null; }
}

export function parseEquation(text: string, ids: Iterable<string> = [], words?: boolean): { eq: Equation; words: boolean; percent: boolean } | null {
  const known = new Set(ids);
  const sides = text.replace(/[≈≅]/g, '=').split('=');
  if (sides.length !== 2 || !sides[0].trim() || !sides[1].trim() || text.length > 200) return null;
  const wordy = words ?? inWords(text, known);
  const toks = sides.map((x) => { const t = lex(x, known, wordy); return t && splitCaps(t, known, text); });
  if (!toks[0]?.length || !toks[1]?.length) return null;
  const left = build(toks[0]), right = build(toks[1]);
  if (!left || !right) return null;
  return { eq: { left, right }, words: wordy, percent: toks[1].some((t) => t.t === 'num' && !!t.pct) };
}

export function idsIn(n: Node, out: string[] = []): string[] {
  if (n.k === 'v') { if (!out.includes(n.id)) out.push(n.id); } else if (n.k === 'b') { idsIn(n.a, out); idsIn(n.b, out); } else if (n.k === 'f') idsIn(n.a, out);
  return out;
}
const times = (n: Node, id: string): number => (n.k === 'v' ? (n.id === id ? 1 : 0) : n.k === 'b' ? times(n.a, id) + times(n.b, id) : n.k === 'f' ? times(n.a, id) : 0);

const RAD = Math.PI / 180;
const fnValue: Record<string, (x: number) => number> = {
  neg: (x) => -x, abs: Math.abs, sqrt: Math.sqrt, cbrt: Math.cbrt, log10: Math.log10, ln: Math.log, exp: Math.exp,
  // angles in these formulas are in degrees
  sin: (x) => Math.sin(x * RAD), cos: (x) => Math.cos(x * RAD), tan: (x) => Math.tan(x * RAD),
  sec: (x) => 1 / Math.cos(x * RAD), csc: (x) => 1 / Math.sin(x * RAD), cot: (x) => 1 / Math.tan(x * RAD),
  arcsin: (x) => Math.asin(x) / RAD, arccos: (x) => Math.acos(x) / RAD, arctan: (x) => Math.atan(x) / RAD,
  sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
};
export function valueOf(n: Node, vals: Record<string, number>): number {
  if (n.k === 'n') return n.v;
  if (n.k === 'v') return Object.prototype.hasOwnProperty.call(vals, n.id) ? vals[n.id] : NaN;
  if (n.k === 'f') return fnValue[n.fn]?.(valueOf(n.a, vals)) ?? NaN;
  const a = valueOf(n.a, vals), b = valueOf(n.b, vals);
  return n.op === '+' ? a + b : n.op === '-' ? a - b : n.op === '*' ? a * b : n.op === '/' ? a / b : a ** b;
}

// ---------- writing it down again ----------
export function show(n: number): string {
  if (!Number.isFinite(n)) return '—';
  if (n === 0) return '0';
  const a = Math.abs(n);
  if (a >= 1e7 || a < 1e-3) { const [m, e] = n.toExponential(3).split('e'); return supify(`${Number(m)} × 10^${Number(e)}`); }
  const r = Number(n.toPrecision(a >= 1000 ? 7 : 5));
  return Math.abs(r) >= 10000 ? r.toLocaleString('en-US', { maximumFractionDigits: 2 }) : String(r);
}
const rank = (n: Node): number => (n.k === 'b' && n.op === '/' && n.a.k === 'n' && n.b.k === 'n' && Object.values(FRACS).some(([a, b]) => a === (n.a as { v: number }).v && b === (n.b as { v: number }).v) ? 4 : n.k === 'b' ? (n.op === '+' || n.op === '-' ? 1 : n.op === '^' ? 3 : 2) : n.k === 'f' && n.fn === 'neg' ? 1 : 4);
export function write(n: Node, name: (id: string) => string, plain = false): string {
  const wrap = (x: Node, min: number, strict = false) => { const s = write(x, name, plain); return rank(x) < min || (strict && rank(x) === min) ? `(${s})` : s; };
  if (n.k === 'n') return Math.abs(n.v - Math.PI) < 1e-12 ? 'π' : show(n.v);
  if (n.k === 'v') return name(n.id);
  if (n.k === 'f') {
    if (n.fn === 'neg') return `−${wrap(n.a, 2)}`;
    if (n.fn === 'sqrt' || n.fn === 'cbrt') return `${n.fn === 'sqrt' ? '√' : '∛'}(${write(n.a, name, plain)})`;
    if (n.fn === 'abs') return `|${write(n.a, name, plain)}|`;
    return `${n.fn === 'log10' ? 'log' : n.fn}(${write(n.a, name, plain)})`;
  }
  if (n.op === '^') { const e = write(n.b, name, plain); const base = wrap(n.a, 4); return supify(`${/^[\d.]+ × /.test(base) || /^[−-]/.test(base) ? `(${base})` : base}^${/^[\w.]$/.test(e) ? e : `(${e})`}`); }
  if (n.op === '/' && n.a.k === 'n' && n.b.k === 'n') { const c = Object.entries(FRACS).find(([, [a, b]]) => a === (n.a as { v: number }).v && b === (n.b as { v: number }).v); if (c) return c[0]; }
  if (n.op === '+') return `${wrap(n.a, 1)} + ${wrap(n.b, 1)}`;
  if (n.op === '-') return `${wrap(n.a, 1)} − ${wrap(n.b, 1, true)}`;
  if (n.op === '*') return `${wrap(n.a, 2)}${plain ? ' × ' : '·'}${wrap(n.b, 2)}`;
  return `${wrap(n.a, 2)}${plain ? ' ÷ ' : '/'}${wrap(n.b, 2, true)}`;
}

/** Move everything away from one letter that appears once. The steps say what is done to both sides. */
export function isolate(eq: Equation, id: string, name: (id: string) => string): { expr: Node; steps: { say: string; now: string }[] } | null {
  if (times(eq.left, id) + times(eq.right, id) !== 1) return null;
  let side = times(eq.left, id) ? eq.left : eq.right;
  let other = side === eq.left ? eq.right : eq.left;
  const steps: { say: string; now: string }[] = [];
  const w = (n: Node) => write(n, name);
  const did = (say: string) => steps.push({ say, now: `${w(side)} = ${w(other)}` });
  for (let guard = 0; guard < 30 && side.k !== 'v'; guard++) {
    if (side.k === 'n') return null;
    if (side.k === 'f') {
      const f = side.fn;
      side = side.a;
      if (f === 'neg') { other = fun('neg', other); did('Change the sign of both sides'); }
      else if (f === 'sqrt') { other = bin('^', other, num(2)); did('Square both sides'); }
      else if (f === 'cbrt') { other = bin('^', other, num(3)); did('Raise both sides to the 3rd power'); }
      else if (f === 'log10') { other = bin('^', num(10), other); did('Undo the log: raise 10 to both sides'); }
      else if (f === 'ln') { other = fun('exp', other); did('Undo ln: raise e to both sides'); }
      else if (f === 'exp') { other = fun('ln', other); did('Take ln of both sides'); }
      else if (f === 'sin' || f === 'cos' || f === 'tan') { other = fun(`arc${f}`, other); did(`Take the inverse ${f} of both sides`); }
      else return null;
      continue;
    }
    const inA = times(side.a, id) > 0;
    const keep: Node = inA ? side.a : side.b, gone: Node = inA ? side.b : side.a;
    const op = side.op;
    side = keep;
    if (op === '+') { other = bin('-', other, gone); did(`Subtract ${w(gone)} from both sides`); }
    else if (op === '-') { if (inA) { other = bin('+', other, gone); did(`Add ${w(gone)} to both sides`); } else { other = bin('-', gone, other); did(`Move ${w(keep)} and the other terms across the equals sign`); } }
    else if (op === '*') { if (gone.k === 'b' && gone.op === '/' && gone.a.k === 'n' && gone.b.k === 'n') { other = bin('/', bin('*', gone.b, other), gone.a.v === 1 ? num(1) : gone.a); if (gone.a.v === 1) other = (other as { a: Node }).a; did(`Multiply both sides by ${w(gone.b)}${gone.a.v === 1 ? '' : ` and divide by ${w(gone.a)}`}`); } else { other = bin('/', other, gone); did(`Divide both sides by ${w(gone)}`); } }
    else if (op === '/') { if (inA) { other = bin('*', other, gone); did(`Multiply both sides by ${w(gone)}`); } else { other = bin('/', gone, other); did(`Multiply both sides by ${w(keep)}, then divide by the other side`); } }
    else if (inA) {
      if (gone.k === 'n' && gone.v === 2) { other = fun('sqrt', other); did('Take the square root of both sides'); }
      else if (gone.k === 'n' && gone.v === 3) { other = fun('cbrt', other); did('Take the cube root of both sides'); }
      else { other = bin('^', other, bin('/', num(1), gone)); did(`Take the ${w(gone)}th root of both sides`); }
    } else { other = bin('/', fun('ln', other), fun('ln', gone)); did('Take ln of both sides and divide'); }
  }
  return side.k === 'v' ? { expr: other, steps } : null;
}

/** when the letter appears more than once: look for the value that makes both sides equal */
function hunt(eq: Equation, id: string, vals: Record<string, number>): number {
  const g = (x: number) => { const v = { ...vals, [id]: x }; return valueOf(eq.left, v) - valueOf(eq.right, v); };
  const grid = [0, ...Array.from({ length: 141 }, (_, i) => 10 ** (-6 + i * 0.1))];
  for (const sign of [1, -1]) {
    let a = sign * grid[0], fa = g(a);
    for (const x of grid.slice(1)) {
      const b = sign * x, fb = g(b);
      if (fa === 0) return a;
      if (Number.isFinite(fa) && Number.isFinite(fb) && fa * fb < 0) {
        let lo = a, hi = b, fl = fa;
        for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2, fm = g(m); if (fm === 0) return m; if (fl * fm < 0) hi = m; else { lo = m; fl = fm; } }
        const m = (lo + hi) / 2;
        if (Math.abs(g(m)) < 1e-4 * Math.max(1, Math.abs(valueOf(eq.left, { ...vals, [id]: m })))) return m;
      }
      a = b; fa = fb;
    }
  }
  return NaN;
}

// ---------- reading a formula from the file ----------
const UNIT_WORDS: Record<string, string> = { joule: 'J', joules: 'J', kilogram: 'kg', kilograms: 'kg', gram: 'g', grams: 'g', newton: 'N', newtons: 'N', meter: 'm', meters: 'm', metre: 'm', metres: 'm', second: 's', seconds: 's', watt: 'W', watts: 'W', volt: 'V', volts: 'V', ampere: 'A', amperes: 'A', amps: 'A', ohm: 'Ω', ohms: 'Ω', pascal: 'Pa', pascals: 'Pa', kelvin: 'K', kelvins: 'K', mole: 'mol', moles: 'mol', liter: 'L', liters: 'L', litres: 'L', coulombs: 'C', hertz: 'Hz', degrees: '°', years: 'years', hours: 'h', minutes: 'min', pesos: 'pesos', dollars: 'dollars', percent: '%' };
const UNIT = /^(?:[munµkMGcdTp]?(?:m|g|s|N|J|W|V|A|Pa|Hz|L|C|K|T|F|H|mol|cal|eV|Ω|bar|atm|M|Bq|Gy|Sv|B|h|min|rad)(?:[²³⁻¹\d^−-]{0,3})|°C?F?|%|psi|mmHg|torr|Php|₱|\$|pesos|dollars|units|years?|days?|hours?|ft|in|lb|mi|mph|kph|rpm|hr)$/;
function looksUnit(u: string): boolean {
  const parts = u.trim().replace(/^[\d.,]+\s*/, '').split(/\s*[/·⋅*]\s*|\s+/).filter(Boolean);
  return parts.length > 0 && parts.length <= 5 && parts.every((x) => UNIT.test(x) || !!UNIT_WORDS[x.toLowerCase()]);
}
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** "where m is the mass (kg) and v is the speed in m/s" */
function legend(id: string, near: string): Omit<FVar, 'id'> | null {
  const re = new RegExp(`(?:^|[\\s,;(•])${esc(id)}\\s*(?:=|:|–|—|\\s-|\\b(?:is|are|represents?|stands? for|refers? to|denotes?|means|ay)\\b)\\s*(?:the |an? |ang )?(\\p{L}[^,;\\n=]{2,90})`, 'gmu');
  for (const m of near.matchAll(re)) {
    let t = m[1].split(/\s+(?:and|at)\s+(?=\S{1,5}\s+(?:is|are|=|–|:))|\.\s|\.$/)[0].trim();
    let unit = '', fixed: number | undefined;
    const br = t.match(/\(([^()]{1,24})\)/);
    if (br) { const v = br[1].match(/^\s*([\d.]+(?:\s*×\s*10[⁻⁺⁰¹²³⁴⁵⁶⁷⁸⁹]+)?)\s*(.*)$/); if (v && (!v[2] || looksUnit(v[2]))) { fixed = numberFrom(v[1]); unit = v[2]; } else if (looksUnit(br[1])) unit = br[1].trim(); t = t.replace(br[0], '').trim(); }
    const inn = t.match(/\s+(?:in|measured in)\s+(\S+(?:\s+per\s+\S+)?)$/i);
    if (inn && (looksUnit(inn[1]) || UNIT_WORDS[inn[1].toLowerCase()])) { unit ||= inn[1]; t = t.slice(0, inn.index).trim(); }
    if (!t.split(/\s+/).some((w) => /^\p{L}{3,}/u.test(w) && /[aeiouy]/i.test(w)) || t.split(/\s+/).length > 9 || /[²³√½·×*/+₀-₉]|\b(?:exp|sin|cos|tan|log|ln)\b/.test(t)) continue;
    // "q₂)] where [k – ] ∈ Z" is what is left of a proof, not a name
    if (/[=∈∉⊂→⇌{}<>≤≥]|\bwhere\b|\bnot equal\b/i.test(t) || (t.match(/[([]/g) ?? []).length !== (t.match(/[)\]]/g) ?? []).length) return null;
    return { name: t.replace(/\s+/g, ' ').replace(/^(?:the|an?)\s+/i, ''), ...(unit ? { unit: UNIT_WORDS[unit.toLowerCase()] ?? unit } : {}), ...(fixed ? { fixed } : {}) };
  }
  return null;
}
function numberFrom(s: string): number | undefined {
  const m = s.match(/^([\d.]+)(?:\s*×\s*10([⁻⁺⁰¹²³⁴⁵⁶⁷⁸⁹]+))?/);
  if (!m) return undefined;
  const e = m[2] ? Number(unsupify(m[2]).replace(/[^\d+-]/g, '')) : 0;
  const v = Number(m[1]) * 10 ** e;
  return Number.isFinite(v) && v !== 0 ? v : undefined;
}

/** A formula worth practising, or null (a worked calculation, a rule of calculus, a chemical equation, a function to graph …). */
export function readFormula(name: string, raw: string, near = ''): Formula | null {
  let text = raw.replace(/\s+/g, ' ').replace(/^(?:formula|pormula)\s*[:–-]\s*/i, '').replace(/[.;]\s*$/, '').replace(/^at \d+\s*°C,?\s*/i, '').replace(/\s+at \d+\s*°[CF]$/i, '').trim();
  // "14 nucleons in total. A = protons + neutrons"
  const own = text.split(/\.\s+(?=\p{Lu})/u).filter((x) => x.includes('='));
  if (own.length === 1) text = own[0];
  // "pH + pOH = pK_w = 14.00": the last value is what counts
  const chain = text.split(/\s*=\s*/);
  if (chain.length === 3 && /^[\d.]+$/.test(chain[2]) && /[+−-]/.test(chain[0])) text = `${chain[0]} = ${chain[2]}`;
  // "For cubic cells, density follows ρ = zM/(Nₐa³)"
  const lead = text.match(/^([^=]*\p{Ll}{3,}[^=]*?)\s(\S{1,8})\s*=\s*(.+)$/u);
  if (lead && !inWords(lead[3]) && !inWords(lead[2]) && /\b(?:follows|is|are|by|use|using|with|formula|equation|law|gives|cells?|as|where)\b/i.test(lead[1])) text = `${lead[2]} = ${lead[3]}`;
  // a result with its unit ("[OH⁻] ≈ 1.34 × 10⁻³ M") is not a formula
  const res = text.match(/[=≈]\s*[\d.,\s×·*^()⁻⁺⁰¹²³⁴⁵⁶⁷⁸⁹−-]*\d[⁻⁺⁰¹²³⁴⁵⁶⁷⁸⁹)]*\s*([A-Za-zµΩ°%][A-Za-z/²³⁻¹·°]*)?$/);
  if (res && (!res[1] || looksUnit(res[1])) && !/[+−]/.test(text.split(/[=≈]/)[0])) return null;
  if (/[→⇌≡≤≥<>≠∞∫∑Σ±?…{}]|lim|d\/d\w|mod\b|…/.test(text) || text.length > 170) return null;
  // functions, derivatives and instructions are for working with, not for putting numbers in
  if (/(?:^|[^\p{L}])[fghyFGH]′?\s*\(\s*\w\s*\)|\bd[a-z]\s*\/\s*d[a-z]\b|^(?:given|find|solve|let|if|when|suppose|evaluate|show|prove|for)\b/iu.test(text)) return null;
  // a fraction that lost its shape: "Xₚ − μₚ Zₚ = σₚ"
  if (!inWords(text) && /[\p{L}₀-₉ₐ-ₜ⁰¹²³⁻]\s+[\p{L}Δ][^=]*=/u.test(text.replace(/\s*[+−–*/×·-]\s*/g, '+'))) return null;
  const first = parseEquation(text);
  // letters the file explains, so that "KE" stays whole and "PV" becomes P times V
  const runs = [...new Set(text.match(/[\p{L}Δ][\p{L}₀-₉ₐ-ₜ_]*/gu) ?? [])].filter((w) => w.length <= 6);
  const known = new Set<string>();
  const words = first?.words ?? inWords(text);
  if (!words) {
    for (const w of runs) if (w.length > 1 && !FUNCS.includes(w.toLowerCase()) && legend(w, near)) known.add(w);
    for (const c of new Set([...text].filter((x) => /\p{L}/u.test(x)))) if (legend(c, near)) known.add(c);
  }
  const got = parseEquation(text, known, words);
  if (!got) return null;
  // English words between the letters: "[H₃O⁺] at pH 3"
  if (!words && /[^\s+−*/=(×·-]\s+(?:at|is|of|to|in|for|and|or|so|gives|with|use|the|when|if|from|by|per|where|find)\s+[^\s+−*/=)×·-]/.test(text)) return null;
  const ids = idsIn(got.eq.right, idsIn(got.eq.left));
  if (ids.length < 2 || ids.length > 9) return null;
  // "Vertical asymptotes at x", "A sin"
  if (words && ids.some((x) => x.includes(' ') && /(?:^|\s)(?:at|is|are|find|sin|cos|tan|log|ln)(?:\s|$)|\s[a-zA-Z]$/.test(x))) return null;
  // "y = x² − 4x + 3" is a function to work with, not a formula to remember
  if (!words && got.eq.left.k === 'v' && /^[yYz]$/.test(got.eq.left.id) && idsIn(got.eq.right).length === 1) return null;
  const right = got.eq.right;
  if (got.eq.left.k === 'n' || (right.k === 'n' && idsIn(got.eq.left).length < 2) || (right.k === 'v' && got.eq.left.k === 'v')) return null;
  // worked numbers such as "3.20 = 14 − x"
  const numbers = (text.match(/\d+\.\d{2,}|\d{3,}/g) ?? []).filter((x) => x !== '100');
  if (numbers.length > 1) return null;
  const vars: FVar[] = ids.map((id) => ({ id, ...(words ? {} : legend(id, near) ?? {}) }));
  if (words) for (const v of vars) { const u = text.match(new RegExp(`${esc(v.id)}\\s*\\(([^()]{1,14})\\)`)); if (u && looksUnit(u[1])) v.unit = u[1]; }
  for (const v of vars) if (!v.fixed && !words) {
    if (v.id === 'g' && /gravity|gravitational/i.test(v.name ?? '')) { v.fixed = 9.8; v.unit ??= 'm/s²'; }
    if (/^[θφαβ]$/.test(v.id)) v.unit = '°';
    if (/^N(?:ₐ|_A|_a)$/.test(v.id)) { v.fixed = 6.022e23; v.name ??= 'Avogadro’s number'; }
  }
  // "Density: D = m / V": the letter on the left is the density
  if (!words && name && got.eq.left.k === 'v') {
    const id = got.eq.left.id, v = vars.find((x) => x.id === id);
    const plain = name.replace(/^(?:the |an? )/i, '').replace(/\s+(?:of|for|in|on)\s.*$/i, '').trim();
    if (v && !v.name && plain.length > 2 && plain.split(' ').length <= 3 && !/\d|['’]|\b(?:laws?|rules?|equations?|formulas?|theorem|principle|relation(?:ship)?|model|method)\b/i.test(plain) && MEANS[id]?.test(plain)) v.name = plain.toLowerCase();
  }
  return { name: name || (got.eq.left.k === 'v' ? got.eq.left.id : ''), text, vars, ...(words ? { words: true } : {}), ...(got.percent ? { percent: true } : {}) };
}
export const equationOf = (f: Formula): Equation | null => parseEquation(f.text, f.vars.map((v) => v.id), !!f.words)?.eq ?? null;

// ---------- solving ----------
/** what a letter usually stands for */
export const MEANS: Record<string, RegExp> = {
  V: /volume/i, v: /velocity|speed/i, m: /mass/i, n: /moles?\b|amount/i, d: /distance|density/i, ρ: /density/i, D: /density|dose/i, a: /acceleration|edge/i, F: /force/i, KE: /kinetic/i, PE: /potential/i,
  A: /area|activity/i, P: /pressure|power|probab/i, λ: /decay constant|wavelength/i, t: /time|how long/i, E: /energy/i, BE: /binding/i, r: /radius/i, T: /temperature|period/i, W: /work|weight/i, M: /molar|molarity|concentration/i,
  R: /resistance|range/i, I: /current|interest/i, Z: /atoms per/i, z: /score|atoms per/i, h: /height/i, L: /length/i, w: /width/i, C: /circumference|cost|concentration|heat/i, N: /number/i, q: /heat|charge/i, Q: /heat|charge/i, x̄: /mean|average/i, s: /deviation|distance/i, σ: /deviation/i, p: /momentum|pressure/i,
};
const label = (f: Formula, id: string) => { const v = f.vars.find((x) => x.id === id); return v?.name && v.name.toLowerCase() !== id.toLowerCase() ? `${id} (${v.name})` : id; };
const unitOf = (f: Formula, id: string) => f.vars.find((x) => x.id === id)?.unit ?? (f.percent && equationOf(f)?.left.k === 'v' && (equationOf(f)!.left as { id: string }).id === id ? '%' : '');
const withUnit = (v: string, u: string) => (u ? (/^[%°]/.test(u) ? `${v}${u}` : `${v} ${u}`) : v);

/** Solve a formula for one of its letters. */
export function solveFormula(f: Formula, target: string, given: Record<string, number>): SolverResult & { value: number } {
  const bad = (error: string): SolverResult & { value: number } => ({ ok: false, error, given: [], unknown: target, formula: f.text, steps: [], answer: '', value: NaN });
  const eq = equationOf(f);
  if (!eq) return bad('This formula could not be read.');
  const need = f.vars.map((v) => v.id).filter((id) => id !== target);
  const missing = need.filter((id) => !Number.isFinite(given[id]));
  if (missing.length) return bad(`Enter a value for ${missing.join(', ')}.`);
  const iso = isolate(eq, target, (x) => x);
  const value = iso ? valueOf(iso.expr, given) : hunt(eq, target, given);
  if (!Number.isFinite(value)) return bad('These numbers have no answer in this formula (for example a division by zero or the root of a negative number).');
  const steps = [{ title: 'Write the formula', detail: f.name && f.name !== f.text ? f.name : 'From your file', math: f.text }];
  if (iso && iso.steps.length) steps.push({ title: `Solve for ${target}`, detail: iso.steps.map((s) => s.say).join('. ') + '.', math: `${target} = ${write(iso.expr, (x) => x)}` });
  const sub = iso ? write(iso.expr, (id) => paren(show(given[id])), true) : `${write(eq.left, (id) => (id === target ? id : paren(show(given[id]))), true)} = ${write(eq.right, (id) => (id === target ? id : paren(show(given[id]))), true)}`;
  steps.push({ title: 'Put in the numbers', detail: 'Replace each letter with its value.', math: iso ? `${target} = ${sub}` : sub });
  const u = unitOf(f, target);
  steps.push({ title: 'Work it out', detail: '', math: `${target} = ${withUnit(show(value), u)}` });
  return { ok: true, given: need.map((id) => ({ label: label(f, id), value: withUnit(show(given[id]), unitOf(f, id)) })), unknown: label(f, target), formula: f.text, substitution: sub, steps, answer: `${target} = ${withUnit(show(value), u)}`, value };
}
const paren = (s: string) => (/^[−-]|×/.test(s) ? `(${s})` : s);

// ---------- practice ----------
const MONEY = /\b(?:sales|assets?|liabilit(?:y|ies)|equity|income|profit|costs?|revenue|expenses?|capital|dividends?|price|cash|receivables?|wages?|goods|taxes|tax|rent|securities|inventory|payables?|debt|loans?|principal|salary|wage|budget|investment|kita|gastos|presyo)\b/i;
const RATE = /\b(?:rate|percent|percentage|probability|ratio|margin|interest rate|fraction|efficiency)\b/i;
function valueFor(v: FVar, r: () => number, diff: Difficulty, inPower: boolean, inAngle: boolean, inExp: boolean): number {
  if (v.fixed) return v.fixed;
  const n = `${v.name ?? ''} ${v.id}`;
  // exp(−λt) soon becomes nothing at all
  if (inExp) return /[λkμ]|\b(?:constant|rate)\b/.test(n) ? pick(r, [0.05, 0.1, 0.15, 0.2, 0.25, 0.3]) : randInt(r, 1, 10);
  if (/^[NACP][₀0]$/.test(v.id)) return randInt(r, 2, 40) * 25;
  if (inAngle || /^°/.test(v.unit ?? '') && /^[θφαβ]$/.test(v.id)) return pick(r, [20, 25, 30, 35, 40, 45, 50, 60, 70]);
  if (inPower) return randInt(r, 2, 4);
  if (RATE.test(n) || v.unit === '%') return randInt(r, 2, 15) / 100;
  if (/\bshares?\b/i.test(n)) return randInt(r, 2, 40) * 500;
  if (MONEY.test(n)) return randInt(r, 5, 90) * (diff === 'easy' ? 1000 : 500);
  if (/^\[/.test(v.id)) return randInt(r, 1, 9) / 10 ** randInt(r, 1, diff === 'easy' ? 3 : 7);
  if (/^pO?H$/.test(v.id)) return randInt(r, 20, 120) / 10;
  if (/^(?:n|N)$/.test(v.id) || /\bnumber\b|\b(?:protons?|neutrons?|electrons?|nucleons?|atoms?|molecules?|people|persons?|students?|workers?|units?|items?|cells?)\s*$/i.test(n)) return randInt(r, 2, diff === 'hard' ? 90 : 40);
  if (diff === 'easy') return randInt(r, 3, 15);
  if (diff === 'medium') return randInt(r, 4, 60) / (r() < 0.5 ? 2 : 1);
  return randInt(r, 15, 400) / 10;
}
function places(n: Node, what: 'power' | 'angle' | 'exp', out = new Set<string>()): Set<string> {
  if (n.k === 'b') { places(n.a, what, out); places(n.b, what, out); if (what === 'power' && n.op === '^') idsIn(n.b).forEach((x) => out.add(x)); }
  if (n.k === 'f') { places(n.a, what, out); if ((what === 'angle' && /^(?:sin|cos|tan|sec|csc|cot)$/.test(n.fn)) || (what === 'exp' && n.fn === 'exp')) idsIn(n.a).forEach((x) => out.add(x)); }
  return out;
}

export interface FormulaProblem { prompt: string; answer: number; unit: string; steps: SolveStep[]; formula: string; explanation: string; solver: SolverResult; target: string }
/** One problem with new numbers. Null when the formula does not lend itself to one. */
export function formulaProblem(f: Formula, seed: number, diff: Difficulty = 'easy'): FormulaProblem | null {
  const eq = equationOf(f);
  if (!eq) return null;
  const r = rng(seed);
  const can = f.vars.filter((v) => !v.fixed && isolate(eq, v.id, (x) => x)).map((v) => v.id);
  const main = eq.left.k === 'v' && can.includes(eq.left.id) ? eq.left.id : null;
  const powers = places(eq.left, 'power', places(eq.right, 'power')), angles = places(eq.left, 'angle', places(eq.right, 'angle')), exps = places(eq.left, 'exp', places(eq.right, 'exp'));
  const free = can.filter((id) => !powers.has(id) && !angles.has(id));
  const base = main ?? free[0] ?? can[0];
  if (!base) return null;
  const others = free.filter((id) => id !== base);
  const target = diff === 'easy' || !others.length ? base : diff === 'medium' && r() < 0.4 ? base : pick(r, others);
  for (let i = 0; i < 60; i++) {
    const vals: Record<string, number> = {};
    for (const v of f.vars) if (v.id !== base) vals[v.id] = valueFor(v, r, diff, powers.has(v.id), angles.has(v.id), exps.has(v.id));
    const iso = isolate(eq, base, (x) => x)!;
    const got = valueOf(iso.expr, vals);
    const least = f.vars.some((v) => /^\[|^K/.test(v.id)) ? 1e-13 : 1e-6;
    if (!Number.isFinite(got) || got <= 0 || got < least || got > 5e7) continue;
    vals[base] = Number(got.toPrecision(target === base ? 12 : 5));
    const res = solveFormula(f, target, vals);
    if (!res.ok || res.value <= 0 || Math.abs(res.value) < least || (f.percent && target === base && res.value > 100 && i < 40)) continue;
    const known = f.vars.filter((v) => v.id !== target).map((v) => `${label(f, v.id)} = ${withUnit(show(vals[v.id]), unitOf(f, v.id))}`);
    const and = known.length > 1 ? `${known.slice(0, -1).join(', ')} and ${known.at(-1)}` : known[0];
    const expr = isolate(eq, target, (x) => x)!.expr;
    // the bigger pieces are worked out one at a time
    const steps: SolveStep[] = [];
    const inside = (n: Node) => { for (const x of n.k === 'b' ? [n.a, n.b] : n.k === 'f' ? [n.a] : []) if (x.k === 'b' && idsIn(x).length > 1) { const v = valueOf(x, vals); if (Number.isFinite(v)) steps.push({ prompt: `Work out ${write(x, (z) => z)}.`, answerKind: 'number', answer: String(Number(v.toPrecision(8))), explanation: `${write(x, (z) => paren(show(vals[z])), true)} = ${show(v)}` }); } };
    inside(expr);
    if (steps.length > 3) steps.length = 0;
    const turned = target === base && main === base ? '' : `${target} = ${write(expr, (x) => x)}`;
    steps.push({ prompt: turned ? `Rearrange to ${turned}, then find ${target}.` : `Find ${target}.`, answerKind: 'number', answer: String(Number(res.value.toPrecision(8))), explanation: `${target} = ${res.substitution} = ${show(res.value)}` });
    const u = unitOf(f, target);
    // the given values were rounded; the number they were made from is the answer
    const answer = target === base ? Number(res.value.toPrecision(8)) : vals[target];
    steps.at(-1)!.answer = String(answer);
    return {
      prompt: `${!f.words && f.name && f.name.toLowerCase() !== target.toLowerCase() && !f.text.startsWith(f.name) ? `${/^\p{Ll}{2}/u.test(f.name) ? f.name[0].toUpperCase() + f.name.slice(1) : f.name}. ` : ''}Use ${f.text}\nIf ${and}, find ${f.words ? 'the ' : ''}${label(f, target)}.`,
      answer, unit: u, steps, formula: turned ? `${f.text}  →  ${turned}` : f.text,
      explanation: `${target} = ${res.substitution} = ${withUnit(show(res.value), u)}`, solver: res, target,
    };
  }
  return null;
}

/** other right-hand sides that look alike but are not the same: for "which formula is correct?" */
export function lookalikes(f: Formula, seed: number): string[] {
  const eq = equationOf(f);
  if (!eq) return [];
  const r = rng(seed);
  const nm = (x: string) => x;
  const out: Node[] = [];
  const change = (n: Node, put: (x: Node) => Node) => {
    if (n.k === 'b') {
      if (n.op === '+') out.push(put(bin('-', n.a, n.b))); else if (n.op === '-') { out.push(put(bin('+', n.a, n.b))); if (n.a.k !== 'n') out.push(put(bin('-', n.b, n.a))); }
      else if (n.op === '*' && n.a.k !== 'n' && !(n.a.k === 'b' && n.a.op === '/')) out.push(put(bin('/', n.a, n.b)), put(bin('+', n.a, n.b)));
      else if (n.op === '/' && !(n.a.k === 'n' && n.b.k === 'n')) { out.push(put(bin('/', n.b, n.a))); if (n.a.k !== 'n') out.push(put(bin('*', n.a, n.b))); }
      else if (n.op === '^' && n.b.k === 'n') out.push(put(n.a), put(bin('^', n.a, num(n.b.v + 1))));
      if (!(n.op === '/' && n.a.k === 'n' && n.b.k === 'n')) { change(n.a, (x) => put({ ...n, a: x })); change(n.b, (x) => put({ ...n, b: x })); }
    } else if (n.k === 'f') { if (n.fn === 'sqrt') out.push(put(n.a)); if (n.fn === 'sin') out.push(put(fun('cos', n.a))); if (n.fn === 'cos') out.push(put(fun('sin', n.a))); change(n.a, (x) => put({ ...n, a: x })); }
  };
  change(eq.right, (x) => x);
  const differs = (n: Node) => { let same = 0; for (let i = 0; i < 5; i++) { const vals = Object.fromEntries(f.vars.map((v, k) => [v.id, 1.3 + ((i * 7 + k * 3) % 11) * 0.7])); const a = valueOf(eq.right, vals), b = valueOf(n, vals); if (Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(a))) same++; } return same < 2; };
  const seen = new Set([write(eq.right, nm)]);
  const res: string[] = [];
  for (const n of shuffle(out, r)) { const t = write(n, nm, !!f.words).replace(/ ÷ /g, ' / '); if (seen.has(t) || !differs(n) || res.some((x) => x === t)) continue; seen.add(t); res.push(t); if (res.length >= 5) break; }
  return res;
}
