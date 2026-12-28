// Chemistry solvers: acids and bases, solutions, solids, nuclear chemistry and hydrocarbons.
// Constants: Kw = 1.0 × 10⁻¹⁴ at 25 °C, Nₐ = 6.022 × 10²³ mol⁻¹, 1 u·c² ≈ 931.5 MeV.
import type { SolverResult, SolverStep } from '@/types';
import { fmt, fixed, sci } from '@/services/math';

export const KW = 1.0e-14;
export const NA = 6.022e23;
export const U_TO_MEV = 931.5;
export const M_H_ATOM = 1.007825;  // u (hydrogen-1 atom, used with atomic masses)
export const M_NEUTRON = 1.008665; // u

const fail = (error: string): SolverResult => ({ ok: false, error, given: [], unknown: '', formula: '', steps: [], answer: '' });
const s3 = (n: number) => sci(n, 3);

// ---------------- pH / pOH ----------------
export type PhGiven = 'H' | 'OH' | 'pH' | 'pOH';

export function phAll(kind: PhGiven, value: number): SolverResult {
  if (!(value > 0) && (kind === 'H' || kind === 'OH')) return fail('Concentration must be greater than zero');
  let H: number, OH: number, pH: number, pOH: number;
  const steps: SolverStep[] = [];
  switch (kind) {
    case 'H':
      H = value; pH = -Math.log10(H); pOH = 14 - pH; OH = KW / H;
      steps.push({ title: 'pH from [H₃O⁺]', detail: 'pH = −log[H₃O⁺]', math: `pH = −log(${s3(H)}) = ${fixed(pH)}` });
      steps.push({ title: 'pOH', detail: 'pH + pOH = 14.00', math: `pOH = 14.00 − ${fixed(pH)} = ${fixed(pOH)}` });
      steps.push({ title: '[OH⁻]', detail: 'Kw = [H₃O⁺][OH⁻] = 1.0 × 10⁻¹⁴', math: `[OH⁻] = (1.0 × 10⁻¹⁴) / (${s3(H)}) = ${s3(OH)} M` });
      break;
    case 'OH':
      OH = value; pOH = -Math.log10(OH); pH = 14 - pOH; H = KW / OH;
      steps.push({ title: 'pOH from [OH⁻]', detail: 'pOH = −log[OH⁻]', math: `pOH = −log(${s3(OH)}) = ${fixed(pOH)}` });
      steps.push({ title: 'pH', detail: 'pH = 14.00 − pOH', math: `pH = 14.00 − ${fixed(pOH)} = ${fixed(pH)}` });
      steps.push({ title: '[H₃O⁺]', detail: '[H₃O⁺] = Kw / [OH⁻]', math: `[H₃O⁺] = ${s3(H)} M` });
      break;
    case 'pH':
      pH = value; H = Math.pow(10, -pH); pOH = 14 - pH; OH = Math.pow(10, -pOH);
      steps.push({ title: '[H₃O⁺] from pH', detail: '[H₃O⁺] = 10^(−pH)', math: `[H₃O⁺] = 10^(−${fixed(pH)}) = ${s3(H)} M` });
      steps.push({ title: 'pOH and [OH⁻]', detail: 'pOH = 14 − pH; [OH⁻] = 10^(−pOH)', math: `pOH = ${fixed(pOH)}, [OH⁻] = ${s3(OH)} M` });
      break;
    default:
      pOH = value; OH = Math.pow(10, -pOH); pH = 14 - pOH; H = Math.pow(10, -pH);
      steps.push({ title: '[OH⁻] from pOH', detail: '[OH⁻] = 10^(−pOH)', math: `[OH⁻] = ${s3(OH)} M` });
      steps.push({ title: 'pH and [H₃O⁺]', detail: 'pH = 14 − pOH', math: `pH = ${fixed(pH)}, [H₃O⁺] = ${s3(H)} M` });
  }
  const nature = pH < 7 - 1e-9 ? 'acidic' : pH > 7 + 1e-9 ? 'basic' : 'neutral';
  steps.push({ title: 'Classify', detail: 'pH < 7 acidic, = 7 neutral, > 7 basic (25 °C)', math: nature });
  const label = { H: '[H₃O⁺]', OH: '[OH⁻]', pH: 'pH', pOH: 'pOH' }[kind];
  return {
    ok: true, given: [{ label, value: kind === 'H' || kind === 'OH' ? `${s3(value)} M` : fixed(value) }],
    unknown: 'pH, pOH, [H₃O⁺], [OH⁻]', formula: 'pH = −log[H₃O⁺];  pOH = −log[OH⁻];  pH + pOH = 14;  Kw = [H₃O⁺][OH⁻]',
    steps, answer: `pH = ${fixed(pH)}, pOH = ${fixed(pOH)}\n[H₃O⁺] = ${s3(H)} M, [OH⁻] = ${s3(OH)} M (${nature})`,
  };
}

/** Strong acid / base: concentration × number of H⁺ or OH⁻ released per formula unit. */
export function strongSolution(kind: 'acid' | 'base', conc: number, ions = 1): SolverResult {
  const c = conc * ions;
  const r = phAll(kind === 'acid' ? 'H' : 'OH', c);
  r.steps.unshift({ title: `Strong ${kind} ionizes completely`, detail: `Each formula unit releases ${ions} ${kind === 'acid' ? 'H⁺' : 'OH⁻'}.`, math: `[${kind === 'acid' ? 'H₃O⁺' : 'OH⁻'}] = ${ions} × ${s3(conc)} = ${s3(c)} M` });
  r.given = [{ label: `Strong ${kind}`, value: `${s3(conc)} M` }, { label: kind === 'acid' ? 'H⁺ per unit' : 'OH⁻ per unit', value: String(ions) }];
  return r;
}

// ---------------- dilution ----------------
export function dilution(p: { C1?: number; V1?: number; C2?: number; V2?: number }, then?: { kind: 'acid' | 'base'; ions: number }): SolverResult {
  const known = (['C1', 'V1', 'C2', 'V2'] as const).filter((k) => p[k] !== undefined && Number.isFinite(p[k]!));
  if (known.length !== 3) return fail('Enter exactly three of C₁, V₁, C₂, V₂');
  const unknown = (['C1', 'V1', 'C2', 'V2'] as const).find((k) => !known.includes(k))!;
  const { C1 = 0, V1 = 0, C2 = 0, V2 = 0 } = p;
  let val: number, sub: string;
  switch (unknown) {
    case 'C1': val = (C2 * V2) / V1; sub = `C₁ = (${fmt(C2)})(${fmt(V2)}) / ${fmt(V1)}`; break;
    case 'V1': val = (C2 * V2) / C1; sub = `V₁ = (${fmt(C2)})(${fmt(V2)}) / ${fmt(C1)}`; break;
    case 'C2': val = (C1 * V1) / V2; sub = `C₂ = (${fmt(C1)})(${fmt(V1)}) / ${fmt(V2)}`; break;
    default: val = (C1 * V1) / C2; sub = `V₂ = (${fmt(C1)})(${fmt(V1)}) / ${fmt(C2)}`;
  }
  const names = { C1: 'C₁', V1: 'V₁', C2: 'C₂', V2: 'V₂' };
  const isC = unknown.startsWith('C');
  const steps: SolverStep[] = [
    { title: 'Moles of solute stay the same', detail: 'Adding water changes volume, not moles: C₁V₁ = C₂V₂ (use the same volume unit on both sides).', math: sub },
    { title: 'Compute', detail: '', math: `${names[unknown]} = ${isC ? s3(val) + ' M' : fmt(val, 4)}` },
  ];
  let answer = `${names[unknown]} = ${isC ? s3(val) + ' M' : fmt(val, 4)}`;
  if (then) {
    const finalC = unknown === 'C2' ? val : C2;
    const ph = strongSolution(then.kind, finalC, then.ions);
    steps.push(...ph.steps);
    answer += '\n' + ph.answer;
  }
  return {
    ok: true,
    given: known.map((k) => ({ label: names[k], value: k.startsWith('C') ? `${fmt(p[k]!)} M` : fmt(p[k]!) })),
    unknown: names[unknown], formula: 'C₁V₁ = C₂V₂', steps, answer,
  };
}

// ---------------- weak acid / base ----------------
export function weakEquilibrium(kind: 'acid' | 'base', C: number, K: number): SolverResult {
  if (!(C > 0 && K > 0)) return fail('C and K must be positive');
  const xApprox = Math.sqrt(K * C);
  const pctIon = (xApprox / C) * 100;
  const xExact = (-K + Math.sqrt(K * K + 4 * K * C)) / 2;
  const useApprox = pctIon <= 5;
  const x = useApprox ? xApprox : xExact;
  const Ksym = kind === 'acid' ? 'Ka' : 'Kb';
  const ion = kind === 'acid' ? 'H₃O⁺' : 'OH⁻';
  const steps: SolverStep[] = [
    { title: 'Set up the equilibrium', detail: kind === 'acid' ? 'HA + H₂O ⇌ H₃O⁺ + A⁻' : 'B + H₂O ⇌ BH⁺ + OH⁻', math: `${Ksym} = x² / (C − x)` },
    { title: 'Approximate', detail: `If x/C ≤ 5%, x ≈ √(${Ksym}·C)`, math: `x ≈ √[(${s3(K)})(${fmt(C)})] = ${s3(xApprox)} M` },
    { title: '5% check', detail: 'Percent ionization = (x / C) × 100', math: `${fixed(pctIon)}% ${useApprox ? '≤ 5% → approximation is acceptable' : '> 5% → solve the quadratic instead'}` },
  ];
  if (!useApprox) steps.push({ title: 'Quadratic', detail: `x² + ${Ksym}·x − ${Ksym}·C = 0`, math: `x = ${s3(xExact)} M` });
  const p = -Math.log10(x);
  const pH = kind === 'acid' ? p : 14 - p;
  steps.push({ title: kind === 'acid' ? 'pH' : 'pOH then pH', detail: `[${ion}] = x`, math: kind === 'acid' ? `pH = −log(${s3(x)}) = ${fixed(pH)}` : `pOH = ${fixed(p)}, pH = 14.00 − ${fixed(p)} = ${fixed(pH)}` });
  return {
    ok: true, given: [{ label: 'C', value: `${fmt(C)} M` }, { label: Ksym, value: s3(K) }],
    unknown: `[${ion}], percent ionization, pH`, formula: `${Ksym} = x²/(C − x);  x ≈ √(${Ksym}·C) when x/C ≤ 5%`,
    steps, answer: `[${ion}] = ${s3(x)} M\nPercent ionization = ${fixed((x / C) * 100)}%\npH = ${fixed(pH)}`,
  };
}

// ---------------- neutralization / titration ----------------
/** Volume of titrant needed: n(acid)·(H⁺ per acid) = n(base)·(OH⁻ per base). */
export function neutralizationVolume(p: { Ma: number; Va_mL: number; acidH: number; Mb: number; baseOH: number }): SolverResult {
  const na = p.Ma * (p.Va_mL / 1000);
  const nb = (na * p.acidH) / p.baseOH;
  const Vb = (nb / p.Mb) * 1000;
  return {
    ok: true,
    given: [{ label: 'Acid', value: `${fmt(p.Va_mL)} mL of ${fmt(p.Ma)} M (${p.acidH} H⁺)` }, { label: 'Base', value: `${fmt(p.Mb)} M (${p.baseOH} OH⁻)` }],
    unknown: 'volume of base needed', formula: 'n = MV;  mole ratio from the balanced equation',
    steps: [
      { title: 'Moles of acid', detail: 'n = M × V (in liters)', math: `n(acid) = (${fmt(p.Ma)})(${fmt(p.Va_mL / 1000)}) = ${fmt(na)} mol` },
      { title: 'Mole ratio', detail: `${p.baseOH === p.acidH ? '1:1' : `${p.baseOH}:${p.acidH} acid:base → base = acid × ${p.acidH}/${p.baseOH}`}`, math: `n(base) = ${fmt(nb)} mol` },
      { title: 'Volume of base', detail: 'V = n / M', math: `V = ${fmt(nb)} / ${fmt(p.Mb)} = ${fmt(nb / p.Mb)} L = ${fmt(Vb, 4)} mL` },
    ],
    answer: `V(base) = ${fmt(Vb, 4)} mL`,
  };
}

/** Unknown concentration from a titration at the equivalence point. */
export function titrationConcentration(p: { Vunknown_mL: number; Vtitrant_mL: number; Mtitrant: number; ratio: number }): SolverResult {
  const nt = p.Mtitrant * (p.Vtitrant_mL / 1000);
  const nu = nt * p.ratio;
  const M = nu / (p.Vunknown_mL / 1000);
  return {
    ok: true,
    given: [{ label: 'Unknown volume', value: `${fmt(p.Vunknown_mL)} mL` }, { label: 'Titrant', value: `${fmt(p.Vtitrant_mL)} mL of ${fmt(p.Mtitrant)} M` }],
    unknown: 'concentration of the unknown', formula: 'At equivalence, moles match by the mole ratio; M = n / V',
    steps: [
      { title: 'Moles of titrant', detail: 'n = M × V', math: `n = (${fmt(p.Mtitrant)})(${fmt(p.Vtitrant_mL / 1000)}) = ${fmt(nt)} mol` },
      { title: 'Moles of unknown at equivalence', detail: `mole ratio unknown : titrant = ${fmt(p.ratio)}`, math: `n = ${fmt(nu)} mol` },
      { title: 'Concentration', detail: 'M = n / V', math: `M = ${fmt(nu)} / ${fmt(p.Vunknown_mL / 1000)} = ${fmt(M, 4)} M` },
    ],
    answer: `M = ${fmt(M, 4)} M`,
  };
}

/** pH after mixing a strong acid with a strong base. */
export function mixStrong(p: { Ma: number; Va_mL: number; acidH: number; Mb: number; Vb_mL: number; baseOH: number }): SolverResult {
  const nH = p.Ma * (p.Va_mL / 1000) * p.acidH;
  const nOH = p.Mb * (p.Vb_mL / 1000) * p.baseOH;
  const Vt = (p.Va_mL + p.Vb_mL) / 1000;
  const steps: SolverStep[] = [
    { title: 'Initial moles', detail: 'n = M × V × (ions per formula unit)', math: `H⁺ = ${fmt(nH)} mol,  OH⁻ = ${fmt(nOH)} mol` },
  ];
  let answer: string;
  if (Math.abs(nH - nOH) < 1e-12) {
    steps.push({ title: 'Equivalence', detail: 'All H⁺ and OH⁻ neutralize each other; a strong acid + strong base gives about pH 7 at 25 °C.', math: 'pH ≈ 7.00' });
    answer = 'pH ≈ 7.00 (equivalence point)';
  } else if (nH > nOH) {
    const c = (nH - nOH) / Vt;
    steps.push({ title: 'Excess acid', detail: 'H⁺ remaining ÷ total volume', math: `[H₃O⁺] = ${fmt(nH - nOH)} / ${fmt(Vt)} = ${s3(c)} M` });
    const pH = -Math.log10(c);
    steps.push({ title: 'pH', detail: '', math: `pH = −log(${s3(c)}) = ${fixed(pH, 3)}` });
    answer = `pH = ${fixed(pH, 3)}`;
  } else {
    const c = (nOH - nH) / Vt;
    const pOH = -Math.log10(c);
    steps.push({ title: 'Excess base', detail: 'OH⁻ remaining ÷ total volume', math: `[OH⁻] = ${fmt(nOH - nH)} / ${fmt(Vt)} = ${s3(c)} M` });
    steps.push({ title: 'pOH and pH', detail: '', math: `pOH = ${fixed(pOH, 3)},  pH = ${fixed(14 - pOH, 3)}` });
    answer = `pOH = ${fixed(pOH, 3)}, pH = ${fixed(14 - pOH, 3)}`;
  }
  return {
    ok: true, given: [{ label: 'Acid', value: `${fmt(p.Va_mL)} mL of ${fmt(p.Ma)} M` }, { label: 'Base', value: `${fmt(p.Vb_mL)} mL of ${fmt(p.Mb)} M` }],
    unknown: 'pH of the mixture', formula: 'Subtract moles; divide the excess by the total volume', steps, answer,
  };
}

// ---------------- solid state: cubic unit cells ----------------
export type Cell = 'SC' | 'BCC' | 'FCC';
export const CELL_Z: Record<Cell, number> = { SC: 1, BCC: 2, FCC: 4 };
export const CELL_NAME: Record<Cell, string> = { SC: 'simple cubic', BCC: 'body-centered cubic', FCC: 'face-centered cubic' };
export const EDGE_FROM_R: Record<Cell, { f: (r: number) => number; text: string }> = {
  SC: { f: (r) => 2 * r, text: 'a = 2r' },
  BCC: { f: (r) => (4 * r) / Math.sqrt(3), text: 'a = 4r/√3' },
  FCC: { f: (r) => 2 * Math.SQRT2 * r, text: 'a = 2√2 r' },
};

/** Density from cell type, molar mass and edge length (or atomic radius), in g/cm³. */
export function cellDensity(p: { cell: Cell; M: number; a_pm?: number; r_pm?: number }): SolverResult {
  const z = CELL_Z[p.cell];
  const steps: SolverStep[] = [{ title: 'Atoms per unit cell', detail: `${CELL_NAME[p.cell]}: corners × 1/8${p.cell === 'BCC' ? ' + 1 body center' : p.cell === 'FCC' ? ' + 6 faces × 1/2' : ''}`, math: `z = ${z}` }];
  let a_pm = p.a_pm;
  if (a_pm === undefined) {
    if (p.r_pm === undefined) return fail('Give the edge length a or the atomic radius r');
    a_pm = EDGE_FROM_R[p.cell].f(p.r_pm);
    steps.push({ title: 'Edge length from radius', detail: EDGE_FROM_R[p.cell].text, math: `a = ${fmt(a_pm, 5)} pm` });
  }
  const a_cm = a_pm * 1e-10;
  const mcell = (z * p.M) / NA;
  const V = a_cm ** 3;
  const rho = mcell / V;
  steps.push({ title: 'Convert the edge to cm', detail: '1 pm = 10⁻¹⁰ cm', math: `a = ${s3(a_cm)} cm` });
  steps.push({ title: 'Mass of one cell', detail: 'm = zM / Nₐ', math: `m = ${z}(${fmt(p.M)}) / (6.022 × 10²³) = ${sci(mcell, 4)} g` });
  steps.push({ title: 'Volume of one cell', detail: 'V = a³', math: `V = (${s3(a_cm)})³ = ${sci(V, 4)} cm³` });
  steps.push({ title: 'Density', detail: 'ρ = m / V = zM / (Nₐ a³)', math: `ρ = ${fmt(rho, 4)} g/cm³` });
  return {
    ok: true,
    given: [{ label: 'Cell', value: CELL_NAME[p.cell] }, { label: 'M', value: `${fmt(p.M)} g/mol` }, p.a_pm !== undefined ? { label: 'a', value: `${fmt(p.a_pm)} pm` } : { label: 'r', value: `${fmt(p.r_pm!)} pm` }],
    unknown: 'density ρ', formula: 'ρ = zM / (Nₐ a³)', steps, answer: `ρ = ${fmt(rho, 4)} g/cm³`,
  };
}

/** Edge length (and radius) from density. */
export function cellEdge(p: { cell: Cell; M: number; rho: number }): SolverResult {
  const z = CELL_Z[p.cell];
  const a3 = (z * p.M) / (p.rho * NA);
  const a_cm = Math.cbrt(a3);
  const a_pm = a_cm * 1e10;
  const r = p.cell === 'SC' ? a_pm / 2 : p.cell === 'BCC' ? (Math.sqrt(3) * a_pm) / 4 : a_pm / (2 * Math.SQRT2);
  return {
    ok: true,
    given: [{ label: 'Cell', value: CELL_NAME[p.cell] }, { label: 'M', value: `${fmt(p.M)} g/mol` }, { label: 'ρ', value: `${fmt(p.rho)} g/cm³` }],
    unknown: 'edge length a (and atomic radius r)', formula: 'a³ = zM / (ρ Nₐ)',
    steps: [
      { title: 'Atoms per cell', detail: CELL_NAME[p.cell], math: `z = ${z}` },
      { title: 'Solve for a³', detail: 'Rearrange ρ = zM/(Nₐa³)', math: `a³ = ${z}(${fmt(p.M)}) / [(${fmt(p.rho)})(6.022 × 10²³)] = ${sci(a3, 4)} cm³` },
      { title: 'Cube root', detail: '', math: `a = ${sci(a_cm, 4)} cm = ${fmt(a_pm, 4)} pm` },
      { title: 'Atomic radius', detail: EDGE_FROM_R[p.cell].text, math: `r = ${fmt(r, 4)} pm` },
    ],
    answer: `a = ${fmt(a_pm, 4)} pm (${sci(a_cm, 4)} cm)\nr = ${fmt(r, 4)} pm`,
  };
}

/** Atoms per cell (identify the lattice) from density, M and a. */
export function cellZ(p: { M: number; rho: number; a_pm: number }): SolverResult {
  const a = p.a_pm * 1e-10;
  const z = (p.rho * NA * a ** 3) / p.M;
  const zr = Math.round(z);
  const cell = zr === 1 ? 'simple cubic' : zr === 2 ? 'body-centered cubic' : zr === 4 ? 'face-centered cubic' : 'not a simple cubic lattice';
  return {
    ok: true, given: [{ label: 'ρ', value: `${fmt(p.rho)} g/cm³` }, { label: 'a', value: `${fmt(p.a_pm)} pm` }, { label: 'M', value: `${fmt(p.M)} g/mol` }],
    unknown: 'z (atoms per cell)', formula: 'z = ρ Nₐ a³ / M',
    steps: [{ title: 'Substitute', detail: 'a in cm', math: `z = (${fmt(p.rho)})(6.022 × 10²³)(${s3(a)})³ / ${fmt(p.M)} = ${fmt(z, 4)}` }, { title: 'Round', detail: '1 → SC, 2 → BCC, 4 → FCC', math: `z ≈ ${zr} → ${cell}` }],
    answer: `z ≈ ${zr} (${cell})`,
  };
}

// ---------------- nuclear ----------------
export function bindingEnergy(p: { massDefect?: number; Z?: number; A?: number; atomicMass?: number }): SolverResult {
  const steps: SolverStep[] = [];
  let dm = p.massDefect;
  const A = p.A;
  if (dm === undefined) {
    if (p.Z === undefined || A === undefined || p.atomicMass === undefined) return fail('Give the mass defect, or Z, A and the atomic mass');
    const N = A - p.Z;
    const parts = p.Z * M_H_ATOM + N * M_NEUTRON;
    dm = parts - p.atomicMass;
    steps.push({ title: 'Mass of separate particles', detail: `Z hydrogen-1 atoms (1.007825 u, includes electrons) + N neutrons (1.008665 u); N = A − Z = ${N}`, math: `${p.Z}(1.007825) + ${N}(1.008665) = ${fmt(parts, 7)} u` });
    steps.push({ title: 'Mass defect', detail: 'Δm = mass of particles − atomic mass', math: `Δm = ${fmt(parts, 7)} − ${fmt(p.atomicMass, 7)} = ${fmt(dm, 5)} u` });
  }
  const E = dm * U_TO_MEV;
  steps.push({ title: 'Binding energy', detail: 'E = Δm c², with 1 u × c² ≈ 931.5 MeV', math: `E = (${fmt(dm, 5)})(931.5) = ${fmt(E, 4)} MeV` });
  let answer = `E(binding) = ${fmt(E, 4)} MeV`;
  if (A) {
    steps.push({ title: 'Per nucleon', detail: 'Divide by A', math: `${fmt(E, 4)} ÷ ${A} = ${fmt(E / A, 4)} MeV/nucleon` });
    answer += `\n${fmt(E / A, 4)} MeV per nucleon`;
  }
  return {
    ok: true, given: [{ label: 'Δm', value: p.massDefect !== undefined ? `${fmt(p.massDefect)} u` : 'computed' }, ...(A ? [{ label: 'A', value: String(A) }] : [])],
    unknown: 'binding energy (and per nucleon)', formula: 'E = Δm × 931.5 MeV/u', steps, answer,
  };
}

/** Half-life: solve m = m₀(½)^(t/t½) for whichever is unknown. */
export function halfLife(p: { m0?: number; m?: number; t?: number; th?: number }): SolverResult {
  const keys = (['m0', 'm', 't', 'th'] as const).filter((k) => p[k] !== undefined && Number.isFinite(p[k]!));
  if (keys.length !== 3) return fail('Enter exactly three of m₀, m, t, t½');
  const unk = (['m0', 'm', 't', 'th'] as const).find((k) => !keys.includes(k))!;
  const steps: SolverStep[] = [];
  let ans: string;
  const { m0 = 0, m = 0, t = 0, th = 0 } = p;
  if (unk === 'm') {
    const n = t / th, v = m0 * Math.pow(0.5, n);
    steps.push({ title: 'Number of half-lives', detail: 'n = t / t½', math: `n = ${fmt(t)} / ${fmt(th)} = ${fmt(n)}` });
    steps.push({ title: 'Amount remaining', detail: 'm = m₀(½)ⁿ', math: `m = ${fmt(m0)}(½)^${fmt(n)} = ${fmt(v, 4)}` });
    ans = `m = ${fmt(v, 4)}`;
  } else if (unk === 'm0') {
    const n = t / th, v = m / Math.pow(0.5, n);
    steps.push({ title: 'Number of half-lives', detail: 'n = t / t½', math: `n = ${fmt(n)}` });
    steps.push({ title: 'Initial amount', detail: 'm₀ = m / (½)ⁿ', math: `m₀ = ${fmt(v, 4)}` });
    ans = `m₀ = ${fmt(v, 4)}`;
  } else if (unk === 't') {
    const n = Math.log(m / m0) / Math.log(0.5), v = n * th;
    steps.push({ title: 'Half-lives elapsed', detail: 'n = log(m/m₀) / log(½)', math: `n = ${fmt(n, 4)}` });
    steps.push({ title: 'Elapsed time', detail: 't = n × t½', math: `t = ${fmt(v, 4)}` });
    ans = `t = ${fmt(v, 4)}`;
  } else {
    const n = Math.log(m / m0) / Math.log(0.5), v = t / n;
    steps.push({ title: 'Half-lives elapsed', detail: 'n = log(m/m₀) / log(½)', math: `n = ${fmt(n, 4)}` });
    steps.push({ title: 'Half-life', detail: 't½ = t / n', math: `t½ = ${fmt(v, 4)}` });
    ans = `t½ = ${fmt(v, 4)}`;
  }
  const lab = { m0: 'm₀', m: 'm', t: 't', th: 't½' };
  return {
    ok: true, given: keys.map((k) => ({ label: lab[k], value: fmt(p[k]!) })), unknown: lab[unk],
    formula: 'm = m₀(½)ⁿ with n = t / t½  (use the same time unit for t and t½)', steps, answer: ans,
  };
}

/** Activity A = λN with λ = ln2 / t½ (t½ converted to seconds → becquerels). */
export function activity(p: { N: number; th: number; unit: 's' | 'min' | 'h' | 'd' | 'y' }): SolverResult {
  const toS = { s: 1, min: 60, h: 3600, d: 86400, y: 3.156e7 }[p.unit];
  const ths = p.th * toS;
  const lam = Math.LN2 / ths;
  const A = lam * p.N;
  return {
    ok: true, given: [{ label: 'N', value: s3(p.N) }, { label: 't½', value: `${fmt(p.th)} ${p.unit}` }],
    unknown: 'activity A', formula: 'λ = ln 2 / t½;  A = λN',
    steps: [
      { title: 'Convert t½ to seconds', detail: '', math: `t½ = ${fmt(p.th)} × ${toS} = ${fmt(ths)} s` },
      { title: 'Decay constant', detail: 'λ = ln 2 / t½', math: `λ = 0.693 / ${fmt(ths)} = ${sci(lam, 4)} s⁻¹` },
      { title: 'Activity', detail: 'A = λN (1 Bq = 1 decay/s)', math: `A = (${sci(lam, 4)})(${s3(p.N)}) = ${sci(A, 4)} Bq` },
    ],
    answer: `A = ${sci(A, 4)} Bq`,
  };
}

/** Radiocarbon age from the remaining fraction (C-14, t½ = 5730 y). */
export function radiocarbon(fraction: number, th = 5730): SolverResult {
  if (!(fraction > 0 && fraction <= 1)) return fail('Fraction remaining must be between 0 and 1');
  const n = Math.log(fraction) / Math.log(0.5);
  const t = n * th;
  return {
    ok: true, given: [{ label: 'N/N₀', value: fmt(fraction) }, { label: 't½', value: `${th} y` }],
    unknown: 'age t', formula: 'N/N₀ = (½)ⁿ with n = t / t½ → t = t½ · log(N/N₀) / log(½)',
    steps: [
      { title: 'Half-lives elapsed', detail: '', math: `n = log(${fmt(fraction)}) / log(0.5) = ${fmt(n, 4)}` },
      { title: 'Age', detail: 't = n × 5730 y', math: `t = ${fmt(t, 4)} y` },
    ],
    answer: `t ≈ ${fmt(t, 4)} years`,
  };
}

/** Absorbed dose D = E / m (Gy = J/kg); optional weighting factor for equivalent dose (Sv). */
export function absorbedDose(p: { E_J: number; m_kg: number; wR?: number }): SolverResult {
  const D = p.E_J / p.m_kg;
  const steps: SolverStep[] = [{ title: 'Absorbed dose', detail: '1 Gy = 1 J/kg', math: `D = ${fmt(p.E_J)} J / ${fmt(p.m_kg)} kg = ${fmt(D, 4)} Gy` }];
  let ans = `D = ${fmt(D, 4)} Gy (${fmt(D * 1000, 4)} mGy)`;
  if (p.wR) {
    steps.push({ title: 'Equivalent dose', detail: 'H = D × radiation weighting factor', math: `H = ${fmt(D, 4)} × ${fmt(p.wR)} = ${fmt(D * p.wR, 4)} Sv` });
    ans += `\nH = ${fmt(D * p.wR, 4)} Sv`;
  }
  return { ok: true, given: [{ label: 'E', value: `${fmt(p.E_J)} J` }, { label: 'm', value: `${fmt(p.m_kg)} kg` }], unknown: 'dose', formula: 'D = E / m', steps, answer: ans };
}

// ---------------- nuclear equations ----------------
export const ELEMENTS = ('n H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr').split(' ');

export const PARTICLES: Record<string, { A: number; Z: number; name: string }> = {
  alpha: { A: 4, Z: 2, name: 'alpha particle ⁴₂He' },
  beta: { A: 0, Z: -1, name: 'beta particle ⁰₋₁e' },
  positron: { A: 0, Z: 1, name: 'positron ⁰₊₁e' },
  neutron: { A: 1, Z: 0, name: 'neutron ¹₀n' },
  proton: { A: 1, Z: 1, name: 'proton ¹₁H' },
  gamma: { A: 0, Z: 0, name: 'gamma ray ⁰₀γ' },
};

export function nuclide(A: number, Z: number): string {
  if (A === 4 && Z === 2) return '⁴₂He';
  if (A === 0 && Z === -1) return '⁰₋₁e';
  if (A === 0 && Z === 1) return '⁰₊₁e';
  if (A === 1 && Z === 0) return '¹₀n';
  if (A === 0 && Z === 0) return 'γ';
  const sym = Z >= 0 && Z < ELEMENTS.length ? ELEMENTS[Z] : `?(Z=${Z})`;
  return `${sup(A)}${sub(Z)}${sym}`;
}
const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹', SUB = '₀₁₂₃₄₅₆₇₈₉';
const sup = (n: number) => String(n).split('').map((c) => (c === '-' ? '⁻' : SUP[+c])).join('');
const sub = (n: number) => String(n).split('').map((c) => (c === '-' ? '₋' : SUB[+c])).join('');

/** Decay of a parent by a given mode: find the daughter using conservation of A and Z. */
export function decay(parent: { A: number; Z: number }, mode: keyof typeof PARTICLES): SolverResult {
  const p = PARTICLES[mode];
  const A = parent.A - p.A, Z = parent.Z - p.Z;
  return {
    ok: true, given: [{ label: 'Parent', value: nuclide(parent.A, parent.Z) }, { label: 'Emits', value: p.name }],
    unknown: 'daughter nuclide', formula: 'Mass numbers and atomic numbers are conserved',
    steps: [
      { title: 'Conserve mass number', detail: 'Sum of A on the left = sum on the right', math: `${parent.A} = A + ${p.A} → A = ${A}` },
      { title: 'Conserve atomic number', detail: 'Sum of Z on the left = sum on the right', math: `${parent.Z} = Z + ${p.Z < 0 ? `(${p.Z})` : p.Z} → Z = ${Z}` },
      { title: 'Identify the element', detail: 'Z identifies the element', math: `Z = ${Z} → ${ELEMENTS[Z] ?? '?'}` },
    ],
    answer: `${nuclide(parent.A, parent.Z)} → ${nuclide(A, Z)} + ${nuclide(p.A, p.Z)}`,
  };
}

/** Find the missing particle X in a + b → c + X (or any one missing species). */
export function missingParticle(left: { A: number; Z: number }[], right: { A: number; Z: number }[]): SolverResult {
  const A = left.reduce((s, x) => s + x.A, 0) - right.reduce((s, x) => s + x.A, 0);
  const Z = left.reduce((s, x) => s + x.Z, 0) - right.reduce((s, x) => s + x.Z, 0);
  return {
    ok: true, given: [{ label: 'Left side', value: left.map((x) => nuclide(x.A, x.Z)).join(' + ') }, { label: 'Right side (known)', value: right.map((x) => nuclide(x.A, x.Z)).join(' + ') }],
    unknown: 'missing particle', formula: 'ΣA and ΣZ are equal on both sides',
    steps: [
      { title: 'Mass number', detail: '', math: `A = ${left.map((x) => x.A).join(' + ')} − (${right.map((x) => x.A).join(' + ') || 0}) = ${A}` },
      { title: 'Atomic number', detail: '', math: `Z = ${left.map((x) => x.Z).join(' + ')} − (${right.map((x) => x.Z).join(' + ') || 0}) = ${Z}` },
    ],
    answer: `Missing: ${nuclide(A, Z)}`,
  };
}

// ---------------- organic naming (straight-chain) ----------------
export const PREFIX = ['', 'meth', 'eth', 'prop', 'but', 'pent', 'hex', 'hept', 'oct', 'non', 'dec'];

export function hydrocarbon(n: number, kind: 'alkane' | 'alkene' | 'alkyne'): SolverResult {
  if (n < 1 || n > 10 || (kind !== 'alkane' && n < 2)) return fail('Use 1–10 carbons (2–10 for alkenes/alkynes)');
  const H = kind === 'alkane' ? 2 * n + 2 : kind === 'alkene' ? 2 * n : 2 * n - 2;
  const suffix = kind === 'alkane' ? 'ane' : kind === 'alkene' ? 'ene' : 'yne';
  const name = (n > 3 && kind !== 'alkane' ? `${PREFIX[n]}-1-${suffix}`.replace(/-1-/, '-1-') : PREFIX[n] + suffix);
  const general = kind === 'alkane' ? 'CₙH₂ₙ₊₂' : kind === 'alkene' ? 'CₙH₂ₙ' : 'CₙH₂ₙ₋₂';
  return {
    ok: true, given: [{ label: 'Carbons', value: String(n) }, { label: 'Type', value: kind }],
    unknown: 'molecular formula and name', formula: general,
    steps: [
      { title: 'General formula', detail: kind === 'alkane' ? 'Single bonds only' : kind === 'alkene' ? 'One C=C double bond' : 'One C≡C triple bond', math: general },
      { title: 'Substitute n', detail: '', math: `C${sub(n)}H${sub(H)}` },
      { title: 'Name', detail: `prefix for ${n} carbon${n > 1 ? 's' : ''} = "${PREFIX[n]}", suffix "-${suffix}"`, math: name },
    ],
    answer: `C${sub(n)}H${sub(H)} — ${name}`,
  };
}
