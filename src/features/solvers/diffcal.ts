// Differential Calculus solvers, step by step as they are usually taught:
// increment (three-step) method, differentiation rules, chain rule Cases A/B/C, higher-order,
// implicit differentiation, the differential and linear approximation, tangent/normal lines,
// rate of change, limits (theorems, one-sided, at infinity) and L'Hôpital's rule.
import type { MathNode } from 'mathjs';
import type { SolverResult, SolverStep } from '@/types';
import { parse, simplify, mathDerivative, evalNode, pretty, fmt, hasSymbol, rationalize } from '@/services/math';
import { toPoly, plus, times, pow, scale, varPoly, constPoly, divideByVar, atZero, polyToString, polyToExpr, polyInOrder, type Poly } from './poly';

const fail = (error: string): SolverResult => ({ ok: false, error, given: [], unknown: '', formula: '', steps: [], answer: '' });

/** The simplifier works out ln 3 and √2 as long decimals: this gives them their names back. */
function named(n: MathNode): MathNode {
  return n.transform((x: any) => {
    const v = x.isConstantNode && typeof x.value === 'number' ? Math.abs(x.value) : 0;
    if (!v || String(v).replace(/\D/g, '').length < 12) return x;
    for (let k = 2; k <= 200; k++) {
      const name = Math.abs(Math.log(k) - v) < 1e-12 ? `log(${k})` : Math.abs(Math.sqrt(k) - v) < 1e-12 ? `sqrt(${k})` : null;
      if (name) return parse(x.value < 0 ? `-(${name})` : name);
    }
    return x;
  });
}
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : Math.abs(a));
/** one variable: in the usual order when that is no longer than it was ("36x² + 32x - 9"; "15(3x - 3)⁴" stays) */
function inOrder(n: MathNode, p = toPoly(n)): MathNode {
  if (!p || new Set([...p.values()].flatMap((t) => Object.keys(t.m))).size > 1 || [...p.values()].some((t) => Math.abs(t.c * 5040 - Math.round(t.c * 5040)) > 1e-6)) return n;
  const s = polyInOrder(p);
  return s.replace(/\*/g, '').length <= pretty(n).length ? parse(s) : n;
}
/** a fraction in lowest terms with its sign and its numerator in order: 4 / (4t - 4) → 1 / (t - 1), -(10x / (x² + 1)²) → -10x / (x² + 1)² */
function lowest(n: any): MathNode {
  while (n.isParenthesisNode) n = n.content;
  if (n.isOperatorNode && n.fn === 'unaryMinus') {
    const under: any = strip(n.args[0]), top = under.isOperatorNode && under.fn === 'divide' ? toPoly(under.args[0]) : null;
    return top ? lowest(parse(`(${inOrder(parse(polyToExpr(scale(top, -1)))).toString()}) / (${under.args[1].toString()})`)) : n;
  }
  if (!n.isOperatorNode || n.fn !== 'divide') return n;
  const [a, b] = [toPoly(n.args[0]), toPoly(n.args[1])];
  const all = a && b ? [...a.values(), ...b.values()].map((t) => t.c) : [];
  const short = () => { const up = inOrder(n.args[0]); return up === n.args[0] ? n : parse(`(${up.toString()}) / (${n.args[1].toString()})`); };
  if (!a || !b || !a.size || all.some((c) => !Number.isInteger(c))) return short();
  const g = all.reduce(gcd, 0) * ([...b.values()].every((t) => t.c < 0) ? -1 : 1);
  if (g === 1) return short();
  const [top, bottom] = [a, b].map((p) => polyToExpr(scale(p, 1 / g)));
  if (top.length + bottom.length > 300) return n;
  return parse(`(${inOrder(parse(top)).toString()}) / (${inOrder(parse(bottom)).toString()})`);
}
function simp(n: MathNode): MathNode {
  return inOrder(lowest(named(simplify(n))));
}

/** p ÷ q for one variable when nothing is left over */
function divide(p: Poly, q: Poly, v: string): Poly | null {
  const deg = (x: Poly) => Math.max(...[...x.values()].map((t) => t.m[v] ?? 0)), lead = (x: Poly, n: number) => [...x.values()].find((t) => (t.m[v] ?? 0) === n)?.c ?? 0;
  const dq = deg(q), out: Poly = new Map();
  let rest = p;
  while (rest.size) {
    const n = deg(rest) - dq;
    if (n < 0) return null;
    const one = n ? scale(pow(varPoly(v), n), lead(rest, n + dq) / lead(q, dq)) : constPoly(lead(rest, dq) / lead(q, dq));
    one.forEach((t, k) => out.set(k, t));
    rest = plus(rest, times(one, q), -1);
    if (rest.size && deg(rest) >= n + dq) return null;
  }
  return out;
}
/** the derivative of one polynomial over another, as (v·u′ − u·v′) / v² with everything cancelled that can be */
function quotient(node: any, v: string): MathNode | null {
  while (node.isParenthesisNode) node = node.content;
  if (!node.isOperatorNode || node.fn !== 'divide') return null;
  const [a, b] = [toPoly(node.args[0]), toPoly(node.args[1])];
  if (!a || !b || [...a.values(), ...b.values()].some((t) => Object.keys(t.m).some((x) => x !== v)) || ![...b.values()].some((t) => t.m[v])) return null;
  const slope = (p: Poly) => { let r: Poly = new Map(); p.forEach((t) => { const n = t.m[v] ?? 0; if (n) r = plus(r, n > 1 ? scale(pow(varPoly(v), n - 1), t.c * n) : constPoly(t.c)); }); return r; };
  let top = plus(times(b, slope(a)), times(a, slope(b)), -1), left = 2;
  for (let q = divide(top, b, v); top.size && left && q; q = divide(top, b, v)) { top = q; left--; }
  const up = polyToExpr(top), down = node.args[1].toString();
  if (up.length + down.length > 300) return null;
  if (!top.size || !left) return inOrder(parse(up));
  if (b.size === 1) {
    // powers of x that are above and below: -2x / x⁴ → -2 / x³
    const under = left === 2 ? times(b, b) : b, low = (p: Poly) => Math.min(...[...p.values()].map((t) => t.m[v] ?? 0)), k = Math.min(low(top), low(under));
    const by = k ? pow(varPoly(v), k) : null, [t, u] = by ? [divide(top, by, v), divide(under, by, v)] : [top, under];
    if (t && u) return lowest(parse(`(${inOrder(parse(polyToExpr(t))).toString()}) / (${polyToExpr(u)})`));
  }
  const one = `(${down})${left === 2 ? '^2' : ''}`;
  return lowest(parse(`(${inOrder(parse(up)).toString()}) / (${one})`));
}

export function d(expr: string | MathNode, v = 'x'): MathNode {
  const node = typeof expr === 'string' ? parse(expr) : expr;
  return quotient(node, v) ?? simp(mathDerivative(node, v));
}

/** Show small rational numbers as fractions. */
export function nice(n: number): string {
  if (!Number.isFinite(n)) return fmt(n);
  const r = Math.round(n);
  if (Math.abs(n - r) < 1e-9) return String(r);
  for (let q = 2; q <= 100; q++) {
    const p = n * q;
    if (Math.abs(p - Math.round(p)) < 1e-8) return `${Math.round(p)}/${q}`;
  }
  return fmt(n);
}

// ---------------- rule explanations ----------------
const FN_RULES: Record<string, string> = {
  sin: 'd/dx sin u = cos u · du/dx',
  cos: 'd/dx cos u = −sin u · du/dx',
  tan: 'd/dx tan u = sec²u · du/dx',
  cot: 'd/dx cot u = −csc²u · du/dx',
  sec: 'd/dx sec u = sec u tan u · du/dx',
  csc: 'd/dx csc u = −csc u cot u · du/dx',
  asin: 'd/dx arcsin u = (du/dx) / √(1 − u²)',
  acos: 'd/dx arccos u = −(du/dx) / √(1 − u²)',
  atan: 'd/dx arctan u = (du/dx) / (1 + u²)',
  acot: 'd/dx arccot u = −(du/dx) / (1 + u²)',
  asec: 'd/dx arcsec u = (du/dx) / (u√(u² − 1))',
  acsc: 'd/dx arccsc u = −(du/dx) / (u√(u² − 1))',
  sinh: 'd/dx sinh u = cosh u · du/dx',
  cosh: 'd/dx cosh u = sinh u · du/dx',
  tanh: 'd/dx tanh u = sech²u · du/dx',
  coth: 'd/dx coth u = −csch²u · du/dx',
  sech: 'd/dx sech u = −sech u tanh u · du/dx',
  csch: 'd/dx csch u = −csch u coth u · du/dx',
  log: 'd/dx ln u = (du/dx) / u',
  log10: 'd/dx log₁₀ u = (du/dx) / (u ln 10)',
  exp: 'd/dx eᵘ = eᵘ · du/dx',
  sqrt: 'd/dx √u = (du/dx) / (2√u)',
  cbrt: 'd/dx ∛u = (du/dx) / (3∛u²)',
  abs: 'd/dx |u| = (u/|u|) · du/dx',
};

/** in brackets when it has several parts or a minus sign */
export const box = (n: MathNode) => { const s = pretty(n); return /[-+/ ]/.test(s) && !/^[a-z√∛]*\([^()]*\)[⁰¹²³⁴⁵⁶⁷⁸⁹⁻ᐟ]*$/i.test(s) ? `(${s})` : s; };
const squared = (n: MathNode) => { const s = pretty(n); return /^[a-z]$/i.test(s) ? `${s}²` : /^\(.*\)$/.test(box(n)) ? `${box(n)}²` : `(${s})²`; };
const FN_NAMES: Record<string, string> = { log: 'ln', log10: 'log₁₀', exp: 'eᵘ', sqrt: 'Square root', cbrt: 'Cube root', abs: 'Absolute value' };
function strip(n: any): any { return n.type === 'ParenthesisNode' ? strip(n.content) : n; }

function explain(node0: MathNode, v: string, steps: SolverStep[], depth: number) {
  const n: any = strip(node0);
  if (depth > 5 || steps.length > 14) return;
  /** pieces: the rule with everything put in, before it is worked out */
  const show = (title: string, detail: string, pieces?: () => string) => {
    const all = pretty(d(n, v));
    let mid = '';
    try { mid = pieces?.() ?? ''; } catch { /* only the result */ }
    steps.push({ title, detail, math: `d/d${v}[${pretty(n)}] = ${mid && mid !== all && mid.length < 160 ? `${mid} = ` : ''}${all}` });
  };
  if (!hasSymbol(n, v)) { if (depth === 0) show('Constant rule', 'The derivative of a constant is 0.'); return; }
  if (n.type === 'SymbolNode') return;
  if (n.type === 'OperatorNode') {
    const [a, b] = n.args.map(strip);
    switch (n.fn) {
      case 'unaryMinus': explain(a, v, steps, depth); return;
      case 'add': case 'subtract':
        show('Sum / difference rule', 'Differentiate term by term: d(u ± v) = du ± dv.', () => `${pretty(d(a, v))} ${n.fn === 'add' ? '+' : '−'} ${box(d(b, v))}`);
        explain(a, v, steps, depth + 1); explain(b, v, steps, depth + 1); return;
      case 'multiply':
        if (!hasSymbol(a, v) || !hasSymbol(b, v)) {
          show('Constant multiple rule', 'd(cu) = c · du — keep the constant, differentiate the rest.', () => (hasSymbol(a, v) ? `${box(b)}·${box(d(a, v))}` : `${box(a)}·${box(d(b, v))}`));
          explain(hasSymbol(a, v) ? a : b, v, steps, depth + 1); return;
        }
        show('Product rule', 'd(uv) = u·dv + v·du', () => `${box(a)}·${box(d(b, v))} + ${box(b)}·${box(d(a, v))}`);
        explain(a, v, steps, depth + 1); explain(b, v, steps, depth + 1); return;
      case 'divide':
        if (!hasSymbol(b, v)) { show('Constant multiple rule', 'Dividing by a constant c is multiplying by 1/c.'); explain(a, v, steps, depth + 1); return; }
        if (!hasSymbol(a, v)) { show('Quotient rule (constant numerator)', 'd(c/v) = −c·dv / v²', () => `−${box(a)}·${box(d(b, v))} / ${squared(b)}`); explain(b, v, steps, depth + 1); return; }
        show('Quotient rule', 'd(u/v) = (v·du − u·dv) / v²', () => `(${box(b)}·${box(d(a, v))} − ${box(a)}·${box(d(b, v))}) / ${squared(b)}`);
        explain(a, v, steps, depth + 1); explain(b, v, steps, depth + 1); return;
      case 'pow': {
        const baseHas = hasSymbol(a, v), expHas = hasSymbol(b, v);
        if (baseHas && !expHas) {
          if (a.type === 'SymbolNode') show('Power rule', 'd(xⁿ) = n·xⁿ⁻¹');
          else { show('Power of a function (chain rule)', 'd(uⁿ) = n·uⁿ⁻¹ · du', () => {
            const e = evalNode(b, {});
            return `${pretty(parse(`(${nice(e)})*(${a.toString()})${Math.abs(e - 2) < 1e-9 ? '' : `^(${nice(e - 1)})`}`))}·${box(d(a, v))}`;
          }); explain(a, v, steps, depth + 1); }
          return;
        }
        if (!baseHas && expHas) {
          show(strip(a).type === 'SymbolNode' && strip(a).name === 'e' ? 'Exponential rule' : 'Exponential rule (base a)',
            strip(a).name === 'e' ? 'd(eᵘ) = eᵘ · du' : 'd(aᵘ) = aᵘ · ln a · du', () => `${pretty(n)}${strip(a).name === 'e' ? '' : `·ln(${pretty(a)})`}·${box(d(b, v))}`);
          explain(b, v, steps, depth + 1); return;
        }
        show('Logarithmic differentiation', 'y = u^v → ln y = v ln u, then differentiate both sides.');
        return;
      }
    }
  }
  if (n.type === 'FunctionNode') {
    const name = n.fn.name;
    const arg = strip(n.args[0]);
    const rule = FN_RULES[name] ?? `Derivative of ${name}`;
    const chain = arg.type !== 'SymbolNode';
    const title = FN_NAMES[name] ?? name.replace(/^a(?=sin|cos|tan|cot|sec|csc)/, 'arc');
    show(chain ? `${title} rule with chain rule` : `${title} rule`, rule + (chain ? `, where u = ${pretty(arg)}` : ''));
    if (chain) explain(arg, v, steps, depth + 1);
  }
}

export function derivative(expr: string, v = 'x', order = 1): SolverResult {
  let node: MathNode;
  try { node = parse(expr); } catch (e) { return fail(`I couldn't read that expression: ${(e as Error).message}`); }
  const steps: SolverStep[] = [];
  explain(node, v, steps, 0);
  let cur = node;
  const results: string[] = [];
  for (let i = 1; i <= order; i++) {
    try { cur = d(cur, v); } catch (e) { return fail((e as Error).message); }
    results.push(pretty(cur));
    if (order > 1) steps.push({ title: `${ordinal(i)} derivative`, detail: i === 1 ? 'Apply the rules above.' : `Differentiate the ${ordinal(i - 1)} derivative again.`, math: `${primes(i)} = ${pretty(cur)}` });
  }
  if (order === 1) steps.push({ title: 'Simplify', detail: 'Combine the pieces.', math: `dy/d${v} = ${results[0]}` });
  return {
    ok: true,
    given: [{ label: 'y', value: pretty(node) }],
    unknown: order === 1 ? `dy/d${v}` : `derivatives up to order ${order}`,
    formula: order === 1 ? 'Differentiation rules' : 'Differentiate repeatedly',
    steps,
    answer: order === 1 ? `y′ = ${results[0]}` : results.map((r, i) => `${primes(i + 1)} = ${r}`).join('\n'),
  };
}

const ordinal = (n: number) => ['zeroth', 'first', 'second', 'third', 'fourth', 'fifth'][n] ?? `${n}th`;
const primes = (n: number) => (n <= 3 ? `y${'′'.repeat(n)}` : `y⁽${n}⁾`);

// ---------------- increment (three-step) method ----------------
export function incrementMethod(expr: string, v = 'x'): SolverResult {
  let f: MathNode;
  try { f = parse(expr); } catch (e) { return fail((e as Error).message); }
  const H = 'h';
  const shifted = f.transform((n: any) => (n.isSymbolNode && n.name === v ? parse(`(${v} + ${H})`) : n));
  const disp = { [H]: 'Δx' };
  const steps: SolverStep[] = [];
  const fx = toPoly(f);
  const fxh = toPoly(shifted);
  const answer = pretty(d(f, v));
  if (fx && fxh) {
    const dy = plus(fxh, fx, -1);
    const q = divideByVar(dy, H);
    steps.push({ title: 'Step 1: Replace x with x + Δx', detail: 'y + Δy = f(x + Δx), then expand.', math: `y + Δy = ${polyToString(fxh, disp, [v, H])}` });
    steps.push({ title: 'Step 2: Subtract y = f(x)', detail: 'Δy = f(x + Δx) − f(x)', math: `Δy = ${polyToString(dy, disp, [v, H])}` });
    if (q) {
      steps.push({ title: 'Step 3: Divide by Δx', detail: 'Every term has a factor of Δx.', math: `Δy/Δx = ${polyToString(q, disp, [v, H])}` });
      steps.push({ title: 'Step 4: Let Δx → 0', detail: 'Terms that still contain Δx vanish.', math: `dy/dx = lim(Δx→0) Δy/Δx = ${polyToString(atZero(q, H), disp, [v])}` });
    }
  } else {
    // rational / radical functions: show the structure and verify numerically
    const dyNode = parse(`(${shifted.toString()}) - (${f.toString()})`);
    let combined = '';
    try { const r = rationalize(dyNode, true); combined = `${pretty(r.numerator)} / (${pretty(r.denominator)})`; } catch { combined = pretty(dyNode); }
    combined = combined.replace(/\bh\b/g, 'Δx');
    steps.push({ title: 'Step 1: Replace x with x + Δx', detail: 'y + Δy = f(x + Δx)', math: `y + Δy = ${pretty(shifted).replace(/\bh\b/g, 'Δx')}` });
    steps.push({ title: 'Step 2: Subtract y = f(x)', detail: 'Combine into a single fraction (or rationalize the numerator for radicals).', math: `Δy = ${combined}` });
    steps.push({ title: 'Step 3: Divide by Δx', detail: 'After combining, Δx in the numerator cancels with the Δx you divide by.', math: 'Δy/Δx = [f(x + Δx) − f(x)] / Δx' });
    steps.push({ title: 'Step 4: Let Δx → 0', detail: 'Substitute Δx = 0 in what remains.', math: `dy/dx = ${answer}` });
  }
  return {
    ok: true,
    given: [{ label: 'y = f(x)', value: pretty(f) }],
    unknown: 'dy/dx by the increment method',
    formula: "y′ = f′(x) = lim(Δx→0) [f(x + Δx) − f(x)] / Δx",
    steps,
    answer: `dy/dx = ${answer}`,
  };
}

// ---------------- tangent & normal lines ----------------
export function tangentNormal(expr: string, x0: number, v = 'x'): SolverResult {
  let f: MathNode;
  try { f = parse(expr); } catch (e) { return fail((e as Error).message); }
  const fp = d(f, v);
  const y0 = evalNode(f, { [v]: x0 });
  const m = evalNode(fp, { [v]: x0 });
  if (!Number.isFinite(y0)) return fail(`f(${x0}) is undefined`);
  const steps: SolverStep[] = [
    { title: 'Find the point of tangency', detail: `Substitute x = ${nice(x0)} into f(x).`, math: `y₀ = f(${nice(x0)}) = ${nice(y0)}  →  (${nice(x0)}, ${nice(y0)})` },
    { title: 'Differentiate', detail: 'The slope of the tangent line is f′(x₀).', math: `f′(x) = ${pretty(fp)}` },
    { title: 'Slope at the point', detail: `Substitute x = ${nice(x0)} into f′(x).`, math: `m = f′(${nice(x0)}) = ${nice(m)}` },
  ];
  let tangent: string, normal: string;
  const b = y0 - m * x0;
  if (!Number.isFinite(m)) {
    tangent = `x = ${nice(x0)}`; normal = `y = ${nice(y0)}`;
  } else {
    tangent = lineStr(m, b);
    steps.push({ title: 'Tangent line (point-slope form)', detail: 'y − y₀ = m(x − x₀)', math: `y − ${paren(y0)} = ${coef(m)}(x − ${paren(x0)})  →  ${tangent}` });
    if (Math.abs(m) < 1e-12) normal = `x = ${nice(x0)}`;
    else {
      const mn = -1 / m;
      normal = lineStr(mn, y0 - mn * x0);
      steps.push({ title: 'Normal line', detail: 'The normal is perpendicular: its slope is −1/m.', math: `m⊥ = ${nice(mn)}  →  y − ${paren(y0)} = ${coef(mn)}(x − ${paren(x0)})  →  ${normal}` });
    }
  }
  return {
    ok: true,
    given: [{ label: 'f(x)', value: pretty(f) }, { label: 'x₀', value: nice(x0) }],
    unknown: 'slope, tangent line and normal line',
    formula: 'm = f′(x₀);  y − y₀ = m(x − x₀);  m⊥ = −1/m',
    steps,
    answer: `Slope m = ${nice(m)}\nTangent: ${tangent}\nNormal: ${normal}`,
  };
}

/** a number in front of something: 4, (1/4) */
const coef = (n: number) => (nice(n).includes('/') ? `(${nice(n)})` : nice(n));
const paren = (n: number) => (n < 0 ? `(${nice(n)})` : nice(n));
function lineStr(m: number, b: number) {
  const mm = Math.abs(m - 1) < 1e-12 ? 'x' : Math.abs(m + 1) < 1e-12 ? '−x' : `${coef(m)}x`;
  if (Math.abs(m) < 1e-12) return `y = ${nice(b)}`;
  if (Math.abs(b) < 1e-12) return `y = ${mm}`;
  return `y = ${mm} ${b < 0 ? '−' : '+'} ${nice(Math.abs(b))}`;
}

// ---------------- implicit differentiation ----------------
function splitEquation(eq: string): MathNode {
  const parts = eq.split('=');
  if (parts.length > 2) throw new Error('Use a single "=" sign');
  return parts.length === 2 ? parse(`(${parts[0]}) - (${parts[1]})`) : parse(eq);
}

export function implicit(eq: string, point?: { x: number; y: number }): SolverResult {
  let F: MathNode;
  try { F = splitEquation(eq); } catch (e) { return fail((e as Error).message); }
  const Fx = d(F, 'x');
  const Fy = d(F, 'y');
  const dydx = simp(parse(`-(${Fx.toString()}) / (${Fy.toString()})`));
  const steps: SolverStep[] = [
    { title: 'Step 1: Differentiate both sides with respect to x', detail: "Treat y as a function of x: every y-term gets a factor y′ (chain rule).", math: `(${pretty(Fx)}) + (${pretty(Fy)})·y′ = 0` },
    { title: 'Step 2: Collect the y′ terms on one side', detail: 'Move every term without y′ to the other side.', math: `(${pretty(Fy)})·y′ = −(${pretty(Fx)})` },
    { title: 'Step 3: Factor out y′ and solve', detail: 'Divide by the coefficient of y′.', math: `y′ = ${pretty(dydx)}` },
  ];
  let answer = `dy/dx = ${pretty(dydx)}`;
  if (point) {
    const m = evalNode(dydx, point);
    steps.push({ title: 'Evaluate at the point', detail: `Substitute x = ${nice(point.x)}, y = ${nice(point.y)}.`, math: `y′ = ${nice(m)}` });
    answer += `\nAt (${nice(point.x)}, ${nice(point.y)}): slope = ${nice(m)}`;
  }
  return { ok: true, given: [{ label: 'Equation', value: eq }], unknown: 'dy/dx', formula: 'Differentiate both sides, collect y′, solve', steps, answer };
}

// ---------------- chain rule cases ----------------
/** Case A: y = f(w), x = g(w) → dy/dx = (dy/dw)/(dx/dw). */
export function chainCaseA(yExpr: string, xExpr: string, param = 't'): SolverResult {
  try {
    const dy = d(yExpr, param), dx = d(xExpr, param);
    const r = simp(parse(`(${dy.toString()}) / (${dx.toString()})`));
    return {
      ok: true,
      given: [{ label: 'y', value: pretty(yExpr) }, { label: 'x', value: pretty(xExpr) }],
      unknown: 'dy/dx', formula: `Case A: dy/dx = (dy/d${param}) ÷ (dx/d${param})`,
      steps: [
        { title: `Differentiate y with respect to ${param}`, detail: '', math: `dy/d${param} = ${pretty(dy)}` },
        { title: `Differentiate x with respect to ${param}`, detail: '', math: `dx/d${param} = ${pretty(dx)}` },
        { title: 'Divide', detail: `The answer is in terms of ${param}.`, math: `dy/dx = (${pretty(dy)}) / (${pretty(dx)}) = ${pretty(r)}` },
      ],
      answer: `dy/dx = ${pretty(r)}`,
    };
  } catch (e) { return fail((e as Error).message); }
}

/** Case B: y = f(u), u = g(x) → dy/dx = dy/du · du/dx (answer in terms of x). */
export function chainCaseB(yExpr: string, uExpr: string, inner = 'u'): SolverResult {
  try {
    const dy = d(yExpr, inner), du = d(uExpr, 'x');
    const prod = parse(`(${dy.toString()}) * (${du.toString()})`);
    const sub = simp(prod.transform((n: any) => (n.isSymbolNode && n.name === inner ? parse(`(${uExpr})`) : n)));
    const second = d(sub, 'x');
    return {
      ok: true,
      given: [{ label: 'y', value: pretty(yExpr) }, { label: inner, value: pretty(uExpr) }],
      unknown: 'dy/dx (and d²y/dx²)', formula: `Case B: dy/dx = (dy/d${inner})·(d${inner}/dx)`,
      steps: [
        { title: `Differentiate y with respect to ${inner}`, detail: '', math: `dy/d${inner} = ${pretty(dy)}` },
        { title: `Differentiate ${inner} with respect to x`, detail: '', math: `d${inner}/dx = ${pretty(du)}` },
        { title: 'Multiply', detail: `Then substitute ${inner} = ${pretty(uExpr)} so the answer is in terms of x.`, math: `dy/dx = (${pretty(dy)})(${pretty(du)}) = ${pretty(sub)}` },
        { title: 'Second derivative (if asked)', detail: 'Differentiate dy/dx with respect to x.', math: `d²y/dx² = ${pretty(second)}` },
      ],
      answer: `dy/dx = ${pretty(sub)}\nd²y/dx² = ${pretty(second)}`,
    };
  } catch (e) { return fail((e as Error).message); }
}

/** Case C: x = f(y) → dy/dx = 1 / (dx/dy). */
export function chainCaseC(xExpr: string, point?: { x: number; y: number }): SolverResult {
  try {
    const dx = d(xExpr, 'y');
    const r = simp(parse(`1 / (${dx.toString()})`));
    const steps: SolverStep[] = [
      { title: 'Differentiate x with respect to y', detail: '', math: `dx/dy = ${pretty(dx)}` },
      { title: 'Take the reciprocal', detail: 'dy/dx = 1 ÷ (dx/dy)', math: `dy/dx = ${pretty(r)}` },
    ];
    let answer = `dy/dx = ${pretty(r)}`;
    if (point) {
      const m = evalNode(r, point);
      steps.push({ title: 'Slope at the point', detail: `Substitute y = ${nice(point.y)}.`, math: `m = ${nice(m)}` });
      const b = point.y - m * point.x;
      steps.push({ title: 'Tangent line', detail: 'y − y₀ = m(x − x₀)', math: lineStr(m, b) });
      answer += `\nm = ${nice(m)};  tangent: ${lineStr(m, b)}`;
    }
    return { ok: true, given: [{ label: 'x', value: pretty(xExpr) }], unknown: 'dy/dx', formula: 'Case C: dy/dx = 1 / (dx/dy)', steps, answer };
  } catch (e) { return fail((e as Error).message); }
}

// ---------------- the differential ----------------
export function differential(expr: string, x?: number, dx?: number): SolverResult {
  let f: MathNode;
  try { f = parse(expr); } catch (e) { return fail((e as Error).message); }
  const fp = d(f, 'x');
  const steps: SolverStep[] = [
    { title: 'Differentiate', detail: 'Find f′(x).', math: `f′(x) = ${pretty(fp)}` },
    { title: 'Write the differential', detail: 'dy = f′(x) dx', math: `dy = (${pretty(fp)}) dx` },
  ];
  let answer = `dy = (${pretty(fp)}) dx`;
  if (x !== undefined && dx !== undefined) {
    const fx = evalNode(f, { x });
    const m = evalNode(fp, { x });
    const dy = m * dx;
    steps.push({ title: 'Substitute x and dx', detail: `x = ${nice(x)}, dx = ${fmt(dx)}`, math: `dy = (${fmt(m)})(${fmt(dx)}) = ${fmt(dy)}` });
    steps.push({ title: 'Local linear approximation', detail: 'f(x + dx) ≈ f(x) + dy', math: `f(${fmt(x + dx)}) ≈ ${fmt(fx)} ${dy < 0 ? '−' : '+'} ${fmt(Math.abs(dy))} = ${fmt(fx + dy)}` });
    answer += `\ndy = ${fmt(dy)}\nf(${fmt(x + dx)}) ≈ ${fmt(fx + dy)}  (actual ${fmt(evalNode(f, { x: x + dx }))})`;
  }
  return { ok: true, given: [{ label: 'y = f(x)', value: pretty(f) }], unknown: 'dy', formula: 'dy = f′(x) dx;  f(x + dx) ≈ f(x) + f′(x) dx', steps, answer };
}

// ---------------- rate of change ----------------
export function rateOfChange(expr: string, v: string, at: number): SolverResult {
  let f: MathNode;
  try { f = parse(expr); } catch (e) { return fail((e as Error).message); }
  const fp = d(f, v);
  const r = evalNode(fp, { [v]: at });
  return {
    ok: true,
    given: [{ label: 'Function', value: pretty(f) }, { label: v, value: nice(at) }],
    unknown: `instantaneous rate of change when ${v} = ${nice(at)}`,
    formula: `rate = d/d${v} evaluated at ${v} = ${nice(at)}`,
    steps: [
      { title: `Differentiate with respect to ${v}`, detail: '', math: `f′(${v}) = ${pretty(fp)}` },
      { title: 'Substitute', detail: `${v} = ${nice(at)}`, math: `rate = ${nice(r)}` },
    ],
    answer: `Rate = ${nice(r)}`,
  };
}

// ---------------- limits ----------------
type Approach = number | 'inf' | '-inf';

function quotientParts(n: any): [MathNode, MathNode] | null {
  n = strip(n);
  if (n.type === 'OperatorNode' && n.fn === 'divide') return [n.args[0], n.args[1]];
  return null;
}

function numericLimit(f: MathNode, v: string, a: Approach, side: 'both' | 'left' | 'right' = 'both') {
  const ev = (x: number) => { try { return evalNode(f, { [v]: x }); } catch { return NaN; } };
  if (a === 'inf' || a === '-inf') {
    const s = a === 'inf' ? 1 : -1;
    const vals = [1e4, 1e6, 1e8].map((x) => ev(s * x));
    return judge(vals);
  }
  const hs = [1e-3, 1e-5, 1e-7];
  const right = judge(hs.map((h) => ev(a + h)));
  const left = judge(hs.map((h) => ev(a - h)));
  if (side === 'left') return left;
  if (side === 'right') return right;
  if (left.kind === right.kind && (left.kind !== 'finite' || Math.abs(left.value - right.value) < 1e-3 * Math.max(1, Math.abs(left.value)))) return right;
  return { kind: 'dne' as const, value: NaN, left, right };
}

function judge(vals: number[]): { kind: 'finite' | 'inf' | '-inf' | 'dne'; value: number; left?: any; right?: any } {
  if (vals.some((v) => Number.isNaN(v))) return { kind: 'dne', value: NaN };
  const last = vals[vals.length - 1];
  if (Math.abs(last) > 1e6 && Math.abs(last) > Math.abs(vals[0]) * 10) return { kind: last > 0 ? 'inf' : '-inf', value: last };
  if (Math.abs(vals[1] - last) < 1e-3 * Math.max(1, Math.abs(last))) return { kind: 'finite', value: last };
  return { kind: 'dne', value: NaN };
}

function showLimit(r: { kind: string; value: number }) {
  return r.kind === 'finite' ? nice(Number(r.value.toPrecision(10))) : r.kind === 'inf' ? '∞' : r.kind === '-inf' ? '−∞' : 'does not exist';
}

export function limit(expr: string, v: string, a: Approach, side: 'both' | 'left' | 'right' = 'both'): SolverResult {
  let f: MathNode;
  try { f = parse(expr); } catch (e) { return fail((e as Error).message); }
  const aStr = a === 'inf' ? '∞' : a === '-inf' ? '−∞' : nice(a) + (side === 'left' ? '⁻' : side === 'right' ? '⁺' : '');
  const steps: SolverStep[] = [];
  const given = [{ label: 'f(' + v + ')', value: pretty(f) }, { label: v + ' →', value: aStr }];
  const unknown = `lim(${v}→${aStr}) f(${v})`;

  if (typeof a === 'number') {
    let direct = NaN;
    try { direct = evalNode(f, { [v]: a }); } catch { /* */ }
    const parts = quotientParts(f);
    if (Number.isFinite(direct) && side === 'both') {
      steps.push({ title: 'Direct substitution', detail: `The limit theorems let us substitute ${v} = ${nice(a)} when the result is defined.`, math: `f(${nice(a)}) = ${nice(direct)}` });
      return { ok: true, given, unknown, formula: 'Limit theorems: lim f(x) = f(a) when f is continuous at a', steps, answer: `${unknown} = ${nice(direct)}` };
    }
    if (parts) {
      let [num, den] = parts;
      const nv = evalNode(num, { [v]: a }), dv = evalNode(den, { [v]: a });
      if (Math.abs(nv) < 1e-12 && Math.abs(dv) < 1e-12) {
        steps.push({ title: 'Substitute first', detail: 'Direct substitution gives 0/0, an indeterminate form.', math: `${pretty(num)} → 0,  ${pretty(den)} → 0` });
        // factoring for rational functions
        try {
          const g = simp(parse(`(${num.toString()}) / (${den.toString()})`));
          const gv = evalNode(g, { [v]: a });
          if (Number.isFinite(gv) && quotientParts(g)?.toString() !== parts.toString()) {
            steps.push({ title: 'Factor and cancel', detail: `Cancel the common factor (${v} − ${paren(a)}) and substitute again.`, math: `${pretty(g)} → ${nice(gv)}` });
            return { ok: true, given, unknown, formula: 'Factor, cancel the common factor, then substitute', steps, answer: `${unknown} = ${nice(gv)}` };
          }
        } catch { /* */ }
        for (let k = 1; k <= 4; k++) {
          num = d(num, v); den = d(den, v);
          const n2 = evalNode(num, { [v]: a }), d2 = evalNode(den, { [v]: a });
          steps.push({ title: `L'Hôpital's rule${k > 1 ? ` (again, ×${k})` : ''}`, detail: 'Differentiate the numerator and the denominator separately.', math: `lim [${pretty(num)}] / [${pretty(den)}]` });
          if (!(Math.abs(n2) < 1e-12 && Math.abs(d2) < 1e-12)) {
            if (Math.abs(d2) < 1e-12) break;
            const val = n2 / d2;
            steps.push({ title: 'Substitute', detail: '', math: `${nice(n2)} / ${nice(d2)} = ${nice(val)}` });
            return { ok: true, given, unknown, formula: "L'Hôpital: lim f/g = lim f′/g′ for 0/0 or ∞/∞", steps, answer: `${unknown} = ${nice(val)}` };
          }
        }
      } else if (Math.abs(dv) < 1e-12) {
        steps.push({ title: 'Substitute first', detail: 'Non-zero numerator over zero: the function grows without bound. Check each side.', math: `${nice(nv)} / 0` });
      }
    }
  } else {
    // at infinity: compare degrees for rational functions (divide by the highest power)
    try {
      const r = rationalize(f, true);
      if (r.variables?.length === 1 && r.variables[0] === v) {
        const cn = rationalize(r.numerator, true).coefficients as number[];
        const cd = rationalize(r.denominator, true).coefficients as number[];
        const dn = (cn?.length ?? 1) - 1, dd = (cd?.length ?? 1) - 1;
        if (cn && cd) {
          steps.push({ title: 'Compare degrees', detail: `Divide numerator and denominator by the highest power of ${v}; terms like c/${v}ⁿ → 0.`, math: `degree of numerator = ${dn}, degree of denominator = ${dd}` });
          let ans: string;
          if (dn < dd) ans = '0';
          else if (dn === dd) ans = nice(cn[dn] / cd[dd]);
          else {
            const sign = Math.sign(cn[dn] / cd[dd]) * (a === '-inf' && (dn - dd) % 2 === 1 ? -1 : 1);
            ans = sign > 0 ? '∞' : '−∞';
          }
          steps.push({ title: 'Conclude', detail: dn < dd ? 'Bottom-heavy → 0.' : dn === dd ? 'Same degree → ratio of leading coefficients.' : 'Top-heavy → grows without bound.', math: `${unknown} = ${ans}` });
          return { ok: true, given, unknown, formula: 'Divide every term by the highest power of x', steps, answer: `${unknown} = ${ans}` };
        }
      }
    } catch { /* not rational */ }
  }
  const nl = numericLimit(f, v, a, side);
  if (nl.kind === 'dne' && 'left' in nl && nl.left) {
    steps.push({ title: 'One-sided limits', detail: 'The left- and right-hand limits must agree for the limit to exist.', math: `left: ${showLimit(nl.left)},  right: ${showLimit(nl.right)}` });
  } else {
    steps.push({ title: 'Approach numerically', detail: `Evaluate f(${v}) closer and closer to ${aStr}.`, math: `f(${v}) → ${showLimit(nl)}` });
  }
  return { ok: true, given, unknown, formula: 'One-sided limits / numerical approach', steps, answer: `${unknown} = ${showLimit(nl)}` };
}

// ---------------- function review ----------------
export function evaluateFunction(expr: string, at: string): SolverResult {
  try {
    const f = parse(expr);
    const sub = f.transform((n: any) => (n.isSymbolNode && n.name === 'x' ? parse(`(${at})`) : n));
    const s = simplify(sub);
    let num = '';
    try { const val = evalNode(s, {}); if (Number.isFinite(val)) num = nice(val); } catch { /* symbolic */ }
    return {
      ok: true, given: [{ label: 'f(x)', value: pretty(f) }, { label: 'x', value: at }], unknown: `f(${at})`, formula: 'Replace every x with the input',
      steps: [
        { title: 'Substitute', detail: `Replace x with (${at}).`, math: `f(${at}) = ${pretty(sub)}` },
        { title: 'Simplify', detail: '', math: `= ${num || pretty(s)}` },
      ],
      answer: `f(${at}) = ${num || pretty(s)}`,
    };
  } catch (e) { return fail((e as Error).message); }
}

export function composite(fExpr: string, gExpr: string): SolverResult {
  try {
    const f = parse(fExpr), g = parse(gExpr);
    const fog = simplify(f.transform((n: any) => (n.isSymbolNode && n.name === 'x' ? parse(`(${gExpr})`) : n)));
    const gof = simplify(g.transform((n: any) => (n.isSymbolNode && n.name === 'x' ? parse(`(${fExpr})`) : n)));
    const dfog = d(fog, 'x');
    return {
      ok: true, given: [{ label: 'f(x)', value: pretty(f) }, { label: 'g(x)', value: pretty(g) }], unknown: '(f∘g)(x), (g∘f)(x), (f∘g)′(x)',
      formula: '(f∘g)(x) = f(g(x));  (f∘g)′(x) = f′(g(x))·g′(x)',
      steps: [
        { title: '(f∘g)(x) = f(g(x))', detail: 'Put g(x) inside f.', math: pretty(fog) },
        { title: '(g∘f)(x) = g(f(x))', detail: 'Put f(x) inside g.', math: pretty(gof) },
        { title: 'Chain rule', detail: '(f∘g)′(x) = f′(g(x)) · g′(x)', math: pretty(dfog) },
      ],
      answer: `(f∘g)(x) = ${pretty(fog)}\n(g∘f)(x) = ${pretty(gof)}\n(f∘g)′(x) = ${pretty(dfog)}`,
    };
  } catch (e) { return fail((e as Error).message); }
}
