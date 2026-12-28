// A locked-down math.js instance. User input is PARSED by math.js (never run as JavaScript),
// and functions that could alter the instance or parse nested code are disabled inside expressions.
import { create, all, type MathNode, type MathJsInstance } from 'mathjs';
import { supify, unsupify } from '@/utils/superscript';

export const math: MathJsInstance = create(all, { number: 'number' });

const parseFn = math.parse.bind(math);
const simplifyFn = math.simplify.bind(math);
const derivativeFn = math.derivative.bind(math);
const evaluateFn = math.evaluate.bind(math);
const rationalizeFn = math.rationalize.bind(math);

const blocked = (name: string) => () => { throw new Error(`Function "${name}" is disabled`); };
math.import(
  {
    import: blocked('import'),
    createUnit: blocked('createUnit'),
    reviver: blocked('reviver'),
    evaluate: blocked('evaluate'),
    parse: blocked('parse'),
    simplify: blocked('simplify'),
    derivative: blocked('derivative'),
    resolve: blocked('resolve'),
    compile: blocked('compile'),
    rationalize: blocked('rationalize'),
  },
  { override: true },
);

const MAX_LEN = 400;

/** Normalise notations students type: ln, ×, ÷, √, π, ² ³, "dy/dx" etc. */
export function normalizeExpr(input: string): string {
  let s = unsupify(input.trim());
  if (s.length > MAX_LEN) throw new Error('Expression is too long');
  s = s
    .replace(/[×·∙]/g, '*')
    .replace(/÷/g, '/')
    .replace(/[−–—]/g, '-')
    .replace(/π/g, 'pi')
    .replace(/√\s*\(/g, 'sqrt(')
    .replace(/√\s*([0-9a-z.]+)/gi, 'sqrt($1)')
    .replace(/∛\s*\(/g, 'cbrt(')
    .replace(/\bln\s*\(/g, 'log(')
    .replace(/\barc(sin|cos|tan|sec|csc|cot)\b/g, 'a$1')
    .replace(/\*\*/g, '^')
    .replace(/\[/g, '(').replace(/\]/g, ')');
  // "sin x" → "sin(x)" for simple arguments
  s = s.replace(/\b(sin|cos|tan|sec|csc|cot|sinh|cosh|tanh|sech|csch|coth|asin|acos|atan|log|sqrt|exp)\s+([a-z0-9.]+)/gi, '$1($2)');
  // a lone variable before a bracket multiplies it: "x(x + 1)" is x·(x + 1), not a call of a function named x
  s = s.replace(/(^|[^A-Za-z_])([A-Za-z])\s*\(/g, '$1$2*(');
  return s;
}

export function parse(expr: string): MathNode {
  return parseFn(normalizeExpr(expr));
}

export function simplify(node: MathNode | string): MathNode {
  const n = typeof node === 'string' ? parse(node) : node;
  try { return simplifyFn(n); } catch { return n; }
}

export function rationalize(node: MathNode | string, detailed = false): any {
  const n = typeof node === 'string' ? parse(node) : node;
  return detailed ? rationalizeFn(n, {}, true) : rationalizeFn(n, {});
}

export function mathDerivative(expr: string | MathNode, v: string): MathNode {
  return derivativeFn(typeof expr === 'string' ? parse(expr) : expr, v);
}

export function evaluate(expr: string, scope: Record<string, unknown> = {}): any {
  return evaluateFn(normalizeExpr(expr), { ...scope });
}

export function evalNode(node: MathNode, scope: Record<string, number>): number {
  const v = node.evaluate({ ...scope });
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v && typeof v === 'object' && 're' in v) return Math.abs((v as any).im) < 1e-12 ? (v as any).re : NaN;
  return Number(v);
}

/** A formula the way it is written by hand: 2x² instead of 2 * x ^ 2, 3(x + 1), ln, √, x² instead of 1·x², (1/2)x instead of 1 / 2·x. It can be read back by parse. */
export function pretty(node: MathNode | string): string {
  const n = typeof node === 'string' ? parse(node) : node;
  const text = supify(n.toString({ implicit: 'show', parenthesis: 'auto' })
    .replace(/\blog\(/g, 'ln(')
    .replace(/\bsqrt\(/g, '√(').replace(/\bcbrt\(/g, '∛(').replace(/\ba(sin|cos|tan|cot|sec|csc)\(/g, 'arc$1(').replace(/\((-?\d+) \/ (\d+)\)/g, '($1/$2)')
    .replace(/ \* /g, '·')
    .replace(/(^|[(·])(-?\d+) \/ (\d+)(?=·)|(?<![\w.^])(\d+) \/ (\d+)(?=·)|·(-?\d+) \/ (\d+)(?![\w.^])/g, (_m, at, a, b, c, d, e, f) => (a ? `${at}(${a}/${b})` : c ? `(${c}/${d})` : `·(${e}/${f})`))
    .replace(/(^|[(·]|[-+] )(-?)1·(?=[a-z(√])/gi, '$1$2')
    .replace(/\+ -/g, '- '));
  // "-(4·x) - 1" → "-4·x - 1", but not "-(4·x)²"
  return text.replace(/-\(([^()+\-/]*)\)(?![⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺ᐟ^])/g, '-$1').replace(/-\(([^()+-]*)\)(?=$|[ )])/g, '-$1').replace(/-\((\d+\/\d+)\)(?=[·a-z(])/gi, '(-$1)')
    .replace(/([a-z][⁰¹²³⁴⁵⁶⁷⁸⁹⁻ᐟ]*)·(\(-?\d+\/\d+\))(?=$|[ )])/gi, '$2·$1')
    .replace(/(\d+) \/ (\d+) \/ ([a-z][⁰¹²³⁴⁵⁶⁷⁸⁹]*(?![a-z(])|\([^()]*\)[⁰¹²³⁴⁵⁶⁷⁸⁹]*)/gi, '$1 / ($2·$3)')
    .replace(/ \/ \(([a-z][⁰¹²³⁴⁵⁶⁷⁸⁹]*)\)(?![⁰¹²³⁴⁵⁶⁷⁸⁹⁻ᐟ^·a-z(])/gi, ' / $1')
    // a function keeps its dot: 5·sin(x)
    .replace(/(\d|\(-?\d+\/\d+\))·(?=[a-z](?![a-z(])|\()/gi, '$1');
}

export function hasSymbol(node: MathNode, name: string): boolean {
  return node.filter((n: any) => n.isSymbolNode && n.name === name && !(n as any)._isFnName).length > 0;
}

/** Numerical equivalence check of two expressions. */
export function equivalent(a: string | MathNode, b: string | MathNode, vars: string[] = ['x'], samples = 12): boolean {
  let na: MathNode, nb: MathNode;
  try { na = typeof a === 'string' ? parse(a) : a; nb = typeof b === 'string' ? parse(b) : b; } catch { return false; }
  let compared = 0;
  for (let i = 0; i < samples * 12 && compared < samples; i++) {
    const scope: Record<string, number> = {};
    // spread samples over medium, large and tiny magnitudes (domains like arcsin(5x)), both signs
    const phase = Math.floor(i / (samples * 4));
    const spread = [0.173, 0.9, 0.0071][phase];
    const base = phase === 2 ? 0.013 : 0.31;
    vars.forEach((v, k) => { scope[v] = base + ((i * 7 + k * 5) % 23) * spread * (i % 3 === 0 ? -1 : 1); });
    let va: number, vb: number;
    try { va = evalNode(na, scope); vb = evalNode(nb, scope); } catch { continue; }
    if (!Number.isFinite(va) || !Number.isFinite(vb)) continue;
    compared++;
    const tol = 1e-6 * Math.max(1, Math.abs(va), Math.abs(vb));
    if (Math.abs(va - vb) > tol) return false;
  }
  return compared >= Math.min(4, samples);
}

export function fmt(n: number, sig = 6): string {
  if (Number.isNaN(n)) return 'undefined';
  if (!Number.isFinite(n)) return n > 0 ? '∞' : '−∞';
  if (Math.abs(n) < 1e-12) return '0';
  if (Number.isInteger(n) && Math.abs(n) < 1e15) return String(n);
  if (Math.abs(n) >= 1e9 || Math.abs(n) < 1e-4) {
    const [m, e] = n.toExponential(Math.max(0, sig - 1)).split('e');
    return supify(`${Number(m)} × 10^${Number(e)}`);
  }
  return String(Number(n.toPrecision(sig)));
}

/** Fixed decimals, where an answer is usually rounded (a pH to 2 decimals). */
export function fixed(n: number, d = 2): string {
  return Number.isFinite(n) ? n.toFixed(d) : fmt(n);
}

/** Scientific notation as it is written by hand: 3.2 × 10⁻⁴ */
export function sci(n: number, sig = 3): string {
  if (!Number.isFinite(n) || n === 0) return fmt(n);
  const exp = Math.floor(Math.log10(Math.abs(n)));
  if (exp >= -2 && exp <= 4) return String(Number(n.toPrecision(sig)));
  const m = n / Math.pow(10, exp);
  return supify(`${Number(m.toPrecision(sig))} × 10^${exp}`);
}
