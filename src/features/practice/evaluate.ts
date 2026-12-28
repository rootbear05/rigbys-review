// Answer evaluation for every question type. Math answers are parsed by the locked-down math.js
// instance (never executed as code) and compared numerically.
import type {
  EvalResult, Question, MCData, TFData, MTFData, EnumerationData, IdentificationData, MatchingData,
  FillBlankData, ShortAnswerData, ProblemData, SolveStep,
} from '@/types';
import { equivalent, evaluate, fmt, pretty } from '@/services/math';
import { supify } from '@/utils/superscript';
import { fuzzyEquals, levenshtein, looseEquals, normalizeText, withUnit } from '@/utils';

export type Response =
  | { kind: 'choice'; index: number }
  | { kind: 'bool'; value: boolean; correction?: string }
  | { kind: 'text'; value: string }
  | { kind: 'list'; values: string[] }
  | { kind: 'pairs'; pairs: (number | null)[] };

/** Parse a number the way students type it: 1.8e-5, 1.8 × 10^-5, 3/4, 25%, 2.4 mL, 8.94 g/cm³, x = 5. */
export function parseNumber(input: string): number | null {
  let s = input.trim().toLowerCase().replace(/(\d),(?=\d{3}(?!\d))/g, '$1').replace(/[−–]/g, '-').replace(/^\s*(?:[≈~=]|[a-z][a-z₀-₉0-9_]{0,3}\s*[=≈])\s*/, '');
  if (!s) return null;
  s = s.replace(/\s*(x|×|\*|·)\s*10\s*\^\s*\(?\s*([-+]?\d+)\s*\)?/, 'e$2');
  s = s.replace(/\s*(x|×|·)\s*10([⁺⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+)/, (_m, _x, sup: string) => 'e' + sup.replace(/⁻/g, '-').replace(/⁺/g, '').replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, (c) => String('⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(c))));
  const m = s.match(/^(?:[₱$€£¥]|php|p(?=\s?\d))?\s*([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)\s*(.*)$/);
  if (m) {
    const rest = m[2].trim();
    // what follows is a unit ("g/cm3", "m s⁻²", "%"), not more mathematics ("/4", "sqrt(2)", "pi")
    const unit = /^(?:[a-zµμħ°ωå%‰₱$][a-zµμħ°ωå%‰\d\s./^()·⋅*⁺⁻⁰¹²³⁴⁵⁶⁷⁸⁹-]*)?$/.test(rest) && !/^(?:pi|sqrt|ln|log|sin|cos|tan|exp|e\s*\^)/.test(rest);
    const v = Number(m[1]);
    if (unit && Number.isFinite(v)) return v;
  }
  try {
    const v = evaluate(s.replace(/π/g, 'pi').replace(/√\s*\(/g, 'sqrt(').replace(/√\s*(\d+(?:\.\d+)?)/g, 'sqrt($1)').replace(/(\d|\))\s+[a-zµ°³²]+$/i, '$1'));
    return typeof v === 'number' && Number.isFinite(v) ? v : null;
  } catch { return null; }
}

/** the first of several right answers ("0.024|24") */
const firstOf = (s: string) => s.split('|')[0];
const numberOf = (s: string) => Number(firstOf(s));

export function numbersMatch(given: number, expected: number, tol = 1e-3): boolean {
  // "about 0" is small, however rough the answer may be
  if (expected === 0) return Math.abs(given) <= Math.max(Math.min(tol, 1e-3), 1e-9);
  // always in proportion: 1 × 10⁻¹² and 3 × 10⁻¹² are different answers
  return Math.abs(given - expected) <= Math.abs(expected) * (tol + 1e-9);
}

const stripLhs = (s: string) => s.replace(/^\s*(y'|y′|dy\/dx|f'\(x\)|f′\(x\)|f''\(x\)|f″\(x\)|y''|y″|d2y\/dx2|y|f\(x\))\s*=\s*/i, '');

function checkValue(kind: string, given: string, expected: string, opts: { tol?: number; variable?: string }): boolean {
  if (!given.trim()) return false;
  if (kind === 'number') {
    const g = parseNumber(given);
    return g !== null && expected.split('|').some((e) => numbersMatch(g, Number(e), opts.tol ?? 1e-3));
  }
  if (kind === 'expression') {
    const vars = (opts.variable ?? 'x').split(',').map((v) => v.trim()).filter(Boolean);
    return equivalent(stripLhs(given), expected, vars);
  }
  if (kind === 'coefficients') {
    const g = given.split(/[\s,]+/).filter(Boolean).map(Number);
    const e = expected.split(/[\s,]+/).filter(Boolean).map(Number);
    return g.length === e.length && g.every((v, i) => v === e[i]);
  }
  // text
  return expected.split('|').some((a) => fuzzyEquals(given, a));
}

export function checkStep(s: SolveStep, given: string): boolean {
  return checkValue(s.answerKind, given, s.answer, { tol: s.tolerance ?? 2e-3, variable: s.variable });
}

export function expectedText(q: Question): string {
  const d: any = q.data;
  switch (q.type) {
    case 'multiple_choice': return (d as MCData).choices[(d as MCData).answer] ?? '';
    case 'true_false': return (d as TFData).answer ? 'True' : 'False';
    case 'modified_true_false': return (d as MTFData).answer ? 'True' : `False — ${(d as MTFData).correction ?? ''}`;
    case 'enumeration': { const e = d as EnumerationData; return e.answers.map((a, i) => (e.ordered ? `${i + 1}. ${a}` : a)).join(e.answers.some((a) => a.includes(',')) ? '; ' : ', '); }
    case 'identification': return (d as IdentificationData).answer;
    case 'matching': return (d as MatchingData).left.map((l, i) => `${l} → ${(d as MatchingData).right[(d as MatchingData).pairs[i]]}`).join('; ');
    case 'fill_blank': return (d as FillBlankData).blanks.map((b) => b[0]).join(', ');
    case 'short_answer': return (d as ShortAnswerData).model;
    case 'problem_solving': {
      const p = d as ProblemData;
      if (p.answerKind === 'number') return withUnit(fmt(numberOf(p.answer), 5), p.unit);
      if (p.answerKind === 'expression') {
        try { return prettyExpr(p.answer); } catch { return p.answer; }
      }
      return supify(p.answer.split('|')[0]);
    }
  }
}

function prettyExpr(e: string) {
  try { return pretty(e); } catch { return supify(e.replace(/\*/g, '·').replace(/\blog\(/g, 'ln(')); }
}

/** Wrong but nearly there: half or more of the parts right, or a near-miss number (rounding, sign, power of ten). */
export function isClose(score: number, feedback: string): boolean {
  return score >= 0.5 || /^(Close|Very close|Check your sign|Off by a power)/.test(feedback);
}

export function evaluateAnswer(q: Question, r: Response): EvalResult {
  const expected = expectedText(q);
  const res = (correct: boolean, score = correct ? 1 : 0, feedback = '', details?: string[], selfGrade?: boolean): EvalResult =>
    ({ correct, score, feedback: feedback || (correct ? 'Correct!' : 'Not quite.'), expected, details, selfGrade, close: !correct && isClose(score, feedback) });
  const d: any = q.data;
  switch (q.type) {
    case 'multiple_choice':
      return res(r.kind === 'choice' && r.index === (d as MCData).answer);
    case 'true_false':
      return res(r.kind === 'bool' && r.value === (d as TFData).answer);
    case 'modified_true_false': {
      const m = d as MTFData;
      if (r.kind !== 'bool') return res(false);
      if (m.answer) return res(r.value === true);
      if (r.value) return res(false, 0, `The statement is false: "${m.underlined}" should be "${m.correction}".`);
      const corr = r.correction?.trim() ?? '';
      if (!m.correction) return res(true);
      // the word that is wrong is never a slip of the right one, however much they look alike
      const names = [m.correction, ...(m.accept ?? [])];
      const far = (a: string) => levenshtein(normalizeText(corr), normalizeText(a));
      const wrong = far(m.underlined) <= Math.min(...names.map(far)) && normalizeText(m.underlined) !== normalizeText(m.correction);
      if (!wrong && names.some((a) => fuzzyEquals(corr, a, m.exact))) return res(true, 1, 'Correct, and your correction is right!');
      return res(false, 0.5, `Right that it is false, but the correct word is "${m.correction}".`);
    }
    case 'enumeration': {
      const e = d as EnumerationData;
      const given = r.kind === 'list' ? r.values.filter((v) => v.trim()) : r.kind === 'text' ? r.value.split(/[,\n;]+/).filter((v) => v.trim()) : [];
      const remaining = [...e.answers];
      const details: string[] = [];
      let hits = 0;
      given.forEach((g, i) => {
        const idx = e.ordered ? (looseEquals(g, e.answers[i] ?? '') ? i : -1) : ((k) => (k >= 0 ? k : remaining.findIndex((a) => a && looseEquals(g, a))))(remaining.findIndex((a) => a && fuzzyEquals(g, a)));
        if (idx >= 0) { hits++; if (!e.ordered) remaining[idx] = ''; details.push(`✓ ${g}`); } else details.push(`✗ ${g}`);
      });
      const need = e.minRequired ?? e.answers.length;
      const score = Math.min(1, hits / need);
      return res(hits >= need, score, hits >= need ? 'All correct!' : `${hits} of ${need} correct.`, details);
    }
    case 'identification': {
      const id = d as IdentificationData;
      const v = r.kind === 'text' ? r.value : '';
      const long = normalizeText(id.answer).split(' ').length >= 4;
      const ok = [id.answer, ...(id.accept ?? [])].some((a) => fuzzyEquals(v, a, id.exact)) || (long && !id.exact && looseEquals(v, id.answer, 0.75));
      const close = !ok && normalizeText(v) && normalizeText(id.answer).includes(normalizeText(v)) && normalizeText(v).length > 3;
      return res(ok, ok ? 1 : 0, ok ? 'Correct!' : close ? 'Close — your answer is only part of the term.' : 'Not quite.');
    }
    case 'matching': {
      const m = d as MatchingData;
      if (r.kind !== 'pairs') return res(false);
      let hits = 0;
      const details = m.left.map((l, i) => {
        const ok = r.pairs[i] === m.pairs[i];
        if (ok) hits++;
        return `${ok ? '✓' : '✗'} ${supify(l)} → ${supify(m.right[m.pairs[i]])}`;
      });
      return res(hits === m.left.length, hits / m.left.length, `${hits} of ${m.left.length} matched.`, details);
    }
    case 'fill_blank': {
      const f = d as FillBlankData;
      const vals = r.kind === 'list' ? r.values : r.kind === 'text' ? [r.value] : [];
      let hits = 0;
      const details = f.blanks.map((accepted, i) => {
        const ok = accepted.some((a) => fuzzyEquals(vals[i] ?? '', a, f.exact) || (parseNumber(a) !== null && parseNumber(vals[i] ?? '') !== null && numbersMatch(parseNumber(vals[i] ?? '')!, parseNumber(a)!)));
        if (ok) hits++;
        return `${ok ? '✓' : '✗'} blank ${i + 1}: ${accepted[0]}`;
      });
      return res(hits === f.blanks.length, hits / f.blanks.length, `${hits} of ${f.blanks.length} blanks correct.`, details);
    }
    case 'short_answer': {
      const s = d as ShortAnswerData;
      const v = normalizeText(r.kind === 'text' ? r.value : '');
      const found = s.keywords.filter((k) => v.includes(normalizeText(k)) || v.split(' ').some((w) => fuzzyEquals(w, k)));
      const need = s.minKeywords ?? Math.max(1, Math.ceil(s.keywords.length / 2));
      const ok = found.length >= need;
      return res(ok, Math.min(1, found.length / need),
        ok ? `Good — you covered: ${found.join(', ')}.` : `Key ideas to include: ${s.keywords.join(', ')}. Compare with the model answer.`,
        undefined, !ok);
    }
    case 'problem_solving': {
      const p = d as ProblemData;
      const v = r.kind === 'text' ? r.value : '';
      const ok = checkValue(p.answerKind, v, p.answer, { tol: p.tolerance, variable: p.variable });
      let feedback = ok ? 'Correct!' : 'Not quite.';
      if (!ok && p.answerKind === 'number') {
        const g = parseNumber(v), e = numberOf(p.answer);
        if (g === null) feedback = 'I could not read that as a number. Try e.g. 2.5, 3/4 or 1.8e-5.';
        else if (numbersMatch(g, -e, p.tolerance ?? 1e-3)) feedback = 'Check your sign.';
        else if ([10, 100, 1000, 0.1, 0.01, 0.001].some((k) => numbersMatch(g, e * k, 2e-3))) feedback = 'Off by a power of ten — check unit conversions (mL ↔ L, pm ↔ cm).';
        else if (numbersMatch(g, e, 0.03)) feedback = 'Very close — check your rounding.';
      }
      return res(ok, ok ? 1 : 0, feedback);
    }
  }
}
