// Solvers: step-by-step calculators for calculus, chemistry, and numbers & statistics, and for the formulas in the student's files.
import { unlockAchievement } from '@/services/rewards';
import { play } from '@/services/sound';
import { useMemo, useState } from 'react';
import type { AppProps } from '@/app/registry';
import type { SolverResult } from '@/types';
import { Field, Tabs } from '@/components/ui';
import { markActivity } from '@/stores/timerStore';
import * as D from './diffcal';
import * as C from './chem';
import * as M from './mmw';
import { OwnFormulas } from './OwnFormulas';
import { SolverOutput } from './SolverOutput';

type FieldDef = { key: string; label: string; kind: 'expr' | 'number' | 'text' | 'select' | 'optnum'; def: string; options?: { v: string; l: string }[]; hint?: string };
interface SolverDef { id: string; kit: 'diffcal' | 'chem' | 'mmw'; name: string; topic: string; fields: FieldDef[]; run: (v: Record<string, string>) => SolverResult; extra?: (v: Record<string, string>) => React.ReactNode }

const n = (s: string) => Number(s);
const opt = (s: string) => (s.trim() === '' ? undefined : Number(s));

export const SOLVERS: SolverDef[] = [
  // ---- Diffcal ----
  { id: 'deriv', kit: 'diffcal', name: 'Derivative (rules, with steps)', topic: 'Differentiation rules / chain rule / transcendental', fields: [
    { key: 'f', label: 'y =', kind: 'expr', def: '(3x + 4)(4x^2 - 3)' }, { key: 'v', label: 'Variable', kind: 'text', def: 'x' },
    { key: 'order', label: 'Order', kind: 'select', def: '1', options: [{ v: '1', l: "y′" }, { v: '2', l: "y″" }, { v: '3', l: "y‴" }] }],
    run: (v) => D.derivative(v.f, v.v || 'x', n(v.order)) },
  { id: 'increment', kit: 'diffcal', name: 'Increment (three-step) method', topic: 'Derivatives of algebraic functions', fields: [{ key: 'f', label: 'y = f(x) =', kind: 'expr', def: 'x^2 - 5x' }], run: (v) => D.incrementMethod(v.f) },
  { id: 'tangent', kit: 'diffcal', name: 'Slope, tangent & normal lines', topic: 'Slope / tangent / normal', fields: [{ key: 'f', label: 'f(x) =', kind: 'expr', def: '8x - 3x^2' }, { key: 'x0', label: 'at x =', kind: 'number', def: '2' }], run: (v) => D.tangentNormal(v.f, n(v.x0)) },
  { id: 'implicit', kit: 'diffcal', name: 'Implicit differentiation', topic: 'Implicit differentiation', fields: [
    { key: 'eq', label: 'Equation', kind: 'expr', def: 'x^3 + y^3 - 5x*y = 0' }, { key: 'px', label: 'Point x (optional)', kind: 'optnum', def: '' }, { key: 'py', label: 'Point y (optional)', kind: 'optnum', def: '' }],
    run: (v) => D.implicit(v.eq, opt(v.px) !== undefined && opt(v.py) !== undefined ? { x: n(v.px), y: n(v.py) } : undefined) },
  { id: 'caseA', kit: 'diffcal', name: 'Chain rule — Case A (parametric)', topic: 'Chain rule', fields: [{ key: 'y', label: 'y in terms of t', kind: 'expr', def: '4t - 2' }, { key: 'x', label: 'x in terms of t', kind: 'expr', def: '2t^2 - 4t' }, { key: 'p', label: 'Parameter', kind: 'text', def: 't' }], run: (v) => D.chainCaseA(v.y, v.x, v.p || 't') },
  { id: 'caseB', kit: 'diffcal', name: 'Chain rule — Case B', topic: 'Chain rule', fields: [{ key: 'y', label: 'y in terms of u', kind: 'expr', def: 'u^10' }, { key: 'u', label: 'u in terms of x', kind: 'expr', def: '2x^3 - 5x^2 + 4' }, { key: 'inner', label: 'Inner variable', kind: 'text', def: 'u' }], run: (v) => D.chainCaseB(v.y, v.u, v.inner || 'u') },
  { id: 'caseC', kit: 'diffcal', name: 'Chain rule — Case C (x = f(y))', topic: 'Chain rule', fields: [{ key: 'x', label: 'x in terms of y', kind: 'expr', def: '3y^3' }, { key: 'px', label: 'Point x (optional)', kind: 'optnum', def: '' }, { key: 'py', label: 'Point y (optional)', kind: 'optnum', def: '' }], run: (v) => D.chainCaseC(v.x, opt(v.px) !== undefined && opt(v.py) !== undefined ? { x: n(v.px), y: n(v.py) } : undefined) },
  { id: 'differential', kit: 'diffcal', name: 'The differential & linear approximation', topic: 'The differential', fields: [{ key: 'f', label: 'y =', kind: 'expr', def: 'cbrt(x)' }, { key: 'x', label: 'x (optional)', kind: 'optnum', def: '27' }, { key: 'dx', label: 'dx (optional)', kind: 'optnum', def: '-0.5' }], run: (v) => D.differential(v.f, opt(v.x), opt(v.dx)) },
  { id: 'rate', kit: 'diffcal', name: 'Instantaneous rate of change', topic: 'Rate of change', fields: [{ key: 'f', label: 'Function', kind: 'expr', def: 's^3', hint: 'e.g. volume of a cube with edge s' }, { key: 'v', label: 'With respect to', kind: 'text', def: 's' }, { key: 'at', label: 'When it equals', kind: 'number', def: '2' }], run: (v) => D.rateOfChange(v.f, v.v || 'x', n(v.at)) },
  { id: 'limit', kit: 'diffcal', name: 'Limits (theorems, one-sided, ∞, L’Hôpital)', topic: 'Limits and continuity', fields: [
    { key: 'f', label: 'f(x) =', kind: 'expr', def: '(x^2 - 4)/(x - 2)' }, { key: 'a', label: 'x →', kind: 'text', def: '2', hint: 'a number, inf or -inf' },
    { key: 'side', label: 'Side', kind: 'select', def: 'both', options: [{ v: 'both', l: 'both' }, { v: 'left', l: 'left (⁻)' }, { v: 'right', l: 'right (⁺)' }] }],
    run: (v) => { const a = v.a.trim().toLowerCase(); const ap = a === 'inf' || a === '∞' ? 'inf' : a === '-inf' || a === '-∞' ? '-inf' : Number(a); return D.limit(v.f, 'x', ap as any, v.side as any); } },
  { id: 'evalf', kit: 'diffcal', name: 'Evaluate a function', topic: 'Review on functions', fields: [{ key: 'f', label: 'f(x) =', kind: 'expr', def: 'x^2 - 3x + 1' }, { key: 'at', label: 'x =', kind: 'text', def: 'a + h' }], run: (v) => D.evaluateFunction(v.f, v.at) },
  { id: 'composite', kit: 'diffcal', name: 'Composite functions', topic: 'Composite functions', fields: [{ key: 'f', label: 'f(x) =', kind: 'expr', def: 'x^5' }, { key: 'g', label: 'g(x) =', kind: 'expr', def: 'x^2 + 3x - 1' }], run: (v) => D.composite(v.f, v.g) },

  // ---- Chem ----
  { id: 'ph', kit: 'chem', name: 'pH / pOH / [H₃O⁺] / [OH⁻]', topic: 'pH and pOH', fields: [
    { key: 'kind', label: 'Given', kind: 'select', def: 'H', options: [{ v: 'H', l: '[H₃O⁺] (M)' }, { v: 'OH', l: '[OH⁻] (M)' }, { v: 'pH', l: 'pH' }, { v: 'pOH', l: 'pOH' }] },
    { key: 'val', label: 'Value', kind: 'number', def: '0.004' }], run: (v) => C.phAll(v.kind as C.PhGiven, n(v.val)) },
  { id: 'strong', kit: 'chem', name: 'Strong acid / base solution', topic: 'Strength of acids and bases', fields: [
    { key: 'kind', label: 'Type', kind: 'select', def: 'base', options: [{ v: 'acid', l: 'Strong acid' }, { v: 'base', l: 'Strong base' }] },
    { key: 'c', label: 'Concentration (M)', kind: 'number', def: '0.001' }, { key: 'ions', label: 'H⁺ or OH⁻ per formula unit', kind: 'number', def: '2', hint: 'e.g. Ca(OH)₂ = 2' }],
    run: (v) => C.strongSolution(v.kind as any, n(v.c), n(v.ions)) },
  { id: 'dilution', kit: 'chem', name: 'Dilution C₁V₁ = C₂V₂ (+ pH)', topic: 'Dilution and pH', fields: [
    { key: 'C1', label: 'C₁ (M)', kind: 'optnum', def: '0.100' }, { key: 'V1', label: 'V₁', kind: 'optnum', def: '10' }, { key: 'C2', label: 'C₂ (M)', kind: 'optnum', def: '' }, { key: 'V2', label: 'V₂', kind: 'optnum', def: '250' },
    { key: 'ph', label: 'Then find pH for', kind: 'select', def: 'acid1', options: [{ v: 'none', l: '— no pH —' }, { v: 'acid1', l: 'strong acid (1 H⁺)' }, { v: 'base1', l: 'strong base (1 OH⁻)' }, { v: 'base2', l: 'strong base (2 OH⁻)' }] }],
    run: (v) => C.dilution({ C1: opt(v.C1), V1: opt(v.V1), C2: opt(v.C2), V2: opt(v.V2) }, v.ph === 'none' ? undefined : { kind: v.ph.startsWith('acid') ? 'acid' : 'base', ions: Number(v.ph.slice(-1)) }) },
  { id: 'weak', kit: 'chem', name: 'Weak acid / base equilibrium', topic: 'Weak acid and base equilibria', fields: [
    { key: 'kind', label: 'Type', kind: 'select', def: 'acid', options: [{ v: 'acid', l: 'Weak acid (Ka)' }, { v: 'base', l: 'Weak base (Kb)' }] },
    { key: 'C', label: 'Initial concentration C (M)', kind: 'number', def: '0.100' }, { key: 'K', label: 'Ka or Kb', kind: 'number', def: '1.8e-5' }], run: (v) => C.weakEquilibrium(v.kind as any, n(v.C), n(v.K)) },
  { id: 'neutvol', kit: 'chem', name: 'Volume needed for neutralization', topic: 'Neutralization and titration', fields: [
    { key: 'Ma', label: 'Acid M', kind: 'number', def: '0.150' }, { key: 'Va', label: 'Acid volume (mL)', kind: 'number', def: '20.0' }, { key: 'h', label: 'H⁺ per acid', kind: 'number', def: '2' },
    { key: 'Mb', label: 'Base M', kind: 'number', def: '0.250' }, { key: 'oh', label: 'OH⁻ per base', kind: 'number', def: '1' }],
    run: (v) => C.neutralizationVolume({ Ma: n(v.Ma), Va_mL: n(v.Va), acidH: n(v.h), Mb: n(v.Mb), baseOH: n(v.oh) }) },
  { id: 'titr', kit: 'chem', name: 'Unknown concentration by titration', topic: 'Neutralization and titration', fields: [
    { key: 'Vu', label: 'Unknown volume (mL)', kind: 'number', def: '25.00' }, { key: 'Vt', label: 'Titrant volume (mL)', kind: 'number', def: '18.60' }, { key: 'Mt', label: 'Titrant M', kind: 'number', def: '0.1250' }, { key: 'r', label: 'Mole ratio unknown : titrant', kind: 'number', def: '1' }],
    run: (v) => C.titrationConcentration({ Vunknown_mL: n(v.Vu), Vtitrant_mL: n(v.Vt), Mtitrant: n(v.Mt), ratio: n(v.r) }) },
  { id: 'mix', kit: 'chem', name: 'pH after mixing strong acid + base', topic: 'Neutralization and titration', fields: [
    { key: 'Ma', label: 'Acid M', kind: 'number', def: '0.100' }, { key: 'Va', label: 'Acid mL', kind: 'number', def: '25.0' }, { key: 'h', label: 'H⁺ per acid', kind: 'number', def: '1' },
    { key: 'Mb', label: 'Base M', kind: 'number', def: '0.100' }, { key: 'Vb', label: 'Base mL', kind: 'number', def: '40.0' }, { key: 'oh', label: 'OH⁻ per base', kind: 'number', def: '1' }],
    run: (v) => C.mixStrong({ Ma: n(v.Ma), Va_mL: n(v.Va), acidH: n(v.h), Mb: n(v.Mb), Vb_mL: n(v.Vb), baseOH: n(v.oh) }) },
  { id: 'density', kit: 'chem', name: 'Unit cell → density', topic: 'Cubic unit cells / density', fields: [
    { key: 'cell', label: 'Cell', kind: 'select', def: 'FCC', options: [{ v: 'SC', l: 'Simple cubic' }, { v: 'BCC', l: 'Body-centered' }, { v: 'FCC', l: 'Face-centered' }] },
    { key: 'M', label: 'Molar mass (g/mol)', kind: 'number', def: '58.69' }, { key: 'a', label: 'Edge a (pm)', kind: 'optnum', def: '352.4' }, { key: 'r', label: 'or radius r (pm)', kind: 'optnum', def: '' }],
    run: (v) => C.cellDensity({ cell: v.cell as C.Cell, M: n(v.M), a_pm: opt(v.a), r_pm: opt(v.r) }) },
  { id: 'edge', kit: 'chem', name: 'Density → edge length & radius', topic: 'Cubic unit cells / density', fields: [
    { key: 'cell', label: 'Cell', kind: 'select', def: 'FCC', options: [{ v: 'SC', l: 'Simple cubic' }, { v: 'BCC', l: 'Body-centered' }, { v: 'FCC', l: 'Face-centered' }] },
    { key: 'M', label: 'Molar mass (g/mol)', kind: 'number', def: '107.87' }, { key: 'rho', label: 'Density (g/cm³)', kind: 'number', def: '10.49' }],
    run: (v) => C.cellEdge({ cell: v.cell as C.Cell, M: n(v.M), rho: n(v.rho) }) },
  { id: 'z', kit: 'chem', name: 'Identify the lattice (find z)', topic: 'Cubic unit cells', fields: [{ key: 'M', label: 'Molar mass', kind: 'number', def: '58.69' }, { key: 'rho', label: 'Density (g/cm³)', kind: 'number', def: '8.90' }, { key: 'a', label: 'Edge a (pm)', kind: 'number', def: '352.4' }], run: (v) => C.cellZ({ M: n(v.M), rho: n(v.rho), a_pm: n(v.a) }) },
  { id: 'binding', kit: 'chem', name: 'Binding energy', topic: 'Nuclear stability', fields: [
    { key: 'dm', label: 'Mass defect Δm (u) — or leave blank', kind: 'optnum', def: '0.03038' }, { key: 'Z', label: 'Z (if no Δm)', kind: 'optnum', def: '' }, { key: 'A', label: 'A (mass number)', kind: 'optnum', def: '4' }, { key: 'm', label: 'Atomic mass (u) (if no Δm)', kind: 'optnum', def: '' }],
    run: (v) => C.bindingEnergy({ massDefect: opt(v.dm), Z: opt(v.Z), A: opt(v.A), atomicMass: opt(v.m) }) },
  { id: 'half', kit: 'chem', name: 'Half-life (solve for any one)', topic: 'Decay and half-life', fields: [
    { key: 'm0', label: 'm₀', kind: 'optnum', def: '80' }, { key: 'm', label: 'm', kind: 'optnum', def: '' }, { key: 't', label: 't', kind: 'optnum', def: '24' }, { key: 'th', label: 't½', kind: 'optnum', def: '8' }],
    run: (v) => C.halfLife({ m0: opt(v.m0), m: opt(v.m), t: opt(v.t), th: opt(v.th) }) },
  { id: 'activity', kit: 'chem', name: 'Activity A = λN', topic: 'Decay and half-life', fields: [
    { key: 'N', label: 'Number of nuclei N', kind: 'number', def: '2.00e6' }, { key: 'th', label: 't½', kind: 'number', def: '2.00' },
    { key: 'unit', label: 'Unit', kind: 'select', def: 'h', options: ['s', 'min', 'h', 'd', 'y'].map((u) => ({ v: u, l: u })) }],
    run: (v) => C.activity({ N: n(v.N), th: n(v.th), unit: v.unit as any }) },
  { id: 'c14', kit: 'chem', name: 'Radiocarbon dating', topic: 'Applications', fields: [{ key: 'f', label: 'Fraction remaining N/N₀', kind: 'number', def: '0.25' }, { key: 'th', label: 't½ (years)', kind: 'number', def: '5730' }], run: (v) => C.radiocarbon(n(v.f), n(v.th)) },
  { id: 'dose', kit: 'chem', name: 'Absorbed dose', topic: 'Biological effects', fields: [{ key: 'E', label: 'Energy absorbed (J)', kind: 'number', def: '1.4' }, { key: 'm', label: 'Mass (kg)', kind: 'number', def: '70' }, { key: 'w', label: 'Weighting factor (optional)', kind: 'optnum', def: '' }], run: (v) => C.absorbedDose({ E_J: n(v.E), m_kg: n(v.m), wR: opt(v.w) }) },
  { id: 'decay', kit: 'chem', name: 'Nuclear decay → daughter', topic: 'Nuclear reactions', fields: [
    { key: 'A', label: 'Parent A', kind: 'number', def: '238' }, { key: 'Z', label: 'Parent Z', kind: 'number', def: '92' },
    { key: 'mode', label: 'Emits', kind: 'select', def: 'alpha', options: Object.entries(C.PARTICLES).map(([k, p]) => ({ v: k, l: p.name })) }],
    run: (v) => C.decay({ A: n(v.A), Z: n(v.Z) }, v.mode as any) },
  { id: 'hydro', kit: 'chem', name: 'Name a straight-chain hydrocarbon', topic: 'Organic nomenclature', fields: [
    { key: 'n', label: 'Number of carbons', kind: 'number', def: '5' }, { key: 'k', label: 'Family', kind: 'select', def: 'alkane', options: [{ v: 'alkane', l: 'alkane' }, { v: 'alkene', l: 'alkene' }, { v: 'alkyne', l: 'alkyne' }] }],
    run: (v) => C.hydrocarbon(n(v.n), v.k as any) },

  // ---- MMW ----
  { id: 'modv', kit: 'mmw', name: 'a mod n', topic: 'Modular arithmetic', fields: [{ key: 'a', label: 'a', kind: 'number', def: '61' }, { key: 'n', label: 'n', kind: 'number', def: '12' }], run: (v) => M.modValue(n(v.a), n(v.n)) },
  { id: 'congr', kit: 'mmw', name: 'Is a ≡ b (mod n)?', topic: 'Modular arithmetic', fields: [{ key: 'a', label: 'a', kind: 'number', def: '53' }, { key: 'b', label: 'b', kind: 'number', def: '17' }, { key: 'n', label: 'n', kind: 'number', def: '3' }], run: (v) => M.congruenceCheck(n(v.a), n(v.b), n(v.n)) },
  { id: 'clock', kit: 'mmw', name: 'Clock / day-of-week arithmetic', topic: 'Modular arithmetic', fields: [
    { key: 'kind', label: 'Clock', kind: 'select', def: '12h', options: [{ v: '12h', l: '12-hour clock' }, { v: 'week', l: 'Days of the week (Mon = 0)' }] },
    { key: 's', label: 'Start (hour, or day number)', kind: 'number', def: '11' }, { key: 'd', label: 'Add (negative to subtract)', kind: 'number', def: '18' }],
    run: (v) => M.clockArithmetic(v.kind as any, n(v.s), n(v.d)) },
  { id: 'modop', kit: 'mmw', name: 'Operations mod n', topic: 'Operations', fields: [
    { key: 'a', label: 'a', kind: 'number', def: '15' }, { key: 'op', label: 'Operation', kind: 'select', def: '×', options: [{ v: '+', l: '+' }, { v: '-', l: '−' }, { v: '×', l: '×' }] }, { key: 'b', label: 'b', kind: 'number', def: '23' }, { key: 'n', label: 'mod', kind: 'number', def: '11' }],
    run: (v) => M.modOperation(v.op as any, n(v.a), n(v.b), n(v.n)) },
  { id: 'addinv', kit: 'mmw', name: 'Additive inverse mod n', topic: 'Operations', fields: [{ key: 'a', label: 'a', kind: 'number', def: '7' }, { key: 'n', label: 'n', kind: 'number', def: '16' }], run: (v) => M.additiveInverse(n(v.a), n(v.n)) },
  { id: 'mulinv', kit: 'mmw', name: 'Multiplicative inverse mod n', topic: 'Operations', fields: [{ key: 'a', label: 'a', kind: 'number', def: '2' }, { key: 'n', label: 'n', kind: 'number', def: '7' }], run: (v) => M.multiplicativeInverse(n(v.a), n(v.n)) },
  { id: 'solvec', kit: 'mmw', name: 'Solve a congruence equation', topic: 'Operations', fields: [
    { key: 'a', label: 'a (in ax + b)', kind: 'number', def: '3' }, { key: 'b', label: 'b', kind: 'number', def: '5' }, { key: 'c', label: 'c (in cx + d)', kind: 'number', def: '0' }, { key: 'd', label: 'd', kind: 'number', def: '3' }, { key: 'n', label: 'mod', kind: 'number', def: '4' }],
    run: (v) => M.solveCongruence(n(v.a), n(v.b), n(v.c), n(v.d), n(v.n)) },
  { id: 'isbn', kit: 'mmw', name: 'ISBN-13 check digit', topic: 'Applications of modular arithmetic', fields: [{ key: 'd', label: 'First 12 digits', kind: 'text', def: '978-971-23-9357' }], run: (v) => M.isbn13(v.d) },
  { id: 'central', kit: 'mmw', name: 'Mean, median, mode', topic: 'Central tendency', fields: [{ key: 'data', label: 'Data (comma or space separated)', kind: 'text', def: '12, 15, 15, 18, 20, 22, 25' }], run: (v) => M.centralTendency(M.parseData(v.data)) },
  { id: 'disp', kit: 'mmw', name: 'Range, SD (computational), variance', topic: 'Dispersion', fields: [{ key: 'data', label: 'Data', kind: 'text', def: '2, 4, 4, 4, 5, 5, 7, 9' }], run: (v) => M.dispersion(M.parseData(v.data)) },
  { id: 'freq', kit: 'mmw', name: 'Frequency distribution table', topic: 'The data', fields: [{ key: 'data', label: 'Data', kind: 'text', def: '5 7 7 8 8 8 9 10 10' }], run: (v) => M.frequencyTable(M.parseData(v.data)),
    extra: (v) => { const t = M.frequencyTable(M.parseData(v.data)); return t.ok ? <table className="table mt"><thead><tr><th>X</th><th>f</th><th>cf</th><th>rf</th></tr></thead><tbody>{t.table.map((r) => <tr key={r.x}><td>{r.x}</td><td>{r.f}</td><td>{r.cf}</td><td>{(r.rf * 100).toFixed(1)}%</td></tr>)}</tbody></table> : null; } },
  { id: 'zscore', kit: 'mmw', name: 'z-score', topic: 'Relative position', fields: [{ key: 'x', label: 'X', kind: 'number', def: '85' }, { key: 'm', label: 'Mean', kind: 'number', def: '75' }, { key: 's', label: 'SD', kind: 'number', def: '5' }], run: (v) => M.zScore(n(v.x), n(v.m), n(v.s)) },
];

type Kit = SolverDef['kit'] | 'own';
const KITS: { id: Kit; label: string }[] = [{ id: 'diffcal', label: 'Calculus' }, { id: 'chem', label: 'Chemistry' }, { id: 'mmw', label: 'Numbers & statistics' }, { id: 'own', label: 'Your formulas' }];

/** `props`: kit, solver (one of SOLVERS), formula (the text of one of the student's own) */
export default function SolversApp({ win }: AppProps) {
  const asked = SOLVERS.find((x) => x.id === win.props?.solver);
  const [kit, setKit] = useState<Kit>(asked?.kit ?? (KITS.some((k) => k.id === win.props?.kit) ? (win.props!.kit as Kit) : 'diffcal'));
  const [selId, setSelId] = useState<string | undefined>(asked?.id);
  const list = SOLVERS.filter((s) => s.kit === kit);
  const sel = list.find((s) => s.id === selId) ?? list[0];
  return (
    <div className="col" style={{ height: '100%', gap: 0 }}>
      <Tabs tabs={KITS} value={kit} onChange={setKit} />
      {kit === 'own' ? <OwnFormulas first={win.props?.formula as string | undefined} /> : (
        <div className="split" style={{ flex: 1, minHeight: 0 }}>
          <div className="phone-pick"><select className="input" aria-label="Solver" value={sel.id} onChange={(e) => setSelId(e.target.value)}>{list.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
          <aside className="side">
            <ul className="list">
              {list.map((s) => (
                <li key={s.id}><button className="list-item solver-pick" aria-current={s.id === sel.id || undefined} onClick={() => setSelId(s.id)}><span>{s.name}</span><span className="tiny muted">{s.topic}</span></button></li>
              ))}
            </ul>
          </aside>
          <section className="main"><SolverForm key={sel.id} def={sel} /></section>
        </div>
      )}
    </div>
  );
}

function SolverForm({ def }: { def: SolverDef }) {
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(def.fields.map((f) => [f.key, f.def])));
  const [res, setRes] = useState<SolverResult | null>(null);
  const run = () => {
    markActivity();
    for (const f of def.fields) {
      if (f.kind === 'number' && !Number.isFinite(Number(vals[f.key]))) { setRes({ ok: false, error: `"${f.label}" must be a number.`, given: [], unknown: '', formula: '', steps: [], answer: '' }); return; }
      if (f.kind === 'optnum' && vals[f.key].trim() && !Number.isFinite(Number(vals[f.key]))) { setRes({ ok: false, error: `"${f.label}" must be a number or blank.`, given: [], unknown: '', formula: '', steps: [], answer: '' }); return; }
    }
    try { const out = def.run(vals); setRes(out); if (out.ok) { play('hint'); unlockAchievement('solver_used'); } else play('error'); } catch (e) { setRes({ ok: false, error: (e as Error).message, given: [], unknown: '', formula: '', steps: [], answer: '' }); }
  };
  const extra = useMemo(() => (res?.ok && def.extra ? def.extra(vals) : null), [res]); // eslint-disable-line
  return (
    <div className="col" style={{ maxWidth: 760 }}>
      <h2 className="pixel" style={{ margin: 0 }}>{def.name}</h2>
      <div className="small muted">For: {def.topic}</div>
      <div className="grid two" onKeyDown={(e) => { if (e.key === 'Enter') run(); }}>
        {def.fields.map((f) => (
          <Field key={f.key} label={f.label} hint={f.hint}>
            {f.kind === 'select'
              ? <select className="input" value={vals[f.key]} onChange={(e) => setVals({ ...vals, [f.key]: e.target.value })}>{f.options!.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}</select>
              : <input className={`input ${f.kind === 'expr' || f.kind === 'number' || f.kind === 'optnum' ? 'mono' : ''}`} value={vals[f.key]} onChange={(e) => setVals({ ...vals, [f.key]: e.target.value })} inputMode={f.kind === 'number' || f.kind === 'optnum' ? 'decimal' : undefined} />}
          </Field>
        ))}
      </div>
      {def.kit === 'diffcal' && <small className="muted">Type math like 3x^2 + 2x, sqrt(x), ln(x), e^(2x), sin(x)^2, asin(x). It is read as math only and never run as code.</small>}
      <div className="row"><button className="btn primary" onClick={run}>Solve step by step</button><button className="btn ghost" onClick={() => { setVals(Object.fromEntries(def.fields.map((f) => [f.key, '']))); setRes(null); }}>Clear</button></div>
      {res && <SolverOutput r={res} />}
      {extra}
    </div>
  );
}
