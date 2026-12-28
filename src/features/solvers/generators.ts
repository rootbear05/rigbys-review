// Built-in problem makers for common methods (calculus, chemistry, number and statistics, quantum physics). A topic names the ones
// that fit it; every problem has new numbers, steps that can be checked, and hints.
import type { Difficulty, Hint, ProblemData, Question, SolveStep, SolverResult } from '@/types';
import { rng, randInt, pick, shuffle, withUnit } from '@/utils';
import { parse, pretty, evalNode, fixed, sci, fmt } from '@/services/math';
import type { MathNode } from 'mathjs';
import { polyInOrder, toPoly } from './poly';
import * as D from './diffcal';
import * as C from './chem';
import * as M from './mmw';
import { quantum } from './quantum';

type R = () => number;

export interface GenOut {
  prompt: string;
  kind: ProblemData['answerKind'];
  answer: string;
  tolerance?: number;
  unit?: string;
  variable?: string;
  steps: SolveStep[];
  formula: string;
  concept: string;          // the "concept" hint
  explanation: string;
  mistakes?: string;
  objective?: string;
  choices?: string[];       // a text answer that is one of a few words
  wrong?: number[];         // what comes out of the usual mistakes
  solver?: SolverResult;    // full worked solution
}

type Gen = (r: R, diff: Difficulty) => GenOut;

const nz = (r: R, lo: number, hi: number) => { let v = 0; while (v === 0) v = randInt(r, lo, hi); return v; };
const term = (c: number, p: number, v = 'x') => (p === 0 ? `${c}` : `${c}*${v}${p === 1 ? '' : `^${p}`}`);
function polyExpr(r: R, deg: number, v = 'x', lo = -6, hi = 6): string {
  const parts: string[] = [];
  for (let p = deg; p >= 0; p--) {
    const c = p === deg ? nz(r, lo, hi) : randInt(r, lo, hi);
    if (c) parts.push(term(c, p, v));
  }
  return parts.join(' + ').replace(/\+ -/g, '- ');
}
const P = (e: string) => pretty(parse(e));
/** a polynomial in the usual order (−15·x² + 2·x + 3) as the checker reads it; anything else as it is */
const tidy = (e: string | MathNode): string => {
  const node = typeof e === 'string' ? parse(e) : e, p = toPoly(node);
  return p ? polyInOrder(p) : node.toString();
};
/** f with (a) in the place of every x, to be read */
const put = (f: string, a: number) => P(f).replace(/x/g, `(${a})`);
/** a negative number after a sign of its own: 4 · (-2) */
const par = (s: string) => (s.startsWith('-') ? `(${s})` : s);
/** in brackets when it has several parts or a minus sign */
const box = (e: string) => D.box(parse(e));
/** the factor that is zero at x = a */
const factor = (a: number) => (a === 0 ? 'x' : a > 0 ? `(x - ${a})` : `(x + ${-a})`);
/** k·xⁿ as the checker reads it */
const mono = (k: number, n: number) => (Math.abs(n) < 1e-9 ? D.nice(k) : `(${D.nice(k)})*x${Math.abs(n - 1) < 1e-9 ? '' : `^(${D.nice(n)})`}`);
/** "23 = 5·4 + 3" */
const remainder = (a: number, n: number) => `${a} = ${n}·${par(String(Math.floor(a / n)))} + ${M.mod(a, n)}`;
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
/** a derivative with one rule on the outside; "why" says which rule and what the inside is */
function outer([f, why]: string[], about: { ask: string; formula: string; concept: string; mistakes: string }): GenOut {
  const dd = D.d(f).toString(), names = (s: string) => s.replace(/\ba(sin|cos|tan|sec)/g, 'arc$1');
  return {
    prompt: `Differentiate y = ${names(P(f))}.`, kind: 'expression', answer: dd, variable: 'x',
    steps: [step(about.ask, 'expression', dd, `${why} y′ = ${P(dd)}`, 'x')],
    formula: about.formula, concept: about.concept, explanation: `${why} So y′ = ${P(dd)}.`, mistakes: about.mistakes, solver: D.derivative(f),
  };
}
const num = (n: number, d = 4) => String(Number(n.toFixed(d)));

const step = (prompt: string, answerKind: SolveStep['answerKind'], answer: string, explanation: string, variable?: string): SolveStep =>
  ({ prompt, answerKind, answer, explanation, variable });

// ======================= DIFFCAL =======================
const diffcal: Record<string, Gen> = {
  eval: (r, diff) => {
    const f = polyExpr(r, diff === 'easy' ? 2 : 3, 'x', -5, 5);
    const a = randInt(r, -4, 4);
    const v = evalNode(parse(f), { x: a });
    return {
      prompt: `Given f(x) = ${P(f)}, find f(${a}).`, kind: 'number', answer: String(v),
      steps: [step(`Put (${a}) in the place of every x. What is f(${a})?`, 'number', String(v), `f(${a}) = ${put(f, a)} = ${v}`)],
      formula: 'f(a): replace every x with a', concept: 'Evaluating a function means putting the input in the place of the variable.',
      explanation: `Every x becomes (${a}): f(${a}) = ${put(f, a)} = ${v}.`, mistakes: 'Forgetting parentheses around negative inputs: −2² is −4, but (−2)² is 4.',
      solver: D.evaluateFunction(f, String(a)),
    };
  },
  composite: (r) => {
    const f = pick(r, ['x^2', 'x^3', '2*x + 1', 'x^2 + 1', '3*x - 2']);
    const g = pick(r, ['x + 1', '2*x - 3', 'x^2 - 1', '3*x', '1 - x']);
    const fog = f.replace(/x/g, `(${g})`), wide = P(tidy(fog));
    return {
      prompt: `Let f(x) = ${P(f)} and g(x) = ${P(g)}. Find (f∘g)(x).`, kind: 'expression', answer: fog, variable: 'x',
      steps: [step('Write f(g(x)): put g(x) in the place of every x in f.', 'expression', fog, `f(g(x)) = ${P(fog)}`, 'x')],
      formula: '(f∘g)(x) = f(g(x))', concept: 'A composite function feeds the output of g into f.',
      explanation: `f(x) = ${P(f)}, and ${P(g)} takes the place of x: f(g(x)) = ${P(fog)}${wide === P(fog) ? '' : ` = ${wide}`}.`, mistakes: 'Doing g(f(x)) instead of f(g(x)).', solver: D.composite(f, g),
    };
  },
  limits: (r, diff) => {
    if (diff === 'easy') {
      const f = polyExpr(r, 2, 'x', -5, 5); const a = randInt(r, -3, 3);
      const v = evalNode(parse(f), { x: a });
      return {
        prompt: `Evaluate lim(x→${a}) (${P(f)}).`, kind: 'number', answer: String(v),
        steps: [step(`A polynomial has no gaps: put in x = ${a}.`, 'number', String(v), `${put(f, a)} = ${v}`)],
        formula: 'lim f(x) = f(a) for polynomials', concept: 'The limit of a sum or a product is the sum or product of the limits.',
        explanation: `A polynomial has no gaps or jumps, so the limit is its value at x = ${a}: ${put(f, a)} = ${v}.`, solver: D.limit(f, 'x', a),
      };
    }
    const a = nz(r, -5, 5), any = randInt(r, -5, 5), b = any === a ? (a > 0 ? a - 1 : a + 1) : any;
    const top = tidy(`${factor(a)}*${factor(b)}`), rest = factor(b).replace(/[()]/g, ''), both = `${factor(a)}·${factor(b)}`;
    const f = `(${top}) / ${factor(a)}`;
    const ans = a - b;
    return {
      prompt: `Evaluate lim(x→${a}) ${P(f)}.`, kind: 'number', answer: String(ans),
      steps: [
        step(`Put in x = ${a} first. What is the value of the denominator?`, 'number', '0', 'The top becomes 0 as well. 0/0 says nothing yet, so the fraction has to be simplified.'),
        step(`Factor the numerator and cancel ${factor(a)}. What remains?`, 'expression', rest, `${P(top)} = ${both}`, 'x'),
        step(`Put x = ${a} into what remains.`, 'number', String(ans), rest === 'x' ? `x is ${ans} there.` : `${put(rest, a)} = ${ans}`),
      ],
      formula: 'Factor, cancel, substitute', concept: '0/0 means that top and bottom share a factor, which can be cancelled.',
      explanation: `x = ${a} gives 0/0. The top is ${both}, and ${factor(a)} cancels. What is left, ${rest}, has the value ${ans} at x = ${a}.`, mistakes: 'Concluding that the limit does not exist just because putting in the number gives 0/0.',
      solver: D.limit(f, 'x', a),
    };
  },
  limitsInf: (r, diff) => {
    const dn = randInt(r, 1, 3);
    const dd = diff === 'easy' ? dn : pick(r, [dn, dn + 1, dn]);
    const a = nz(r, -7, 7), b = nz(r, 1, 7);
    const f = `(${mono(a, dn)} + ${randInt(r, 1, 9)}) / (${mono(b, dd)} - ${randInt(r, 1, 9)})`;
    const ans = dn < dd ? 0 : a / b, xn = (n: number) => P(mono(1, n));
    const why = dn < dd ? `The bottom grows faster (${xn(dd)} against ${xn(dn)}), so the fraction shrinks to 0.`
      : `Top and bottom both grow like ${xn(dn)}. For a huge x only the leading terms count: ${a}/${b}${D.nice(ans) === `${a}/${b}` ? '' : ` = ${D.nice(ans)}`}.`;
    return {
      prompt: `Evaluate lim(x→∞) ${P(f)}.`, kind: 'number', answer: String(ans), tolerance: 1e-3,
      steps: [
        step('What is the highest power of x in the denominator? Give the exponent.', 'number', String(dd), `The denominator is ${P(f).split(' / ')[1]}: the exponent is ${dd}.`),
        step(`Divide every term by ${xn(dd)}. What is the limit?`, 'number', String(ans), why),
      ],
      formula: 'Divide by the highest power of x; c/xⁿ → 0', concept: 'Compare the highest powers of x in the numerator and in the denominator.',
      explanation: why, solver: D.limit(f, 'x', 'inf'),
    };
  },
  power: (r, diff) => {
    const c = nz(r, -9, 9);
    const n = diff === 'easy' ? randInt(r, 2, 8) : diff === 'medium' ? nz(r, -5, 6) : pick(r, [2 / 3, -1 / 2, 3 / 2, 5 / 2, -2 / 3]);
    const f = mono(c, n), k = D.nice(c * n), dd = mono(c * n, n - 1);
    const other = Number.isInteger(n) && n < 1 ? ` = ${P(`${k} / x^${1 - n}`)}` : '';
    return {
      prompt: `Find dy/dx if y = ${P(f)}.`, kind: 'expression', answer: dd, variable: 'x',
      steps: [
        step('Multiply the number in front by the exponent. What do you get?', 'number', String(c * n), `${c} · ${par(D.nice(n))} = ${k}`),
        step('Now lower the exponent by one. What is dy/dx?', 'expression', dd, `${D.nice(n)} − 1 = ${D.nice(n - 1)}, so y′ = ${P(dd)}${other}`, 'x'),
      ],
      formula: 'd/dx (cxⁿ) = c·n·xⁿ⁻¹', concept: 'Bring the exponent down and subtract one from it.',
      explanation: `The exponent comes down: ${c} · ${par(D.nice(n))} = ${k}. Then it gets one smaller: ${D.nice(n)} − 1 = ${D.nice(n - 1)}. So y′ = ${P(dd)}${other}.`,
      mistakes: 'Lowering a negative or fractional exponent the wrong way: −2 − 1 is −3, and 2/3 − 1 is −1/3.', solver: D.derivative(f),
    };
  },
  tangent: (r, diff) => {
    const f = polyExpr(r, diff === 'hard' ? 3 : 2, 'x', -5, 8);
    const x0 = randInt(r, -3, 3), d1 = tidy(D.d(f));
    const m = evalNode(D.d(f), { x: x0 });
    const y0 = evalNode(parse(f), { x: x0 });
    return {
      prompt: `Find the slope of the line tangent to f(x) = ${P(f)} at x = ${x0}.`, kind: 'number', answer: String(m),
      steps: [
        step('Differentiate f(x).', 'expression', d1, `f′(x) = ${P(d1)}`, 'x'),
        step(`Evaluate f′(${x0}).`, 'number', String(m), `m = ${put(d1, x0)} = ${m}`),
      ],
      formula: 'm = f′(x₀); tangent: y − y₀ = m(x − x₀)', concept: 'The slope of the tangent line equals the derivative at that point.',
      explanation: `f′(x) = ${P(d1)}, so at x = ${x0} the slope is ${put(d1, x0)} = ${m}. The line touches the curve at (${x0}, ${y0}).`, solver: D.tangentNormal(f, x0),
    };
  },
  increment: (r, diff) => {
    const f = diff === 'easy' ? polyExpr(r, 1, 'x', -6, 6) : diff === 'medium' ? polyExpr(r, 2, 'x', -5, 5) : polyExpr(r, 3, 'x', -3, 3);
    const dd = tidy(D.d(f));
    return {
      prompt: `Using the increment (three-step) method, find dy/dx if y = ${P(f)}.`, kind: 'expression', answer: dd, variable: 'x',
      steps: [step('Write f(x + Δx) − f(x), divide by Δx and let Δx → 0. What is dy/dx?', 'expression', dd, `Every term that still has a Δx goes to 0: dy/dx = ${P(dd)}`, 'x')],
      formula: 'dy/dx = lim(Δx→0) [f(x+Δx) − f(x)] / Δx', concept: 'Replace x with x + Δx, subtract f(x), divide by Δx, let Δx → 0.',
      explanation: `In f(x + Δx) − f(x) all terms without Δx cancel. After dividing by Δx, the terms that still have a Δx go to 0, and ${P(dd)} is left.`, mistakes: 'Dropping terms when expanding (x + Δx)².', solver: D.incrementMethod(f),
    };
  },
  rules: (r, diff) => {
    if (diff === 'easy') {
      const f = polyExpr(r, 3, 'x', -6, 6), dd = tidy(D.d(f)), parts = f.replace(/ - /g, ' + -').split(' + ');
      return {
        prompt: `Differentiate y = ${P(f)}.`, kind: 'expression', answer: dd, variable: 'x',
        steps: [step('Differentiate term by term.', 'expression', dd, parts.map((t) => `${P(t)} → ${P(tidy(D.d(t)))}`).join(', '), 'x')],
        formula: 'd(u ± v) = du ± dv', concept: 'The derivative of a sum is the sum of the derivatives.',
        explanation: `Each term on its own: ${parts.map((t) => `${P(t)} → ${P(tidy(D.d(t)))}`).join(', ')}. Together: y′ = ${P(dd)}.`, mistakes: 'Keeping the constant: its derivative is 0.', solver: D.derivative(f),
      };
    }
    const u = polyExpr(r, 1, 'x', -5, 5), v = polyExpr(r, 2, 'x', -5, 5), du = tidy(D.d(u)), dv = tidy(D.d(v));
    const product = r() < 0.5, f = product ? `(${u})*(${v})` : `(${u})/(${v})`;
    const raw = product ? `(${u})*(${dv}) + (${v})*(${du})` : `(${v})*(${du}) - (${u})*(${dv})`, short = tidy(raw), dd = product ? short : `(${short}) / (${v})^2`;
    const show = product ? `${box(u)}·${box(dv)} + ${box(v)}·${box(du)}` : `(${box(v)}·${box(du)} − ${box(u)}·${box(dv)}) / ${box(v)}²`;
    return {
      prompt: `Differentiate y = ${P(f)}.`, kind: 'expression', answer: dd, variable: 'x',
      steps: [
        step(`Differentiate u, the ${product ? 'first' : 'top'} function: u = ${P(u)}.`, 'expression', du, `u′ = ${P(du)}`, 'x'),
        step(`Differentiate v, the ${product ? 'second' : 'bottom'} function: v = ${P(v)}.`, 'expression', dv, `v′ = ${P(dv)}`, 'x'),
        step(product ? 'Now u·v′ + v·u′.' : 'Now (v·u′ − u·v′) / v².', 'expression', dd, `${show} = ${P(dd)}`, 'x'),
      ],
      formula: product ? 'd(uv) = u·dv + v·du' : 'd(u/v) = (v·du − u·dv)/v²',
      concept: product ? 'Product rule: the first times the derivative of the second, plus the second times the derivative of the first.' : 'Quotient rule: bottom times the derivative of the top, minus top times the derivative of the bottom, over the bottom squared.',
      explanation: `u = ${P(u)} with u′ = ${P(du)}, and v = ${P(v)} with v′ = ${P(dv)}. y′ = ${show} = ${P(dd)}.`,
      mistakes: product ? 'Multiplying the two derivatives: (u·v)′ is not u′·v′.' : 'Reversing the order in the numerator (it is v·du − u·dv).', solver: D.derivative(f),
    };
  },
  chain: (r, diff) => {
    const n = diff === 'hard' ? pick(r, [1 / 2, -1, 3 / 2, -2]) : randInt(r, 2, 6);
    // fractional powers need an inner function that is positive somewhere useful: x² + c
    const inner = Number.isInteger(n) ? polyExpr(r, diff === 'easy' ? 1 : 2, 'x', -5, 5) : `${randInt(r, 1, 4)}*x^2 + ${randInt(r, 1, 9)}`;
    const du = tidy(D.d(inner)), e = D.nice(n - 1), to = (base: string) => (e === '1' ? `(${base})` : `(${base})^(${e})`);
    const f = `(${inner})^(${D.nice(n)})`, dd = `(${tidy(`(${D.nice(n)})*(${du})`)})*${to(inner)}`;
    return {
      prompt: `Find dy/dx if y = ${P(f)}.`, kind: 'expression', answer: dd, variable: 'x',
      steps: [
        step(`Let u be the inside: u = ${P(inner)}. Find du/dx.`, 'expression', du, `u′ = ${P(du)}`, 'x'),
        step('Now n·uⁿ⁻¹·u′.', 'expression', dd, `${P(`(${D.nice(n)})*${to(inner)}`)}·${box(du)} = ${P(dd)}`, 'x'),
      ],
      formula: 'd(uⁿ)/dx = n·uⁿ⁻¹·du/dx', concept: 'Differentiate the outside, keep the inside, multiply by the derivative of the inside.',
      explanation: `The outside is a power with n = ${D.nice(n)}, the inside is u = ${P(inner)} with u′ = ${P(du)}. y′ = n·uⁿ⁻¹·u′ = ${P(`(${D.nice(n)})*${to(inner)}`)}·${box(du)} = ${P(dd)}.`,
      mistakes: 'Forgetting to multiply by the derivative of the inside.', solver: D.derivative(f),
    };
  },
  higher: (r, diff) => {
    const f = polyExpr(r, diff === 'easy' ? 3 : 4, 'x', -5, 5);
    const d1 = tidy(D.d(f)), d2 = tidy(D.d(d1));
    return {
      prompt: `Find f″(x) if f(x) = ${P(f)}.`, kind: 'expression', answer: d2, variable: 'x',
      steps: [
        step('Find f′(x).', 'expression', d1, `f′(x) = ${P(d1)}`, 'x'),
        step('Differentiate again to get f″(x).', 'expression', d2, `f″(x) = ${P(d2)}`, 'x'),
      ],
      formula: 'f″(x) = d/dx [f′(x)]', concept: 'Higher-order derivatives come from differentiating repeatedly.',
      explanation: `First f′(x) = ${P(d1)}. The derivative of that is f″(x) = ${P(d2)}.`, solver: D.derivative(f, 'x', 2),
    };
  },
  implicit: (r, diff) => {
    const a = nz(r, 1, 9), b = nz(r, 1, 9);
    const g = gcd(a, b);
    const [left, c, line, dydx] = diff === 'easy' ? [`${a}*x^2 + ${b}*y`, randInt(r, 1, 20), `${P(`${2 * a}*x`)} + ${b === 1 ? '' : `${b}·`}y′ = 0`, `(${D.nice((-2 * a) / b)})*x`]
      : diff === 'medium' ? [`${a}*x^2 + ${b}*y^2`, randInt(r, 10, 60), `${2 * a}·x + ${2 * b}·y·y′ = 0`, `-(${a / g}*x) / (${b / g}*y)`]
        : [`x^3 + y^3 - ${a}*x*y`, 0, `3·x² + 3·y²·y′ − ${a === 1 ? '' : `${a}·`}(y + x·y′) = 0`, `(${a}*y - 3*x^2) / (3*y^2 - ${a}*x)`];
    return {
      prompt: `Find dy/dx by implicit differentiation: ${P(left)} = ${c}.`, kind: 'expression', answer: dydx, variable: 'x,y',
      steps: [step('Differentiate both sides with respect to x (every y brings a y′), then solve for y′.', 'expression', dydx, `${line}, so y′ = ${P(dydx)}`, 'x,y')],
      formula: 'y′ = −(∂F/∂x)/(∂F/∂y)', concept: 'Treat y as a function of x: d/dx(y²) = 2y·y′.',
      explanation: `Differentiate both sides; every y brings a y′: ${line}. Collect the terms with y′ and solve: y′ = ${P(dydx)}.`, mistakes: 'Forgetting the y′ factor on y-terms.', solver: D.implicit(`${left} = ${c}`),
    };
  },
  differential: (r) => {
    const f = polyExpr(r, 2, 'x', -5, 5), d1 = tidy(D.d(f));
    const x = randInt(r, 1, 5), dx = pick(r, [0.1, 0.01, -0.1, 0.02, 0.05]);
    const m = evalNode(D.d(f), { x }), dy = m * dx;
    return {
      prompt: `Given y = ${P(f)}, find dy when x = ${x} and dx = ${dx}.`, kind: 'number', answer: num(dy, 8), tolerance: 1e-3,
      steps: [
        step('Find f′(x).', 'expression', d1, `f′(x) = ${P(d1)}`, 'x'),
        step(`What is f′(${x})?`, 'number', String(m), `${put(d1, x)} = ${m}`),
        step(`Now dy = f′(${x})·dx.`, 'number', num(dy, 8), `dy = ${m} · ${par(String(dx))} = ${num(dy)}`),
      ],
      formula: 'dy = f′(x)·dx', concept: 'The differential estimates the change in y for a small change dx.',
      explanation: `f′(x) = ${P(d1)}, so the slope at x = ${x} is ${m}. dy = f′(${x})·dx = ${m} · ${par(String(dx))} = ${num(dy)}.`, solver: D.differential(f, x, dx),
    };
  },
  rate: (r) => {
    const choice = randInt(r, 0, 2);
    if (choice === 0) {
      const e = randInt(r, 1, 9);
      return {
        prompt: `Find the rate at which the volume V of a cube changes with respect to its edge e when e = ${e} cm.`, kind: 'number', answer: String(3 * e * e), unit: 'cm³ per cm',
        steps: [step('Write V and differentiate: dV/de = ?', 'expression', '3*e^2', 'V = e³ → dV/de = 3e²', 'e'), step(`Evaluate at e = ${e}.`, 'number', String(3 * e * e), `3(${e})² = ${3 * e * e}`)],
        formula: 'V = e³;  dV/de = 3e²', concept: 'Instantaneous rate of change = derivative at the instant.',
        explanation: `The volume is V = e³, so dV/de = 3e². At e = ${e} cm that is 3 · ${e}² = ${3 * e * e} cm³ for every cm the edge grows.`, solver: D.rateOfChange('e^3', 'e', e),
      };
    }
    if (choice === 1) {
      const v = pick(r, [2, 4, 8]), P0 = randInt(r, 1, 6), k = v * P0; const ans = -k / (P0 * P0);
      return {
        prompt: `Boyle's law: PV = ${k}. Find the instantaneous rate of change of V with respect to P when V = ${v}.`, kind: 'number', answer: String(ans), tolerance: 1e-3,
        steps: [step(`Find P when V = ${v}.`, 'number', String(P0), `P = ${k}/${v} = ${P0}`), step('V = k/P, so dV/dP = −k/P². Evaluate it there.', 'number', String(ans), `dV/dP = −${k}/${P0}² = ${num(ans)}`)],
        formula: 'V = k/P;  dV/dP = −k/P²', concept: 'Write V as a function of P, differentiate, substitute.',
        explanation: `V = ${k}/P, so dV/dP = −${k}/P². When V = ${v}, P = ${k}/${v} = ${P0}, and −${k}/${P0}² = ${num(ans)}. The minus sign says that V gets smaller when P grows.`, solver: D.rateOfChange(`${k}/P`, 'P', P0),
      };
    }
    const q = pick(r, [2, 1, 3, 1 / 2]), m = -1 / (q * q);
    return {
      prompt: `For y = 1/x, at what positive value of x is the rate of change of y with respect to x equal to ${D.nice(m)}?`, kind: 'number', answer: String(q), tolerance: 1e-3,
      steps: [step('Differentiate y = 1/x.', 'expression', '-1/x^2', 'y′ = −1/x²', 'x'), step(`Solve −1/x² = ${D.nice(m)} for x > 0.`, 'number', String(q), `x² = ${D.nice(q * q)}, so x = ${D.nice(q)}`)],
      formula: 'dy/dx = −1/x²', concept: 'Set the derivative equal to the given rate and solve.', explanation: `y′ = −1/x². It equals ${D.nice(m)} when x² = ${D.nice(q * q)}, and the positive root is x = ${D.nice(q)}.`,
    };
  },
  trig: (r, diff) => {
    const a = randInt(r, 2, 6), u = `u = ${a}·x, so u′ = ${a}`, sq = 'u = x², so u′ = 2·x';
    return outer(pick(r, diff === 'easy' ? [
      [`sin(${a}*x)`, `sin u turns into cos u · u′. Here ${u}.`], [`cos(${a}*x)`, `cos u turns into −sin u · u′. Here ${u}.`], [`${a}*tan(x)`, `tan x turns into sec² x, and the factor ${a} stays.`],
    ] : [
      ['sin(x^2)', `sin u turns into cos u · u′. Here ${sq}.`], [`cos(${a}*x)^2`, `This is a square, (cos u)², so there are two layers: 2·cos u, then −sin u · u′. Here ${u}.`], [`tan(${a}*x)`, `tan u turns into sec² u · u′. Here ${u}.`],
      [`sec(${a}*x)`, `sec u turns into sec u · tan u · u′. Here ${u}.`], ['x*sin(x)', 'It is a product: 1 · sin x + x · cos x.'], ['csc(x^2)', `csc u turns into −csc u · cot u · u′. Here ${sq}.`],
    ]), {
      ask: 'Apply the trigonometric rule, then multiply by the derivative of the inside.', formula: 'd sin u = cos u du; d cos u = −sin u du; d tan u = sec²u du; d sec u = sec u tan u du',
      concept: 'Differentiate the outer trig function, then multiply by the derivative of the inside.', mistakes: 'Sign errors on cos, cot and csc derivatives.',
    });
  },
  invtrig: (r) => {
    const a = randInt(r, 2, 5), u = `u = ${a}·x, so u′ = ${a} and u² = ${a * a}·x²`, sq = 'u = x², so u′ = 2·x and u² = x⁴';
    return outer(pick(r, [
      [`asin(${a}*x)`, `arcsin u turns into u′/√(1 − u²). Here ${u}.`], [`atan(${a}*x)`, `arctan u turns into u′/(1 + u²). Here ${u}.`], ['acos(x^2)', `arccos u turns into −u′/√(1 − u²). Here ${sq}.`],
      ['atan(x^2)', `arctan u turns into u′/(1 + u²). Here ${sq}.`], [`asec(${a}*x)`, `arcsec u turns into u′/(u·√(u² − 1)). Here ${u}.`],
    ]), { ask: 'Use the inverse trig formula with u and u′.', formula: 'd arcsin u = du/√(1−u²); d arctan u = du/(1+u²); d arcsec u = du/(u√(u²−1))', concept: 'Find the inside u, then use the matching formula.', mistakes: 'Forgetting to square the whole inside: (3x)² is 9x².' });
  },
  hyperbolic: (r) => {
    const a = randInt(r, 2, 5), u = `u = ${a}·x, so u′ = ${a}`;
    return outer(pick(r, [
      [`sinh(${a}*x)`, `sinh u turns into cosh u · u′. Here ${u}.`], ['cosh(x^2)', 'cosh u turns into sinh u · u′, without a minus sign. Here u = x², so u′ = 2·x.'], [`tanh(${a}*x)`, `tanh u turns into sech² u · u′. Here ${u}.`],
      ['x*cosh(x)', 'It is a product: 1 · cosh x + x · sinh x.'],
    ]), { ask: 'Use the hyperbolic rules, then multiply by the derivative of the inside.', formula: 'd sinh u = cosh u du; d cosh u = sinh u du; d tanh u = sech²u du', concept: 'Hyperbolic derivatives look like trig ones, but d cosh u has no minus sign.', mistakes: 'Putting a minus sign into the derivative of cosh, as with cos.' });
  },
  explog: (r) => {
    const a = randInt(r, 2, 5);
    return outer(pick(r, [
      [`e^(${a}*x)`, `eᵘ stays eᵘ and is multiplied by u′. Here u = ${a}·x, so u′ = ${a}.`], [`log(${a}*x^2 + 1)`, `ln u turns into u′/u. Here u = ${a}·x² + 1, so u′ = ${2 * a}·x.`], ['x*e^x', 'It is a product: 1 · eˣ + x · eˣ.'],
      [`${a}^x`, `aˣ stays aˣ and is multiplied by ln a. Here a = ${a}.`], ['log(x)/x', 'It is a quotient: (x · 1/x − ln x · 1) / x².'], ['e^(x^2)', 'eᵘ stays eᵘ and is multiplied by u′. Here u = x², so u′ = 2·x.'],
    ]), { ask: 'Use d(eᵘ) = eᵘ du, d(aᵘ) = aᵘ ln a du or d(ln u) = du/u.', formula: 'd(eᵘ) = eᵘ du; d(aᵘ) = aᵘ ln a du; d(ln u) = du/u', concept: 'Find the inside u, use the rule for eᵘ, aᵘ or ln u, and multiply by u′.', mistakes: 'Using the power rule on eˣ: the exponent does not come down.' });
  },
  lhopital: (r) => {
    const a = randInt(r, 2, 6);
    const [f, ans, why] = pick(r, [
      [`sin(${a}*x)/x`, a, `The top turns into ${a}·cos(${a}·x), the bottom into 1. At x = 0 that is ${a} · 1 / 1 = ${a}.`],
      ['(e^x - 1)/x', 1, 'The top turns into eˣ, the bottom into 1. At x = 0 that is e⁰ / 1 = 1.'],
      ['(1 - cos(x))/x^2', 0.5, 'The top turns into sin x, the bottom into 2·x. That is still 0/0, so once more: cos x and 2. At x = 0 that is 1/2.'],
      [`log(1 + ${a}*x)/x`, a, `The top turns into ${a}/(1 + ${a}·x), the bottom into 1. At x = 0 that is ${a}/1 = ${a}.`],
    ] as [string, number, string][]);
    return {
      prompt: `Evaluate lim(x→0) ${P(f)}.`, kind: 'number', answer: String(ans), tolerance: 1e-3,
      steps: [step('Put in x = 0 first. What is the value of the denominator?', 'number', '0', 'The top becomes 0 as well: 0/0, so L’Hôpital’s rule may be used.'), step('Differentiate the top and the bottom separately, then put in x = 0.', 'number', String(ans), why)],
      formula: 'lim f/g = lim f′/g′ for 0/0 or ∞/∞', concept: 'Check first that it is 0/0 or ∞/∞. Then differentiate the top and the bottom separately (not with the quotient rule).',
      explanation: `x = 0 gives 0/0, so differentiate top and bottom separately. ${why}`, mistakes: 'Applying the quotient rule instead of differentiating numerator and denominator separately.', solver: D.limit(f, 'x', 0),
    };
  },
};

// ======================= CHEM =======================
const chem: Record<string, Gen> = {
  ph: (r, diff) => {
    const kind = diff === 'easy' ? pick(r, ['H', 'pH'] as const) : pick(r, ['H', 'OH', 'pH', 'pOH'] as const);
    const mant = pick(r, [1.0, 2.5, 3.2, 4.0, 5.0, 6.3, 8.0]);
    const exp = randInt(r, 2, 12);
    const conc = mant * 10 ** -exp;
    const pval = Number((randInt(r, 150, 1250) / 100).toFixed(2));
    const res = C.phAll(kind, kind === 'pH' || kind === 'pOH' ? pval : conc);
    const pH = kind === 'H' ? -Math.log10(conc) : kind === 'OH' ? 14 + Math.log10(conc) : kind === 'pH' ? pval : 14 - pval;
    const givenTxt = kind === 'H' ? `[H₃O⁺] = ${sci(conc)} M` : kind === 'OH' ? `[OH⁻] = ${sci(conc)} M` : `${kind} = ${fixed(pval)}`;
    if (kind === 'pH') {
      const H = 10 ** -pval;
      return {
        prompt: `A solution has pH = ${fixed(pval)}. What is [H₃O⁺] in mol/L?`, kind: 'number', answer: String(H), tolerance: 0.02, unit: 'M',
        steps: [step('[H₃O⁺] = 10^(−pH)', 'number', String(H), `[H₃O⁺] = ${sci(H)} M`)],
        formula: '[H₃O⁺] = 10^(−pH)', concept: 'Undo the negative log with a power of ten.', explanation: `pH = −log[H₃O⁺], and a power of ten undoes the log: [H₃O⁺] = 10^(−${fixed(pval)}) = ${sci(H)} M.`, mistakes: 'Forgetting the minus sign in the exponent.', solver: res,
      };
    }
    return {
      prompt: `A solution has ${givenTxt}. What is its pH?`, kind: 'number', answer: String(pH), tolerance: 0.005,
      steps: kind === 'OH' ? [step('Find pOH = −log[OH⁻].', 'number', String(14 - pH), `pOH = −log(${sci(conc)}) = ${fixed(14 - pH)}`), step('pH = 14 − pOH', 'number', String(pH), `pH = 14 − ${fixed(14 - pH)} = ${fixed(pH)}`)]
        : kind === 'pOH' ? [step('pH = 14 − pOH', 'number', String(pH), `pH = 14 − ${fixed(pval)} = ${fixed(pH)}`)] : [step('pH = −log[H₃O⁺]', 'number', String(pH), `pH = −log(${sci(conc)}) = ${fixed(pH)}`)],
      formula: 'pH = −log[H₃O⁺]; pH + pOH = 14', concept: 'pH measures hydronium concentration on a log scale.',
      explanation: `${kind === 'H' ? `pH = −log[H₃O⁺] = −log(${sci(conc)}) = ${fixed(pH)}.` : kind === 'OH' ? `[OH⁻] gives the pOH: −log(${sci(conc)}) = ${fixed(14 - pH)}. pH and pOH add up to 14, so pH = 14 − ${fixed(14 - pH)} = ${fixed(pH)}.` : `pH and pOH add up to 14, so pH = 14 − ${fixed(pval)} = ${fixed(pH)}.`} ${Math.abs(pH - 7) < 0.005 ? 'The solution is neutral.' : pH < 7 ? 'Below 7 means acidic.' : 'Above 7 means basic.'}`,
      mistakes: kind === 'pOH' ? 'Giving the pOH itself as the answer.' : 'Using ln instead of log; forgetting pH + pOH = 14.', solver: res,
    };
  },
  dilution: (r) => {
    const acid = pick(r, [{ name: 'HCl', ions: 1, kind: 'acid' as const }, { name: 'HNO₃', ions: 1, kind: 'acid' as const }, { name: 'NaOH', ions: 1, kind: 'base' as const }, { name: 'Ca(OH)₂', ions: 2, kind: 'base' as const }]);
    const C1 = pick(r, [0.1, 0.2, 0.05, 0.01, 0.25]), V1 = pick(r, [10, 20, 25, 50]), V2 = pick(r, [100, 200, 250, 500]);
    const C2 = (C1 * V1) / V2;
    const res = C.dilution({ C1, V1, V2 }, { kind: acid.kind, ions: acid.ions });
    const pH = Number(res.answer.match(/pH = ([\d.-]+)/)![1]);
    return {
      prompt: `Dilute ${V1.toFixed(1)} mL of ${C1} M ${acid.name} to ${V2.toFixed(1)} mL. Find the pH.`, kind: 'number', answer: String(pH), tolerance: 0.005,
      steps: [
        step('Find C₂ = C₁V₁/V₂.', 'number', String(C2), `C₂ = ${C1} · ${V1} / ${V2} = ${sci(C2)} M`),
        ...(acid.kind === 'acid' ? [step('Every molecule gives one H₃O⁺. pH = −log[H₃O⁺]', 'number', String(pH), `pH = −log(${sci(C2)}) = ${fixed(pH)}`)] : [
          step(`What is [OH⁻]? (${acid.name} gives ${acid.ions} OH⁻)`, 'number', String(C2 * acid.ions), `[OH⁻] = ${acid.ions} · ${sci(C2)} = ${sci(C2 * acid.ions)} M`),
          step('Find pOH = −log[OH⁻], then pH = 14 − pOH.', 'number', String(pH), `pOH = ${fixed(14 - pH)}, so pH = ${fixed(pH)}`)]),
      ],
      formula: 'C₁V₁ = C₂V₂', concept: 'Adding water does not change the moles of solute, only the volume they are in.',
      explanation: `The same moles are now in ${V2} mL instead of ${V1} mL: C₂ = ${C1} · ${V1} / ${V2} = ${sci(C2)} M. ${acid.kind === 'acid' ? `${acid.name} is a strong acid, so [H₃O⁺] is the same and pH = −log(${sci(C2)}) = ${fixed(pH)}.` : `${acid.name} is a strong base${acid.ions > 1 ? ` and gives ${acid.ions} OH⁻` : ''}, so [OH⁻] = ${sci(C2 * acid.ions)} M, pOH = ${fixed(14 - pH)} and pH = 14 − ${fixed(14 - pH)} = ${fixed(pH)}.`}`, solver: res,
      mistakes: acid.ions > 1 ? 'Forgetting that Ca(OH)₂ gives 2 OH⁻ per formula unit.' : undefined,
    };
  },
  weak: (r) => {
    const kind = pick(r, ['acid', 'base'] as const);
    const Cc = pick(r, [0.1, 0.2, 0.05, 0.15, 0.25]);
    const K = pick(r, [1.8e-5, 6.8e-4, 4.5e-4, 1.3e-5, 4.9e-10]);
    const res = C.weakEquilibrium(kind, Cc, K);
    const rough = Math.sqrt(K * Cc), close = rough / Cc <= 0.05, x = close ? rough : (-K + Math.sqrt(K * K + 4 * K * Cc)) / 2, ion = kind === 'acid' ? 'H₃O⁺' : 'OH⁻';
    const pH = kind === 'acid' ? -Math.log10(x) : 14 + Math.log10(x);
    return {
      prompt: `Find the pH of ${Cc} M weak ${kind} with ${kind === 'acid' ? 'Ka' : 'Kb'} = ${sci(K)}.`, kind: 'number', answer: String(pH), tolerance: 0.01,
      steps: [step(`First x ≈ √(K·C), where x = [${ion}]. What is x?`, 'number', String(rough), `x ≈ √(${sci(K)} · ${Cc}) = ${sci(rough)} M. That is ${fixed((rough / Cc) * 100, 1)}% of ${Cc} M, ${close ? 'less than 5%, so it is close enough.' : 'more than 5%, so it is not close enough.'}`),
        ...(close ? [] : [step('Solve x² + K·x − K·C = 0 instead. What is x?', 'number', String(x), `x = (−K + √(K² + 4·K·C)) / 2 = ${sci(x)} M`)]),
        step(kind === 'acid' ? 'pH = −log x' : 'pOH = −log x, then pH = 14 − pOH', 'number', String(pH), kind === 'acid' ? `pH = −log(${sci(x)}) = ${fixed(pH)}` : `pOH = ${fixed(14 - pH)}, so pH = ${fixed(pH)}`)],
      formula: 'K = x²/(C − x); x ≈ √(KC) when x/C ≤ 5%', concept: 'A weak acid or base ionizes only partly; x is the part that does.',
      explanation: `Only a small part x of it ionizes. ${close ? `x ≈ √(K·C) = ${sci(x)} M (less than 5% of ${Cc} M, so the short way is fine).` : `√(K·C) would be more than 5% of ${Cc} M, so x comes from x² + K·x − K·C = 0: x = ${sci(x)} M.`} ${kind === 'acid' ? `x is [H₃O⁺], so pH = −log(${sci(x)}) = ${fixed(pH)}.` : `x is [OH⁻], so pOH = −log(${sci(x)}) = ${fixed(14 - pH)} and pH = 14 − ${fixed(14 - pH)} = ${fixed(pH)}.`}`,
      mistakes: 'Taking −log of the whole concentration: only the ionized part counts.', solver: res,
    };
  },
  neutralization: (r, diff) => {
    if (diff === 'hard') {
      const Va = pick(r, [20, 25, 30]), Vb = pick(r, [15, 35, 40, 45]), M0 = 0.1;
      const res = C.mixStrong({ Ma: M0, Va_mL: Va, acidH: 1, Mb: M0, Vb_mL: Vb, baseOH: 1 });
      const pH = Number(res.answer.match(/pH = ([\d.-]+)/)![1]), left = (Math.abs(Va - Vb) * M0) / 1000, conc = left / ((Va + Vb) / 1000), over = Va > Vb ? 'HCl' : 'NaOH';
      return {
        prompt: `Mix ${Va.toFixed(1)} mL of 0.100 M HCl with ${Vb.toFixed(1)} mL of 0.100 M NaOH. What is the pH?`, kind: 'number', answer: String(pH), tolerance: 0.01,
        steps: [step('How many moles are left over after they react?', 'number', String(left), `${fmt(Va * M0 / 1000)} mol HCl and ${fmt(Vb * M0 / 1000)} mol NaOH react 1:1, so ${fmt(left)} mol ${over} is left.`), step(`Divide by the total volume. What is [${Va > Vb ? 'H₃O⁺' : 'OH⁻'}]?`, 'number', String(conc), `${fmt(left)} mol / ${fmt((Va + Vb) / 1000)} L = ${sci(conc)} M`),
          step(Va > Vb ? 'pH = −log[H₃O⁺]' : 'pOH = −log[OH⁻], then pH = 14 − pOH', 'number', String(pH), Va > Vb ? `pH = ${fixed(pH, 3)}` : `pOH = ${fixed(14 - pH, 3)}, so pH = ${fixed(pH, 3)}`)],
        formula: 'n = MV; excess ÷ total volume', concept: 'The reactant in excess decides the pH.',
        explanation: `HCl brings ${fmt(Va * M0 / 1000)} mol and NaOH ${fmt(Vb * M0 / 1000)} mol. They cancel 1:1, so ${fmt(left)} mol ${over} is left in ${Va + Vb} mL: ${sci(conc)} M. ${Va > Vb ? `That is [H₃O⁺], so pH = −log(${sci(conc)}) = ${fixed(pH, 3)}.` : `That is [OH⁻], so pOH = ${fixed(14 - pH, 3)} and pH = 14 − ${fixed(14 - pH, 3)} = ${fixed(pH, 3)}.`}`,
        mistakes: 'Dividing by one of the volumes instead of the total volume.', solver: res,
      };
    }
    const acid = pick(r, [{ n: 'HCl', h: 1 }, { n: 'H₂SO₄', h: 2 }, { n: 'HNO₃', h: 1 }]);
    const Ma = pick(r, [0.1, 0.15, 0.2, 0.25]), Va = pick(r, [20, 25, 30, 50]), Mb = pick(r, [0.1, 0.125, 0.25, 0.2]);
    const res = C.neutralizationVolume({ Ma, Va_mL: Va, acidH: acid.h, Mb, baseOH: 1 });
    const V = (Ma * Va * acid.h) / Mb;
    return {
      prompt: `What volume (mL) of ${Mb} M NaOH is needed to neutralize ${Va.toFixed(1)} mL of ${Ma} M ${acid.n}?`, kind: 'number', answer: String(V), unit: 'mL', tolerance: 0.005,
      steps: [step('Moles of acid (mol)?', 'number', String((Ma * Va) / 1000), `n = M·V = ${Ma} · ${fmt(Va / 1000)} L = ${fmt((Ma * Va) / 1000)} mol`), step('How many moles of NaOH does that need?', 'number', String((Ma * Va * acid.h) / 1000), `1 mol ${acid.n} needs ${acid.h} mol NaOH: ${fmt((Ma * Va * acid.h) / 1000)} mol`), step('Now V = n/M, in mL.', 'number', String(V), `${fmt((Ma * Va * acid.h) / 1000)} / ${Mb} = ${fmt(V / 1000, 4)} L = ${fmt(V, 4)} mL`)],
      formula: 'n = MV; mole ratio from the balanced equation', concept: acid.h > 1 ? 'H₂SO₄ gives away 2 H⁺: 1 mol needs 2 mol NaOH.' : `${acid.n} and NaOH react 1:1.`,
      explanation: `The acid holds ${Ma} · ${fmt(Va / 1000)} L = ${fmt((Ma * Va) / 1000)} mol. 1 mol ${acid.n} needs ${acid.h} mol NaOH, so ${fmt((Ma * Va * acid.h) / 1000)} mol NaOH is needed: V = n/M = ${fmt((Ma * Va * acid.h) / 1000)} / ${Mb} = ${fmt(V / 1000, 4)} L = ${fmt(V, 4)} mL.`,
      mistakes: acid.h > 1 ? 'Forgetting that H₂SO₄ needs twice as much NaOH; not converting mL to L.' : 'Not converting mL to L.', solver: res,
    };
  },
  unitcell: (r) => {
    const metals = [
      { n: 'copper', cell: 'FCC' as const, M: 63.55, a: 361.5 }, { n: 'iron', cell: 'BCC' as const, M: 55.85, a: 286.7 },
      { n: 'aluminum', cell: 'FCC' as const, M: 26.98, a: 404.5 }, { n: 'nickel', cell: 'FCC' as const, M: 58.69, a: 352.4 },
      { n: 'chromium', cell: 'BCC' as const, M: 52.0, a: 288.4 }, { n: 'polonium', cell: 'SC' as const, M: 209, a: 335.9 },
    ];
    const m = pick(r, metals);
    const res = C.cellDensity({ cell: m.cell, M: m.M, a_pm: m.a });
    const z = C.CELL_Z[m.cell], mass = (z * m.M) / C.NA, vol = (m.a * 1e-10) ** 3, rho = mass / vol;
    return {
      prompt: `${m.n[0].toUpperCase() + m.n.slice(1)} crystallizes in a ${C.CELL_NAME[m.cell]} lattice with edge length ${m.a} pm (M = ${m.M} g/mol). Calculate its density in g/cm³.`,
      kind: 'number', answer: String(rho), unit: 'g/cm³', tolerance: 0.005,
      steps: [
        step('How many atoms belong to one unit cell (z)?', 'number', String(z), `Simple cubic 1, body-centered 2, face-centered 4: here ${z}.`),
        step('Mass of one cell, m = zM/Nₐ (g)?', 'number', String(mass), `m = ${z} · ${m.M} / (6.022 × 10²³) = ${sci(mass)} g`),
        step('Volume of one cell, a³ in cm³ (1 pm = 10⁻¹⁰ cm)?', 'number', String(vol), `a = ${sci(m.a * 1e-10, 4)} cm, so a³ = ${sci(vol)} cm³`),
        step('ρ = m / a³', 'number', String(rho), `ρ = (${sci(mass)}) / (${sci(vol)}) = ${fmt(rho, 4)} g/cm³`),
      ],
      formula: 'ρ = zM / (Nₐ a³)', concept: 'The whole crystal has the same density as one unit cell.',
      explanation: `A ${C.CELL_NAME[m.cell]} cell holds ${z} atom${z > 1 ? 's' : ''}, so its mass is ${z} · ${m.M} / (6.022 × 10²³) = ${sci(mass)} g. Its edge is ${m.a} pm = ${sci(m.a * 1e-10, 4)} cm, so its volume is ${sci(vol)} cm³. Mass divided by volume gives ${fmt(rho, 4)} g/cm³.`, solver: res,
      mistakes: 'Not converting pm to cm (1 pm = 10⁻¹⁰ cm) before cubing.',
    };
  },
  organic: (r) => {
    const n = randInt(r, 1, 10);
    const kind = n === 1 ? 'alkane' : pick(r, ['alkane', 'alkene', 'alkyne'] as const);
    const res = C.hydrocarbon(n, kind);
    const name = res.answer.split(' — ')[1];
    return {
      prompt: `Name the straight-chain ${kind} with ${n} carbon atom${n > 1 ? 's' : ''}.`, kind: 'text', answer: name,
      steps: [step(`What prefix means ${n} carbon${n > 1 ? 's' : ''}?`, 'text', C.PREFIX[n], `${n} → ${C.PREFIX[n]}-`), step(`${kind[0].toUpperCase() + kind.slice(1)}s end in -${kind.slice(-3)}. What is the whole name?`, 'text', name, `${C.PREFIX[n]} + ${n > 3 && kind !== 'alkane' ? `1-${kind.slice(-3)}` : kind.slice(-3)} → ${name}`)],
      formula: 'prefix (number of C) + suffix (-ane, -ene, -yne)', concept: 'Count the carbons: meth, eth, prop, but, pent, hex, hept, oct, non, dec.',
      explanation: `${n} carbon${n > 1 ? 's' : ''} → ${C.PREFIX[n]}-. An ${kind} has ${kind === 'alkane' ? 'only single bonds and ends in -ane' : kind === 'alkene' ? 'one double bond and ends in -ene' : 'one triple bond and ends in -yne'}: ${name}, ${res.answer.split(' — ')[0]}.${n > 3 && kind !== 'alkane' ? ` The 1 says that the ${kind === 'alkene' ? 'double' : 'triple'} bond starts at the first carbon.` : ''}`, solver: res,
    };
  },
  nuclearEq: (r) => {
    const parents = [{ A: 238, Z: 92 }, { A: 226, Z: 88 }, { A: 14, Z: 6 }, { A: 131, Z: 53 }, { A: 60, Z: 27 }, { A: 222, Z: 86 }, { A: 40, Z: 19 }, { A: 210, Z: 84 }];
    const p = pick(r, parents);
    const mode = p.Z > 82 ? 'alpha' : pick(r, ['beta', 'beta', 'positron'] as const);
    const res = C.decay(p, mode as any);
    const pr = C.PARTICLES[mode];
    const A = p.A - pr.A, Z = p.Z - pr.Z, word = mode === 'alpha' ? 'alpha' : mode === 'beta' ? 'beta' : 'positron';
    return {
      prompt: `${C.nuclide(p.A, p.Z)} undergoes ${word} decay. What is the mass number of the daughter nuclide?`,
      kind: 'number', answer: String(A),
      steps: [step(`The ${word} particle has mass number ${pr.A}. What is left of ${p.A}?`, 'number', String(A), `A = ${p.A} − ${pr.A} = ${A}`), step('Now the atomic number Z of the daughter.', 'number', String(Z), `Z = ${p.Z} − ${par(String(pr.Z))} = ${Z}, which is ${C.ELEMENTS[Z]}`)],
      formula: 'The sums of A and of Z are the same on both sides', concept: 'Alpha removes ⁴₂He; beta (⁰₋₁e) raises Z by 1; positron lowers Z by 1.',
      explanation: `The mass numbers on both sides must be equal, and the ${word} particle takes ${pr.A} away: ${p.A} − ${pr.A} = ${A}. The whole equation: ${res.answer}.`, mistakes: mode === 'alpha' ? 'Taking away 2 instead of 4: 2 is the atomic number of helium.' : 'Taking 1 away: an electron or positron has mass number 0.', solver: res,
    };
  },
  binding: (r) => {
    const cases = [{ n: 'helium-4', A: 4, dm: 0.03038 }, { n: 'carbon-12', A: 12, dm: 0.09894 }, { n: 'oxygen-16', A: 16, dm: 0.13700 }, { n: 'iron-56', A: 56, dm: 0.52846 }];
    const c = pick(r, cases);
    const E = c.dm * C.U_TO_MEV;
    return {
      prompt: `${/^[aeiou]/.test(c.n) ? 'An' : 'A'} ${c.n} nucleus has a mass defect of ${c.dm} u. Find its binding energy per nucleon (MeV).`, kind: 'number', answer: String(E / c.A), unit: 'MeV/nucleon', tolerance: 0.005,
      steps: [step('E = Δm × 931.5 MeV', 'number', String(E), `E = ${c.dm} · 931.5 = ${fmt(E, 4)} MeV`), step(`Divide by the ${c.A} nucleons.`, 'number', String(E / c.A), `${fmt(E, 4)} / ${c.A} = ${fmt(E / c.A, 4)} MeV per nucleon`)],
      formula: 'E = Δm × 931.5 MeV/u', concept: 'Binding energy is the energy needed to separate a nucleus into its nucleons.',
      explanation: `The missing mass became energy: ${c.dm} u · 931.5 MeV = ${fmt(E, 4)} MeV for the whole nucleus. Shared by its ${c.A} nucleons that is ${fmt(E, 4)} / ${c.A} = ${fmt(E / c.A, 4)} MeV each.`, mistakes: 'Stopping at the energy of the whole nucleus.', solver: C.bindingEnergy({ massDefect: c.dm, A: c.A }),
    };
  },
  halflife: (r, diff) => {
    if (diff === 'hard') {
      const frac = pick(r, [0.5, 0.25, 0.125, 0.6, 0.35]);
      const res = C.radiocarbon(frac);
      const t = (Math.log(frac) / Math.log(0.5)) * 5730;
      return {
        prompt: `A wood sample has ${fmt(frac * 100)}% of the carbon-14 activity of living wood (t½ = 5730 y). Estimate its age in years.`, kind: 'number', answer: String(t), unit: 'years', tolerance: 0.01,
        steps: [step('How many half-lives have passed? n = log(N/N₀) / log(½)', 'number', String(t / 5730), `n = log(${fmt(frac)}) / log(0.5) = ${fmt(t / 5730, 4)}`), step('t = n × 5730', 'number', String(t), `${fmt(t / 5730, 4)} · 5730 = ${fmt(t, 4)} years`)],
        formula: 'N/N₀ = (½)ⁿ with n = t / t½', concept: 'Every 5730 years, half of the remaining carbon-14 is gone.', explanation: `${fmt(frac * 100)}% is what remains after n = log(${fmt(frac)}) / log(0.5) = ${fmt(t / 5730, 4)} half-lives. Each one takes 5730 years: ${fmt(t / 5730, 4)} · 5730 = ${fmt(t, 4)} years.`, solver: res,
      };
    }
    const m0 = pick(r, [80, 100, 64, 200, 960]), th = pick(r, [8, 6, 2, 5, 12]), n = randInt(r, 1, 4);
    const t = th * n, m = m0 * 0.5 ** n, halves = Array.from({ length: n + 1 }, (_, i) => fmt(m0 * 0.5 ** i)).join(' → ');
    return {
      prompt: `A sample initially has ${m0} mg of a radioisotope with a half-life of ${th} days. How much remains after ${t} days?`, kind: 'number', answer: String(m), unit: 'mg', tolerance: 0.005,
      steps: [step('Number of half-lives n = t / t½', 'number', String(n), `n = ${t}/${th} = ${n}`), step(`Halve ${m0} mg ${n === 1 ? 'once' : `${n} times`}.`, 'number', String(m), `${halves} mg`)],
      formula: 'm = m₀(½)ⁿ with n = t / t½', concept: 'Each half-life removes half of what is left.', explanation: `${t} days are ${t}/${th} = ${n} half-li${n === 1 ? 'fe' : 'ves'}, and each one halves what is left: ${halves} mg.`, mistakes: 'Taking away the same amount every time instead of half of what is left.', solver: C.halfLife({ m0, t, th }),
    };
  },
  dose: (r) => {
    const E = pick(r, [0.5, 1.2, 1.4, 2.0, 0.08]), m = pick(r, [70, 60, 50, 0.5, 4]);
    const D = E / m;
    return {
      prompt: `A ${m} kg ${m < 5 ? 'tissue sample' : 'person'} absorbs ${E} J of radiation energy. What is the absorbed dose in gray?`, kind: 'number', answer: String(D), unit: 'Gy', tolerance: 0.005,
      steps: [step('D = E / m', 'number', String(D), `D = ${E}/${m} = ${fmt(D, 4)} Gy`)],
      formula: 'D = E/m; 1 Gy = 1 J/kg', concept: 'Absorbed dose is energy deposited per kilogram.', explanation: `1 Gy means 1 J for every kg. ${E} J in ${m} kg is ${E} / ${m} = ${fmt(D, 4)} Gy.`, mistakes: 'Dividing the mass by the energy.', solver: C.absorbedDose({ E_J: E, m_kg: m }),
    };
  },
};

// ======================= numbers and statistics =======================
/** population or sample, parameter or statistic */
function wholeOrPart(r: R): GenOut {
  const [where, all, part, did] = pick(r, [
    ['A school has 1,200 students', 'all 1,200 students', '80 of the students', 'were asked'], ['A village has 900 households', 'all 900 households', '60 of the households', 'were visited'],
    ['A factory made 5,000 light bulbs', 'all 5,000 light bulbs', '100 of the light bulbs', 'were tested'], ['A farm has 300 mango trees', 'all 300 trees', '25 of the trees', 'were measured'],
    ['A library owns 8,000 books', 'all 8,000 books', '200 of the books', 'were checked'], ['A company has 450 employees', 'all 450 employees', '50 of the employees', 'were asked'],
  ] as const);
  const whole = r() < 0.5, value = r() < 0.5, a = value ? (whole ? 'parameter' : 'statistic') : whole ? 'population' : 'sample';
  const who = `${whole ? all[0].toUpperCase() + all.slice(1) : part} ${did}`, reason = whole ? `${who}: that is the whole group.` : `Only ${who}: that is a part of the group.`;
  const rule = value ? 'A number worked out from the whole group is a parameter; from a part of it, it is a statistic.' : 'The whole group is the population; a part of it is a sample.';
  return {
    prompt: value ? `${where}, and ${whole ? all : part} ${did}. Is the average of their answers a parameter or a statistic?`.replace('answers', did === 'were asked' || did === 'were visited' ? 'answers' : 'results')
      : `${where}, and ${whole ? all : part} ${did}. Do they form a population or a sample?`,
    kind: 'text', answer: a,
    steps: [step('Is it the whole group, or only a part of it? Type whole or part.', 'text', whole ? 'whole' : 'part', reason), step(`${rule} Which one is it?`, 'text', a, `It is a ${a}.`)],
    formula: '', concept: rule, explanation: `${reason} So it is a ${a}.`, choices: value ? ['parameter', 'statistic'] : ['population', 'sample'], mistakes: 'Parameter goes with population, statistic goes with sample.',
  };
}
const LEVELS = {
  nominal: 'They are only names or labels: no order means anything, so the level is nominal.',
  ordinal: 'They have an order, but the steps between them are not all the same size, so the level is ordinal.',
  interval: 'The steps are all the same size, but 0 is only a point on the scale and does not mean “nothing”, so the level is interval.',
  ratio: 'The steps are all the same size and 0 means there is nothing of it, so the level is ratio.',
};
/** nominal, ordinal, interval or ratio */
function levelOf(r: R): GenOut {
  const [what, level] = pick(r, [
    ['the eye colours of students', 'nominal'], ['the numbers on the shirts of players', 'nominal'], ['the blood types of donors', 'nominal'], ['the languages spoken in a town', 'nominal'],
    ['the places in a race (1st, 2nd, 3rd)', 'ordinal'], ['shirt sizes (small, medium, large)', 'ordinal'], ['answers from “strongly disagree” to “strongly agree”', 'ordinal'], ['ranks in the army', 'ordinal'],
    ['temperatures in degrees Celsius', 'interval'], ['calendar years', 'interval'], ['temperatures in degrees Fahrenheit', 'interval'],
    ['the weights of babies in kilograms', 'ratio'], ['the heights of trees in metres', 'ratio'], ['the travel times to school in minutes', 'ratio'], ['the number of brothers and sisters', 'ratio'],
  ] as const);
  const asked: SolveStep[] = [];
  const ask = (q: string, yes: boolean, why: string) => asked.push(step(`${q} Type yes or no.`, 'text', yes ? 'yes' : 'no', why));
  ask('Can they be put in an order that means something?', level !== 'nominal', level === 'nominal' ? 'No, they are only names or labels.' : 'Yes, some come before others.');
  if (level !== 'nominal') ask('Is every step from one value to the next the same size?', level !== 'ordinal', level === 'ordinal' ? 'No, only the order is known, not how far apart they are.' : 'Yes, one unit is the same everywhere on the scale.');
  if (level === 'interval' || level === 'ratio') ask('Does 0 mean that there is nothing of it?', level === 'ratio', level === 'ratio' ? 'Yes, 0 means none at all.' : 'No, 0 is only a point on the scale.');
  return {
    prompt: `Which level of measurement fits ${what}: nominal, ordinal, interval or ratio?`, kind: 'text', answer: level,
    steps: [...asked, step('Which level is that?', 'text', level, LEVELS[level])],
    formula: '', concept: 'Nominal: names. Ordinal: names with an order. Interval: equal steps. Ratio: equal steps and a true zero.', explanation: LEVELS[level], choices: Object.keys(LEVELS),
  };
}

const mmw: Record<string, Gen> = {
  mod: (r, diff) => {
    const choice = diff === 'easy' ? 0 : randInt(r, 0, 2);
    if (choice === 0) {
      const n = pick(r, [3, 5, 7, 9, 12]); const a = randInt(r, 10, 99) * (diff === 'hard' ? pick(r, [1, -1]) : 1);
      return {
        prompt: `Evaluate ${a} mod ${n}.`, kind: 'number', answer: String(M.mod(a, n)),
        steps: [step(`Divide ${a} by ${n}: what is the remainder (0 to ${n - 1})?`, 'number', String(M.mod(a, n)), remainder(a, n))],
        formula: 'm mod n = remainder of m ÷ n', concept: 'Modular arithmetic keeps only the remainder.', explanation: `${remainder(a, n)}, so the remainder is ${M.mod(a, n)}.`, mistakes: a < 0 ? 'Giving a negative remainder: it always lies between 0 and the modulus.' : 'Giving the quotient instead of the remainder.', solver: M.modValue(a, n),
      };
    }
    if (choice === 1) {
      const start = randInt(r, 1, 12), add = randInt(r, 5, 40);
      const res = M.clockArithmetic('12h', start, add); const v = M.mod(start + add, 12) || 12;
      return {
        prompt: `It is ${start} o'clock. What time will it be in ${add} hours (12-hour clock)?`, kind: 'number', answer: String(v),
        steps: [step(`(${start} + ${add}) mod 12 (use 12 for a remainder of 0)`, 'number', String(v), `${start + add} mod 12 = ${M.mod(start + add, 12)}`)],
        formula: 'Clock arithmetic is arithmetic modulo 12', concept: 'After 12 o’clock the clock starts again.', explanation: `${start} + ${add} = ${start + add} hours. A clock starts again after every 12: ${remainder(start + add, 12)}${v === 12 ? ', and a remainder of 0 is 12 o’clock' : `, so it is ${v} o’clock`}.`, solver: res,
      };
    }
    const n = pick(r, [3, 4, 5, 6, 7]); const a = randInt(r, 10, 60); const b = randInt(r, 1, 30);
    const res = M.congruenceCheck(a, b, n);
    const truth = (a - b) % n === 0;
    return {
      prompt: `True or false (type true/false): ${a} ≡ ${b} (mod ${n}).`, kind: 'text', answer: truth ? 'true' : 'false',
      steps: [step(`Is (${a} − ${b})/${n} an integer? Type true or false.`, 'text', truth ? 'true' : 'false', `(${a - b})/${n} = ${fmt((a - b) / n)}`)],
      formula: 'a ≡ b (mod n) ⇔ (a − b)/n ∈ Z', concept: 'Congruent numbers leave the same remainder.', explanation: `${a} leaves the remainder ${M.mod(a, n)} and ${b} leaves ${M.mod(b, n)} when divided by ${n}: ${truth ? 'the same, so it is true' : 'not the same, so it is false'}.`, choices: ['true', 'false'], solver: res,
    };
  },
  modops: (r, diff) => {
    const choice = randInt(r, 0, diff === 'easy' ? 1 : 3);
    const n = pick(r, [5, 6, 7, 8, 9, 11, 12, 13]);
    if (choice <= 1) {
      const op = pick(r, ['+', '-', '×'] as const), a = randInt(r, 5, 40), b = randInt(r, 5, 40);
      const res = M.modOperation(op, a, b, n);
      const raw = op === '+' ? a + b : op === '-' ? a - b : a * b;
      return {
        prompt: `Evaluate (${a} ${op} ${b}) mod ${n}.`, kind: 'number', answer: String(M.mod(raw, n)),
        steps: [step(`Compute ${a} ${op} ${b}.`, 'number', String(raw), `${raw}`), step(`What is the remainder of ${raw} divided by ${n}?`, 'number', String(M.mod(raw, n)), remainder(raw, n))],
        formula: 'Operate, then take the remainder', concept: raw < 0 ? 'For a negative result, add the modulus until it is no longer negative.' : 'Do the operation first, then keep only the remainder.', explanation: `${a} ${op} ${b} = ${raw}, and ${remainder(raw, n)}: the remainder is ${M.mod(raw, n)}.`, solver: res,
      };
    }
    if (choice === 2) {
      const a = randInt(r, 1, n - 1);
      const res = M.multiplicativeInverse(a, n);
      const inv = Number(res.answer.match(/is (\d+)$/)?.[1] ?? NaN);
      if (!Number.isNaN(inv)) {
        return {
          prompt: `In mod ${n} arithmetic, find the multiplicative inverse of ${a}.`, kind: 'number', answer: String(inv),
          steps: [step(`Try x = 1, 2, … until ${a}x ≡ 1 (mod ${n}).`, 'number', String(inv), `${a}·${inv} = ${a * inv} ≡ 1`)],
          formula: 'ax ≡ 1 (mod n)', concept: 'A number has a multiplicative inverse only when it shares no factor with the modulus.', explanation: `Look for the number that gives the remainder 1: ${a} · ${inv} = ${a * inv}, and ${remainder(a * inv, n)}. So the inverse of ${a} is ${inv}.`, solver: res,
        };
      }
    }
    const a = randInt(r, 1, 6), b = randInt(r, 0, 9), c = randInt(r, 0, n - 1);
    const res = M.solveCongruence(a, b, 0, c, n);
    const sols: number[] = [];
    for (let x = 0; x < n; x++) if ((a * x + b - c) % n === 0) sols.push(x);
    if (!sols.length) {
      const inv = M.additiveInverse(a, n);
      return {
        prompt: `In mod ${n} arithmetic, find the additive inverse of ${a}.`, kind: 'number', answer: String(M.mod(n - a, n)),
        steps: [step(`${n} − ${a} = ?`, 'number', String(M.mod(n - a, n)), inv.answer)],
        formula: 'a + x ≡ 0 (mod n)', concept: 'A number plus its additive inverse equals the modulus.', explanation: `${a} + ${M.mod(n - a, n)} = ${a + M.mod(n - a, n)}, which leaves no remainder when divided by ${n}. So the additive inverse of ${a} is ${M.mod(n - a, n)}.`, solver: inv,
      };
    }
    return {
      prompt: `Solve ${a}x + ${b} ≡ ${c} (mod ${n}). Give the smallest whole-number solution.`, kind: 'number', answer: String(sols[0]),
      steps: [step(`Try x = 0, 1, …, ${n - 1}. Which is the first that works?`, 'number', String(sols[0]), res.answer)],
      formula: 'Search whole numbers less than the modulus', concept: 'Only the numbers below the modulus have to be tried: after that the remainders repeat.', explanation: `Try 0, 1, 2, …: x = ${sols[0]} is the first that works, because ${a} · ${sols[0]} + ${b} = ${a * sols[0] + b}, and ${remainder(a * sols[0] + b, n)}.`, solver: res,
    };
  },
  data: (r, diff) => {
    const kinds: Record<Difficulty, ('group' | 'count' | 'level')[]> = { easy: ['count', 'group'], medium: ['count', 'group', 'level'], hard: ['count', 'level'] };
    const kind = pick(r, kinds[diff]);
    if (kind === 'group') return wholeOrPart(r);
    if (kind === 'level') return levelOf(r);
    const N = { easy: 8, medium: 12, hard: 16 }[diff], low = randInt(r, 1, 15);
    const list = Array.from({ length: N }, () => low + randInt(r, 0, 4)), t = M.frequencyTable(list);
    const ask = pick(r, diff === 'easy' ? ['f'] as const : diff === 'medium' ? ['f', 'cf'] as const : ['cf', 'rf'] as const);
    // "at or below the lowest score" would be the plain frequency again
    const row = pick(r, ask === 'cf' && t.table.length > 1 ? t.table.slice(0, -1) : t.table), scores = `Scores: ${list.join(', ')}.`;
    const count = step(`Go through the list and count every ${row.x}. How many are there?`, 'number', String(row.f), `${row.x} appears ${row.f === 1 ? 'once' : `${row.f} times`}.`);
    if (ask === 'f') return {
      prompt: `${scores} What is the frequency of ${row.x}?`, kind: 'number', answer: String(row.f), steps: [count],
      formula: 'f = how many times the score occurs', concept: 'The frequency of a score is how often it appears in the list.', explanation: `${row.x} appears ${row.f === 1 ? 'once' : `${row.f} times`}, so f = ${row.f}.`, solver: t,
    };
    if (ask === 'cf') return {
      prompt: `${scores} What is the cumulative frequency of ${row.x}?`, kind: 'number', answer: String(row.cf),
      steps: [count, step(`How many scores are lower than ${row.x}?`, 'number', String(row.cf - row.f), `${row.cf - row.f} of the scores are lower than ${row.x}.`), step('Add the two counts.', 'number', String(row.cf), `${row.f} + ${row.cf - row.f} = ${row.cf}`)],
      formula: 'cf = how many scores are at or below the score', concept: 'Cumulative means added up: count from the lowest score up to this one.', explanation: `${row.cf - row.f} scores are lower than ${row.x} and ${row.f} ${row.f === 1 ? 'is' : 'are'} exactly ${row.x}: cf = ${row.cf - row.f} + ${row.f} = ${row.cf}.`,
      mistakes: 'Counting only the score itself gives the plain frequency, not the cumulative one.', wrong: [row.f, row.cf - row.f, N - row.cf], solver: t,
    };
    const share = num((row.f / N) * 100, 2);
    return {
      prompt: `${scores} What percent of the scores are ${row.x}?`, kind: 'number', answer: share, tolerance: 0.1, unit: '%',
      steps: [count, step('How many scores are there in all (N)?', 'number', String(N), `N = ${N}`), step('Divide and multiply by 100.', 'number', share, `${row.f} / ${N} × 100 = ${share}%`)],
      formula: 'relative frequency = f / N × 100%', concept: 'The relative frequency is the part of all scores that a score takes up.', explanation: `${row.f} of the ${N} scores: ${row.f} / ${N} × 100 = ${share}%.`, wrong: [row.f, (row.cf / N) * 100, ((row.f + 1) / N) * 100], solver: t,
    };
  },
  central: (r, diff) => {
    const N = diff === 'easy' ? 5 : diff === 'medium' ? 8 : 11;
    const which = pick(r, ['mean', 'median', 'mode'] as const);
    let xs = Array.from({ length: N }, () => randInt(r, 10, 99));
    if (which === 'mode') {
      // one score comes more often than any other
      const most = xs[0], rest = new Set<number>(), times = diff === 'easy' ? 2 : 3;
      while (rest.size < N - times) { const x = randInt(r, 10, 99); if (x !== most) rest.add(x); }
      const others = [...rest];
      if (diff !== 'easy') others[1] = others[0];
      xs = shuffle([...Array<number>(times).fill(most), ...others], r);
    }
    const s = M.computeStats(xs), list = `${xs.join(', ')}`, order = `In order: ${s.sorted.join(', ')}.`, half = Math.floor(N / 2);
    const common = { kind: 'number' as const, tolerance: 0.001, solver: M.centralTendency(xs) };
    if (which === 'mean') return {
      ...common, prompt: `Find the mean of: ${list}.`, answer: String(s.mean),
      steps: [step('Add all the scores. ΣX = ?', 'number', String(s.sum), `ΣX = ${s.sum}`), step('How many scores are there (N)?', 'number', String(N), `N = ${N}`), step('Divide: X̄ = ΣX / N', 'number', String(s.mean), `X̄ = ${s.sum} / ${N} = ${fmt(s.mean)}`)],
      formula: 'X̄ = ΣX / N', concept: 'The mean shares the total out equally among all scores.', explanation: `The ${N} scores add up to ${s.sum}, and ${s.sum} / ${N} = ${fmt(s.mean)}.`, wrong: [s.median, (s.hs + s.ls) / 2, s.sum / (N - 1)],
    };
    if (which === 'mode') return {
      ...common, prompt: `Find the mode of: ${list}.`, answer: String(s.modes[0]),
      steps: [step('Which score appears most often?', 'number', String(s.modes[0]), `${s.modes[0]} appears ${xs.filter((x) => x === s.modes[0]).length} times.`)],
      formula: 'Mode = the score that occurs most often', concept: 'Put the scores in order: equal ones then stand next to each other and are easy to count.',
      explanation: `${order} ${s.modes[0]} appears ${xs.filter((x) => x === s.modes[0]).length} times, more often than any other score.`, mistakes: 'The mode is the score itself, not how many times it appears.', wrong: xs.filter((x) => x !== s.modes[0]),
    };
    const [low, high] = [s.sorted[half - 1], s.sorted[half]], nth = (n: number) => `${n}${n === 3 ? 'rd' : 'th'}`;
    return {
      ...common, prompt: `Find the median of: ${list}.`, answer: String(s.median),
      steps: N % 2
        ? [step(`Put the scores in order, lowest first. Which one is in the middle (the ${nth(half + 1)} of ${N})?`, 'number', String(s.median), order)]
        : [step(`Put the scores in order, lowest first. What is the ${nth(half)} of the ${N}?`, 'number', String(low), order), step(`What is the ${nth(half + 1)}?`, 'number', String(high), order), step('Take the average of these two.', 'number', String(s.median), `(${low} + ${high}) / 2 = ${fmt(s.median)}`)],
      formula: 'Median = middle score (average the two middle scores when N is even)', concept: 'Half of the scores are below the median and half are above it, so the scores must be in order first.',
      explanation: N % 2 ? `${order} The middle one is ${fmt(s.median)}.` : `${order} The two middle ones are ${low} and ${high}: (${low} + ${high}) / 2 = ${fmt(s.median)}.`,
      mistakes: 'Taking the middle of the list before the scores are in order.', wrong: [N % 2 ? xs[half] : (xs[half - 1] + xs[half]) / 2, s.mean, (s.hs + s.ls) / 2],
    };
  },
  dispersion: (r, diff) => {
    const N = diff === 'easy' ? 5 : diff === 'medium' ? 7 : 10;
    const xs = Array.from({ length: N }, () => randInt(r, 5, 50));
    const s = M.computeStats(xs);
    const which = diff === 'easy' ? pick(r, ['range', 'sd'] as const) : pick(r, ['sd', 'variance'] as const);
    const solver = M.dispersion(xs), formula = 'Range = HS − LS; SD = √(ΣX²/N − X̄²); V = SD²';
    if (which === 'range') return {
      prompt: `Find the range of: ${xs.join(', ')}.`, kind: 'number', answer: String(s.range), tolerance: 0.002,
      steps: [step('What is the highest score (HS)?', 'number', String(s.hs), `HS = ${s.hs}`), step('What is the lowest score (LS)?', 'number', String(s.ls), `LS = ${s.ls}`), step('HS − LS = ?', 'number', String(s.range), `${s.hs} − ${s.ls} = ${s.range}`)],
      formula, concept: 'The range is the distance from the lowest to the highest score.', explanation: `The highest score is ${s.hs} and the lowest is ${s.ls}: ${s.hs} − ${s.ls} = ${s.range}.`, wrong: [s.hs, Math.abs(xs[0] - xs[N - 1]), s.ls], solver,
    };
    const ans = which === 'sd' ? s.sd : s.variance, inside = `${s.sumSq}/${N} − ${fmt(s.mean)}²`, sample = (s.variance * N) / (N - 1);
    return {
      prompt: `Find the population ${which === 'sd' ? 'standard deviation' : 'variance'} (divide by N) of: ${xs.join(', ')}.`, kind: 'number', answer: String(ans), tolerance: 0.002,
      steps: [
        step('Add the scores. ΣX = ?', 'number', String(s.sum), `ΣX = ${s.sum}, so X̄ = ${s.sum} / ${N} = ${fmt(s.mean)}`),
        step('Square every score, then add. ΣX² = ?', 'number', String(s.sumSq), `ΣX² = ${s.sumSq}`),
        ...(which === 'variance' ? [step('V = ΣX²/N − X̄²', 'number', String(s.variance), `V = ${inside} = ${fmt(s.variance)}`)] : [step('SD = √(ΣX²/N − X̄²)', 'number', String(s.sd), `SD = √(${inside}) = ${fmt(s.sd)}`)]),
      ],
      formula, concept: 'The standard deviation says how far the scores lie from the mean; the variance is its square.',
      explanation: which === 'variance' ? `V = ΣX²/N − X̄² = ${inside} = ${fmt(s.variance)}.` : `SD = √(ΣX²/N − X̄²) = √(${inside}) = ${fmt(s.sd)}.`,
      mistakes: 'Dividing by N − 1. That is for a sample; for a whole population divide by N.', wrong: which === 'sd' ? [s.variance, Math.sqrt(sample), s.range] : [s.sd, sample, s.range], solver,
    };
  },
};

export const GENERATORS: Record<string, Gen> = {
  ...Object.fromEntries(Object.entries(diffcal).map(([k, v]) => [`diffcal.${k}`, v])),
  ...Object.fromEntries(Object.entries(chem).map(([k, v]) => [`chem.${k}`, v])),
  ...Object.fromEntries(Object.entries(mmw).map(([k, v]) => [`mmw.${k}`, v])),
  ...Object.fromEntries(Object.entries(quantum).map(([k, v]) => [`qm.${k}`, v])),
};

/** what each problem maker practises */
export const METHOD_NAMES: Record<string, string> = {
  'diffcal.eval': 'Evaluating functions', 'diffcal.composite': 'Composite functions', 'diffcal.limits': 'Limits', 'diffcal.limitsInf': 'Limits at infinity',
  'diffcal.power': 'Derivatives of polynomials', 'diffcal.tangent': 'Tangent and normal lines', 'diffcal.increment': 'Increment method', 'diffcal.rules': 'Product and quotient rules',
  'diffcal.chain': 'Chain rule', 'diffcal.higher': 'Higher derivatives', 'diffcal.implicit': 'Implicit differentiation', 'diffcal.differential': 'Differentials',
  'diffcal.rate': 'Rates of change', 'diffcal.trig': 'Derivatives of trigonometric functions', 'diffcal.invtrig': 'Derivatives of inverse trigonometric functions',
  'diffcal.hyperbolic': 'Derivatives of hyperbolic functions', 'diffcal.explog': 'Derivatives of exponential and logarithmic functions', 'diffcal.lhopital': 'L’Hôpital’s rule',
  'chem.ph': 'pH and pOH', 'chem.dilution': 'Dilution', 'chem.weak': 'Weak acids and bases', 'chem.neutralization': 'Neutralization and titration', 'chem.unitcell': 'Unit cells and density',
  'chem.organic': 'Naming hydrocarbons', 'chem.nuclearEq': 'Nuclear equations', 'chem.binding': 'Binding energy', 'chem.halflife': 'Half-life', 'chem.dose': 'Absorbed dose',
  'mmw.mod': 'Modular arithmetic', 'mmw.modops': 'Operations modulo n', 'mmw.data': 'Data and frequency tables', 'mmw.central': 'Mean, median and mode', 'mmw.dispersion': 'Range, variance and standard deviation',
  'qm.density': 'Probability density', 'qm.average': 'Averages and spread', 'qm.normalize': 'Normalization', 'qm.momentum': 'Average momentum', 'qm.deBroglie': 'De Broglie wavelength',
  'qm.uncertainty': 'Uncertainty principle', 'qm.energyTime': 'Energy-time uncertainty', 'qm.superposition': 'Mixtures of stationary states', 'qm.well': 'Infinite square well', 'qm.where': 'Where is the particle?',
  'qm.oscillator': 'Harmonic oscillator', 'qm.free': 'Free particle and wave packets', 'qm.delta': 'Delta-function well', 'qm.finite': 'Bound states of a finite well', 'qm.step': 'Potential step',
  'qm.barrier': 'Tunneling', 'qm.wkb': 'WKB approximation', 'qm.inner': 'Inner products', 'qm.matrix': 'Matrices and commutators', 'qm.eigen': 'Eigenvalues of a Hermitian matrix',
  'qm.cube': 'Particle in a cubical box', 'qm.angular': 'Orbital angular momentum', 'qm.states': 'Counting quantum numbers', 'qm.hydrogen': 'Energies and light of hydrogen', 'qm.radial': 'Where is the electron?',
  'qm.spin': 'Spin measurements', 'qm.larmor': 'Spin in a magnetic field', 'qm.addSpin': 'Adding angular momenta', 'qm.count': 'Counting states of identical particles', 'qm.exchange': 'Exchange forces',
  'qm.helium': 'Energy of helium', 'qm.fermi': 'Fermi energy', 'qm.band': 'Bands and gaps', 'qm.occupation': 'Occupation numbers', 'qm.blackbody': 'Blackbody radiation',
  'qm.perturb': 'First-order perturbation theory', 'qm.second': 'Second-order energies', 'qm.degenerate': 'Degenerate perturbation theory', 'qm.fine': 'Fine structure', 'qm.zeeman': 'Zeeman effect',
  'qm.photon': 'Photons', 'qm.variational': 'Variational principle', 'qm.h2plus': 'Hydrogen molecule ion', 'qm.twoLevel': 'Transitions caused by light', 'qm.einstein': 'Emission in thermal equilibrium',
  'qm.lifetime': 'Lifetime of excited states', 'qm.selection': 'Selection rules', 'qm.adiabatic': 'Slow and sudden changes', 'qm.foucault': 'Foucault pendulum', 'qm.berry': 'Berry’s phase',
  'qm.fluxPhase': 'Aharonov-Bohm effect', 'qm.hardSphere': 'Hard-sphere scattering', 'qm.amplitude': 'Scattering amplitude', 'qm.partial': 'Partial waves', 'qm.rutherford': 'Rutherford scattering',
  'qm.bell': 'Bell’s theorem', 'qm.zeno': 'Quantum Zeno effect',
};

export function hasGenerator(id: string | null | undefined): id is string {
  return !!id && id in GENERATORS;
}

export function buildHints(g: Pick<GenOut, 'steps' | 'concept' | 'formula' | 'explanation' | 'solver'>): Hint[] {
  const first = g.steps[0];
  return [
    { level: 'small', text: first ? `Start here: ${first.prompt}` : 'Read the problem carefully and list what is given.' },
    { level: 'concept', text: g.concept },
    { level: 'formula', text: g.formula ? `Formula: ${g.formula}` : g.concept },
    { level: 'step', text: first ? `${first.prompt} → ${first.explanation}` : g.explanation },
    { level: 'full', text: g.solver?.ok ? g.solver.steps.map((s) => `${s.title}: ${s.math || s.detail}`).join('\n') + `\n${g.solver.answer}` : g.explanation },
  ];
}

let genCounter = 0;
/** made-up problems have negative ids: they are never stored */
export const nextProblemId = (seed: number) => -(++genCounter * 100000 + (seed % 100000));

/** Create a (non-stored) problem question from a generator. IDs are negative. */
export function generateQuestion(generatorId: string, ctx: { subjectId: number; topicId: number | null; difficulty: Difficulty; seed?: number }): Question | null {
  const g = GENERATORS[generatorId];
  if (!g) return null;
  const seed = ctx.seed ?? Math.floor(Math.random() * 2 ** 31);
  let out: GenOut;
  try { out = g(rng(seed), ctx.difficulty); } catch (e) { console.warn('generator failed', generatorId, e); return null; }
  const data: ProblemData = {
    answerKind: out.kind, answer: out.answer, tolerance: out.tolerance, unit: out.unit, variable: out.variable,
    steps: out.steps, hints: buildHints(out), method: generatorId, ...(out.choices ? { choices: out.choices } : {}), ...(out.wrong ? { wrong: out.wrong } : {}),
  };
  return {
    id: nextProblemId(seed),
    subject_id: ctx.subjectId, topic_id: ctx.topicId, type: 'problem_solving', difficulty: ctx.difficulty,
    prompt: out.prompt, data, explanation: out.explanation,
    solution: out.solver?.ok ? out.solver.steps.map((s) => `${s.title}: ${s.math || s.detail}`) : out.steps.map((s) => `${s.prompt} → ${s.explanation}`),
    formula: out.formula, common_mistakes: out.mistakes ?? '', objective: out.objective ?? '',
    source_document_id: null, source_page: null, source_label: null, origin: 'generated',
    created_at: new Date().toISOString(),
  };
}

/** Turns a problem into multiple choice with believable wrong answers (for quiz modes). */
export function asMultipleChoice(q: Question, seed = Date.now()): Question {
  const d = q.data as ProblemData;
  if (q.type === 'problem_solving' && d.choices?.includes(d.answer)) return { ...q, type: 'multiple_choice', prompt: q.prompt.replace(/ \(type [^)]*\)/i, ''), data: { choices: d.choices, answer: d.choices.indexOf(d.answer) } };
  if (q.type !== 'problem_solving' || d.answerKind !== 'number') return q;
  const r = rng(seed);
  const v = Number(d.answer.split('|')[0]);
  const show = (n: number) => (Math.abs(n) >= 1e4 || (Math.abs(n) < 1e-3 && n !== 0) ? sci(n, 3) : String(Number(n.toPrecision(4))));
  const cands = new Set<string>([show(v)]);
  // a lost minus sign is a common slip in calculus; an amount of something is never below zero, and a count stays whole
  const signs = v < 0 || !!d.method?.startsWith('diffcal.');
  const muts = signs ? [v * 2, v / 2, -v, v + 1, v - 1, v * 10, v / 10, v + 2, v * 1.5]
    : Number.isInteger(v) && v <= 40 ? [v + 1, v - 1, v + 2, v - 2, v + 3, v * 2, ...(v % 2 ? [] : [v / 2])].filter((x) => x >= 0)
      : [v * 2, v / 2, v * 10, v / 10, v * 1.5, v * 0.8, ...(v > 0.5 && v < 14 ? [14 - v] : [])];
  // so close that it would count as right
  const same = (n: number) => Math.abs(n - v) <= Math.abs(v) * Math.max(0.02, (d.tolerance ?? 0) * 1.5);
  for (const m of [...shuffle(d.wrong ?? [], r), ...shuffle(muts, r)]) { if (cands.size >= 4) break; if (Number.isFinite(m) && !same(m)) cands.add(show(m)); }
  // very big or small numbers: a few units more change nothing that is shown
  for (let i = 0; cands.size < 4 && i < 60; i++) cands.add(show(Math.abs(v) > 100 || Math.abs(v) < 0.5 ? (v || 1) * (1.2 + i * 0.3) : v + randInt(r, 3, 9)));
  const choices = shuffle([...cands], r);
  return { ...q, type: 'multiple_choice', data: { choices: choices.map((c) => withUnit(c, d.unit)), answer: choices.indexOf(show(v)) } };
}
