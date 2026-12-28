// Modular arithmetic and statistics solvers.
// Modular arithmetic: m mod n is the remainder (0..n−1); congruence equations and inverses are found by
// trying the whole numbers less than the modulus.
// Statistics: the SD uses the computational method SD = √(ΣX²/N − X̄²) with N; Variance = SD².
import type { SolverResult, SolverStep } from '@/types';
import { fmt } from '@/services/math';

const fail = (error: string): SolverResult => ({ ok: false, error, given: [], unknown: '', formula: '', steps: [], answer: '' });
const isInt = (n: number) => Number.isInteger(n);

export function mod(a: number, n: number): number {
  return ((a % n) + n) % n;
}

// ---------------- modular arithmetic ----------------
export function modValue(a: number, n: number): SolverResult {
  if (!isInt(a) || !isInt(n) || n < 1) return fail('Use integers with a modulus n ≥ 1');
  const q = Math.floor(a / n), r = mod(a, n);
  return {
    ok: true, given: [{ label: 'a', value: String(a) }, { label: 'n', value: String(n) }], unknown: `${a} mod ${n}`,
    formula: 'm mod n = the remainder when m is divided by n (0 ≤ r < n)',
    steps: [
      { title: 'Divide by the modulus', detail: 'Write a = n·q + r with 0 ≤ r < n.', math: `${a} = (${n})(${q}) + ${r}` },
      { title: 'Remainder', detail: '', math: `${a} mod ${n} = ${r}` },
    ],
    answer: `${a} mod ${n} = ${r}`,
  };
}

export function congruenceCheck(a: number, b: number, n: number): SolverResult {
  if (![a, b, n].every(isInt) || n < 1) return fail('Use integers with n ≥ 1');
  const diff = a - b;
  const ok = diff % n === 0;
  return {
    ok: true, given: [{ label: 'a', value: String(a) }, { label: 'b', value: String(b) }, { label: 'n', value: String(n) }],
    unknown: `Is ${a} ≡ ${b} (mod ${n})?`, formula: 'a ≡ b (mod n) when (a − b)/n is an integer',
    steps: [
      { title: 'Subtract', detail: '', math: `a − b = ${a} − ${b < 0 ? `(${b})` : b} = ${diff}` },
      { title: 'Divide by n', detail: '', math: `${diff} / ${n} = ${fmt(diff / n)} ${ok ? '∈ Z' : '∉ Z'}` },
      { title: 'Check with remainders', detail: 'Both numbers must leave the same remainder.', math: `${a} mod ${n} = ${mod(a, n)},  ${b} mod ${n} = ${mod(b, n)}` },
    ],
    answer: ok ? `True: ${a} ≡ ${b} (mod ${n})` : `False: ${a} ≢ ${b} (mod ${n})`,
  };
}

export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** Clock arithmetic: 12-hour clock (0..11 with 0 = 12 o'clock) or days of the week (Monday = 0). */
export function clockArithmetic(kind: '12h' | 'week', start: number, delta: number): SolverResult {
  const n = kind === '12h' ? 12 : 7;
  const raw = start + delta;
  const r = mod(raw, n);
  const label = kind === '12h' ? `${r === 0 ? 12 : r} o'clock` : DAYS[r];
  const startLabel = kind === '12h' ? `${start} o'clock` : DAYS[mod(start, 7)];
  return {
    ok: true, given: [{ label: 'Start', value: startLabel }, { label: delta >= 0 ? 'Add' : 'Subtract', value: String(Math.abs(delta)) }],
    unknown: 'resulting time/day', formula: kind === '12h' ? 'Work modulo 12 (12 o\'clock ↔ 0)' : 'Days repeat every 7: Monday = 0 … Sunday = 6',
    steps: [
      { title: kind === '12h' ? 'Add / subtract the hours' : 'Add the days', detail: '', math: `${start} ${delta >= 0 ? '+' : '−'} ${Math.abs(delta)} = ${raw}` },
      { title: `Reduce modulo ${n}`, detail: 'Take the remainder.', math: `${raw} mod ${n} = ${r}` },
    ],
    answer: label,
  };
}

// ---------------- operations modulo n ----------------
export function modOperation(op: '+' | '-' | '×', a: number, b: number, n: number): SolverResult {
  if (![a, b, n].every(isInt) || n < 1) return fail('Use integers with n ≥ 1');
  const raw = op === '+' ? a + b : op === '-' ? a - b : a * b;
  const r = mod(raw, n);
  const steps: SolverStep[] = [
    { title: op === '+' ? 'Add' : op === '-' ? 'Subtract' : 'Multiply', detail: '', math: `${a} ${op} ${b} = ${raw}` },
  ];
  if (raw < 0) steps.push({ title: 'Negative result', detail: `Add the modulus until the result is a whole number less than ${n}.`, math: `${raw} + ${Math.ceil(-raw / n) * n} = ${r}` });
  else steps.push({ title: 'Divide by the modulus', detail: '', math: `${raw} = (${n})(${Math.floor(raw / n)}) + ${r}` });
  return {
    ok: true, given: [{ label: 'Expression', value: `(${a} ${op} ${b}) mod ${n}` }], unknown: 'result', formula: 'Operate, then take the remainder modulo n',
    steps, answer: `(${a} ${op} ${b}) mod ${n} = ${r}`,
  };
}

export function additiveInverse(a: number, n: number): SolverResult {
  if (!isInt(a) || !isInt(n) || n < 2) return fail('Use integers with n ≥ 2');
  const ar = mod(a, n);
  const inv = mod(n - ar, n);
  return {
    ok: true, given: [{ label: 'a', value: String(a) }, { label: 'n', value: String(n) }], unknown: 'additive inverse',
    formula: 'a + x ≡ 0 (mod n); a number plus its additive inverse equals the modulus',
    steps: [
      ...(ar !== a ? [{ title: 'Reduce a first', detail: '', math: `${a} mod ${n} = ${ar}` }] : []),
      { title: 'Subtract from the modulus', detail: '', math: `x = ${n} − ${ar} = ${inv}` },
      { title: 'Check', detail: '', math: `${ar} + ${inv} = ${ar + inv} ≡ 0 (mod ${n})` },
    ],
    answer: `The additive inverse of ${a} in mod ${n} is ${inv}`,
  };
}

export function multiplicativeInverse(a: number, n: number): SolverResult {
  if (!isInt(a) || !isInt(n) || n < 2) return fail('Use integers with n ≥ 2');
  const steps: SolverStep[] = [{ title: 'Set up', detail: `Solve ${a}x ≡ 1 (mod ${n}) by trying x = 1, 2, …, ${n - 1}.`, math: '' }];
  let found: number | null = null;
  for (let x = 1; x < n; x++) {
    const v = mod(a * x, n);
    if (x <= 12 || v === 1) steps.push({ title: `x = ${x}`, detail: v === 1 ? 'true congruence' : 'not a true congruence', math: `${a}(${x}) = ${a * x} ≡ ${v} (mod ${n})` });
    if (v === 1) { found = x; break; }
  }
  if (found === null) {
    steps.push({ title: 'No inverse', detail: `${a} and ${n} share a common factor (gcd = ${gcd(a, n)}), so no x works.`, math: '' });
    return { ok: true, given: [{ label: 'a', value: String(a) }, { label: 'n', value: String(n) }], unknown: 'multiplicative inverse', formula: 'ax ≡ 1 (mod n)', steps, answer: `${a} has no multiplicative inverse in mod ${n}` };
  }
  return { ok: true, given: [{ label: 'a', value: String(a) }, { label: 'n', value: String(n) }], unknown: 'multiplicative inverse', formula: 'ax ≡ 1 (mod n)', steps, answer: `The multiplicative inverse of ${a} in mod ${n} is ${found}` };
}

export function gcd(a: number, b: number): number {
  a = Math.abs(a); b = Math.abs(b);
  while (b) [a, b] = [b, a % b];
  return a;
}

/** Solve a·x + b ≡ c·x + d (mod n) by trying whole numbers 0..n−1, then list the solution pattern. */
export function solveCongruence(a: number, b: number, c: number, d: number, n: number): SolverResult {
  if (![a, b, c, d, n].every(isInt) || n < 1) return fail('Use integers with n ≥ 1');
  const lhs = `${a}x ${b < 0 ? '−' : '+'} ${Math.abs(b)}`;
  const rhs = c || d ? `${c ? `${c}x ` : ''}${c ? (d < 0 ? '− ' : '+ ') + Math.abs(d) : d}` : '0';
  const steps: SolverStep[] = [{ title: 'Try whole numbers less than the modulus', detail: `x = 0, 1, …, ${n - 1}. A value works when (left − right)/n is an integer.`, math: '' }];
  const sols: number[] = [];
  for (let x = 0; x < n; x++) {
    const L = a * x + b, R = c * x + d;
    const okx = (L - R) % n === 0;
    if (okx) sols.push(x);
    if (n <= 13 || okx) steps.push({ title: `x = ${x}`, detail: okx ? 'true congruence ✓' : 'not true', math: `(${L} − ${R}) / ${n} = ${fmt((L - R) / n)}` });
  }
  if (!sols.length) {
    return { ok: true, given: [{ label: 'Equation', value: `${lhs} ≡ ${rhs} (mod ${n})` }], unknown: 'x', formula: 'Search 0 ≤ x < n', steps, answer: 'No solution' };
  }
  const pattern = sols.map((s) => `${s}, ${s + n}, ${s + 2 * n}, …`).join('  and  ');
  steps.push({ title: 'All solutions', detail: `Add multiples of ${n} to each solution.`, math: pattern });
  return {
    ok: true, given: [{ label: 'Equation', value: `${lhs} ≡ ${rhs} (mod ${n})` }], unknown: 'x', formula: 'Search 0 ≤ x < n, then add multiples of n',
    steps, answer: `x ≡ ${sols.join(', ')} (mod ${n}) → ${pattern}`,
  };
}

/** ISBN-13 check digit. */
export function isbn13(first12: string): SolverResult {
  const digits = first12.replace(/\D/g, '').split('').map(Number);
  if (digits.length !== 12) return fail('Enter the first 12 digits');
  const sum = digits.reduce((s, dgt, i) => s + dgt * (i % 2 === 0 ? 1 : 3), 0);
  const check = mod(10 - mod(sum, 10), 10);
  return {
    ok: true, given: [{ label: 'First 12 digits', value: digits.join('') }], unknown: 'check digit', formula: 'Weights 1,3,1,3,…; total + check ≡ 0 (mod 10)',
    steps: [
      { title: 'Weighted sum', detail: 'Multiply digits alternately by 1 and 3', math: digits.map((dgt, i) => `${dgt}·${i % 2 === 0 ? 1 : 3}`).join(' + ') + ` = ${sum}` },
      { title: 'Check digit', detail: 'Smallest digit that makes the total divisible by 10', math: `(${sum} + c) mod 10 = 0 → c = ${check}` },
    ],
    answer: `Check digit = ${check}`,
  };
}

// ---------------- statistics ----------------
export function parseData(text: string): number[] {
  return text.split(/[\s,;]+/).map((t) => t.trim()).filter(Boolean).map(Number).filter((n) => Number.isFinite(n));
}

export interface Stats {
  N: number; sum: number; sumSq: number; mean: number; median: number; modes: number[];
  range: number; hs: number; ls: number; sd: number; variance: number; sorted: number[];
}

export function computeStats(xs: number[]): Stats {
  const N = xs.length;
  const sorted = [...xs].sort((a, b) => a - b);
  const sum = xs.reduce((a, b) => a + b, 0);
  const sumSq = xs.reduce((a, b) => a + b * b, 0);
  const mean = sum / N;
  const median = N % 2 ? sorted[(N - 1) / 2] : (sorted[N / 2 - 1] + sorted[N / 2]) / 2;
  const counts = new Map<number, number>();
  xs.forEach((x) => counts.set(x, (counts.get(x) ?? 0) + 1));
  const maxC = Math.max(...counts.values());
  const modes = maxC > 1 ? [...counts.entries()].filter(([, c]) => c === maxC).map(([x]) => x).sort((a, b) => a - b) : [];
  const variance = Math.max(0, sumSq / N - mean * mean);
  const sd = Math.sqrt(variance);
  return { N, sum, sumSq, mean, median, modes, range: sorted[N - 1] - sorted[0], hs: sorted[N - 1], ls: sorted[0], sd, variance, sorted };
}

const r4 = (n: number) => fmt(n, 6);

export function centralTendency(xs: number[]): SolverResult {
  if (xs.length < 1) return fail('Enter at least one number');
  const s = computeStats(xs);
  const mid = s.N % 2 ? `the ${(s.N + 1) / 2}th score` : `average of the ${s.N / 2}th and ${s.N / 2 + 1}th scores`;
  return {
    ok: true, given: [{ label: 'Data', value: xs.join(', ') }, { label: 'N', value: String(s.N) }], unknown: 'mean, median, mode',
    formula: 'X̄ = ΣX / N;  median = middle score of the arranged data;  mode = most frequent score',
    steps: [
      { title: 'Mean', detail: 'Add all scores and divide by N', math: `X̄ = ${r4(s.sum)} / ${s.N} = ${r4(s.mean)}` },
      { title: 'Arrange the scores', detail: 'Lowest to highest', math: s.sorted.join(', ') },
      { title: 'Median', detail: `N = ${s.N} is ${s.N % 2 ? 'odd' : 'even'} → ${mid}`, math: `Median = ${r4(s.median)}` },
      { title: 'Mode', detail: 'The score(s) that occur most often', math: s.modes.length ? s.modes.join(', ') : 'no mode (no score repeats)' },
    ],
    answer: `Mean = ${r4(s.mean)}\nMedian = ${r4(s.median)}\nMode = ${s.modes.length ? s.modes.join(', ') : 'none'}`,
  };
}

export function dispersion(xs: number[]): SolverResult {
  if (xs.length < 2) return fail('Enter at least two numbers');
  const s = computeStats(xs);
  return {
    ok: true, given: [{ label: 'Data', value: xs.join(', ') }, { label: 'N', value: String(s.N) }], unknown: 'range, standard deviation, variance',
    formula: 'Range = HS − LS;  SD = √(ΣX²/N − X̄²) (computational method);  V = SD²',
    steps: [
      { title: 'Range', detail: 'Highest score − lowest score', math: `${r4(s.hs)} − ${r4(s.ls)} = ${r4(s.range)}` },
      { title: 'ΣX and the mean', detail: '', math: `ΣX = ${r4(s.sum)},  X̄ = ${r4(s.sum)} / ${s.N} = ${r4(s.mean)}` },
      { title: 'ΣX²', detail: 'Square every score, then add', math: `${xs.slice(0, 12).map((x) => `${x}²`).join(' + ')}${xs.length > 12 ? ' + …' : ''} = ${r4(s.sumSq)}` },
      { title: 'Standard deviation (computational method)', detail: 'SD = √(ΣX²/N − X̄²)', math: `SD = √(${r4(s.sumSq)}/${s.N} − ${r4(s.mean)}²) = √(${r4(s.sumSq / s.N)} − ${r4(s.mean ** 2)}) = ${r4(s.sd)}` },
      { title: 'Variance', detail: 'V = SD²', math: `V = ${r4(s.sd)}² = ${r4(s.variance)}` },
    ],
    answer: `Range = ${r4(s.range)}\nSD = ${r4(s.sd)}\nVariance = ${r4(s.variance)}`,
  };
}

/** ungrouped frequency distribution table (X, f, cf, relative f) */
export function frequencyTable(xs: number[]): SolverResult & { table: { x: number; f: number; cf: number; rf: number }[] } {
  if (!xs.length) return { ...fail('Enter some data'), table: [] };
  const counts = new Map<number, number>();
  xs.forEach((x) => counts.set(x, (counts.get(x) ?? 0) + 1));
  const rows = [...counts.entries()].sort((a, b) => b[0] - a[0]);
  let cf = 0;
  const asc = [...rows].reverse().map(([x, f]) => { cf += f; return { x, f, cf, rf: f / xs.length }; }).reverse();
  return {
    ok: true, given: [{ label: 'N', value: String(xs.length) }], unknown: 'frequency distribution', formula: 'f = number of times each score occurs; cf counts from the lowest score up',
    steps: [{ title: 'Tally the scores', detail: 'Highest to lowest, count occurrences', math: asc.map((r) => `${r.x}: ${r.f}`).join(',  ') },
      { title: 'Add up from the lowest score', detail: 'cf = how many scores are at or below it', math: [...asc].reverse().map((r) => `${r.x}: ${r.cf}`).join(',  ') }],
    answer: `${asc.length} distinct scores, N = ${xs.length}`,
    table: asc,
  };
}

/** z-score (relative position). */
export function zScore(x: number, mean: number, sd: number): SolverResult {
  if (!(sd > 0)) return fail('SD must be positive');
  const z = (x - mean) / sd;
  return {
    ok: true, given: [{ label: 'X', value: fmt(x) }, { label: 'X̄', value: fmt(mean) }, { label: 'SD', value: fmt(sd) }], unknown: 'z', formula: 'z = (X − X̄) / SD',
    steps: [{ title: 'Substitute', detail: '', math: `z = (${fmt(x)} − ${fmt(mean)}) / ${fmt(sd)} = ${fmt(z, 4)}` }],
    answer: `z = ${fmt(z, 4)} (${z > 0 ? 'above' : z < 0 ? 'below' : 'at'} the mean)`,
  };
}
