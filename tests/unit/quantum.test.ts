// The quantum problem makers against the physics itself: every answer is worked out a second time from the exact constants
// (or by adding up an integral), and a student who does that must be marked right.
import { describe, expect, it } from 'vitest';
import { generateQuestion } from '@/features/solvers/generators';
import { evaluateAnswer } from '@/features/practice/evaluate';
import type { Question } from '@/types';

const H = 6.62607015e-34, HBAR = H / (2 * Math.PI), ME = 9.1093837e-31, Q = 1.602176634e-19, C = 2.99792458e8, KB = 1.380649e-23, U = 1.66053907e-27;
const RY = 13.605693, ALPHA = 7.2973525693e-3, MU_B = 5.7883818e-5, COULOMB = 1.43996448; // eV, –, eV/T, MeV·fm
const NM = 1e-9, PI = Math.PI;
const integral = (f: (x: number) => number, a: number, b: number, n = 4000) => { let s = 0; const d = (b - a) / n; for (let i = 0; i < n; i++) s += f(a + (i + 0.5) * d); return s * d; };
const lowest = (f: (x: number) => number, a: number, b: number) => { let best = Infinity; for (let i = 1; i <= 40000; i++) best = Math.min(best, f(a + ((b - a) * i) / 40000)); return best; };
const at = (f: (x: number) => number, a: number, b: number) => { let x = a; for (let i = 1; i <= 40000; i++) { const t = a + ((b - a) * i) / 40000; if (f(t) < f(x)) x = t; } return x; };
const deg = (x: number) => (x * PI) / 180;
const box = (n: number, a: number) => (n * n * H * H) / (8 * ME * (a * NM) ** 2) / Q;
const wave = (eV: number) => (Math.sqrt(2 * ME * eV * Q) / HBAR) * NM;
const psi = (n: number, x: number) => Math.SQRT2 * Math.sin(n * PI * x);
const eigen = (a: number, b2: number, d: number) => [(a + d) / 2 + Math.sqrt(((a - d) / 2) ** 2 + b2), (a + d) / 2 - Math.sqrt(((a - d) / 2) ** 2 + b2)];
const PART: Record<string, number> = { half: 1 / 2, third: 1 / 3, quarter: 1 / 4, fifth: 1 / 5, one: 1, two: 2, three: 3 };

type Check = [id: string, says: RegExp, answer: (...x: any[]) => number];
/** numbers arrive as numbers, words as they are */
const CHECKS: Check[] = [
  ['well', /width a = ([\d.]+) nm\. What is the energy of the state n = (\d+)/, (a, n) => box(n, a)],
  ['well', /width a = ([\d.]+) nm drops from n = (\d+) to n = (\d+)\. What is the energy/, (a, n, m) => box(n, a) - box(m, a)],
  ['well', /width a = ([\d.]+) nm drops from n = (\d+) to n = (\d+)\. What is the wavelength/, (a, n, m) => (H * C) / ((box(n, a) - box(m, a)) * Q) / NM],
  ['cube', /sides of ([\d.]+) nm and hard walls, in the state \(nₓ, n_y, n_z\) = \((\d), (\d), (\d)\)/, (a, x, y, z) => box(1, a) * (x * x + y * y + z * z)],
  ['cube', /same energy as \(nₓ, n_y, n_z\) = \((\d), (\d), (\d)\)/, (x, y, z) => { let n = 0; for (let i = 1; i < 20; i++) for (let j = 1; j < 20; j++) for (let k = 1; k < 20; k++) if (i * i + j * j + k * k === x * x + y * y + z * z) n++; return n; }],
  ['hydrogen', /hydrogen atom in the state n = (\d+)/, (n) => -RY / n ** 2],
  ['hydrogen', /A hydrogen atom drops from n = (\d+) to n = (\d+)\. What is the wavelength/, (n, m) => (H * C) / (RY * (1 / m ** 2 - 1 / n ** 2) * Q) / NM],
  ['hydrogen', /\(Z = (\d)\) drops from n = (\d+) to n = (\d+)\. What is the wavelength/, (z, n, m) => (H * C) / (z * z * RY * (1 / m ** 2 - 1 / n ** 2) * Q) / NM],
  ['free', /energy ([\d.]+) eV\. What is its wave number k/, wave],
  ['free', /wave packet of a free electron with the energy ([\d.]+) eV travel/, (e) => Math.sqrt((2 * e * Q) / ME) / 1000],
  ['free', /free electron with the energy ([\d.]+) eV\. How fast do the single ripples/, (e) => Math.sqrt((2 * e * Q) / ME) / 2000],
  ['deBroglie', /An electron has the kinetic energy ([\d.]+) eV/, (e) => H / Math.sqrt(2 * ME * e * Q) / NM],
  ['barrier', /E = ([\d.]+) eV meets a barrier of height V₀ = ([\d.]+) eV and width a = ([\d.]+) nm\. What is γ/, (e, v, a) => wave(v - e) * a],
  ['finite', /with a = ([\d.]+) nm, and has the depth V₀ = ([\d.]+) eV\. What is z₀/, (a, v) => wave(v) * a],
  ['finite', /with a = ([\d.]+) nm, and has the depth V₀ = ([\d.]+) eV\. How many bound states/, (a, v) => { const z0 = wave(v) * a; let n = 0; for (let k = 0; k < 200; k++) if ((k * PI) / 2 < z0) n++; return n; }],
  ['delta', /with α = ([\d.]+) eV·nm/, (a) => (-ME * (a * Q * NM) ** 2) / (2 * HBAR ** 2) / Q],
  ['delta', /has the energy −([\d.]+) eV\. .* with E = ([\d.]+) eV hits the well\. Which fraction passes/, (b, e) => 1 / (1 + b / e)],
  ['oscillator', /spring constant k = ([\d.]+) N\/m and the mass ([\d.]+) u/, (k, m) => (HBAR * Math.sqrt(k / (m * U))) / Q],
  ['oscillator', /has ħω = ([\d.]+) eV\. What is the energy of the state n = (\d+)/, (w, n) => (n + 0.5) * w],
  ['photon', /with the wavelength ([\d.]+) nm, in eV/, (l) => (H * C) / (l * NM) / Q],
  ['photon', /are ([\d.]+) eV apart\. What is the frequency/, (e) => (e * Q) / H / 1e12],
  ['photon', /are only ([\d.]+) × 10⁻⁶ eV apart/, (e) => ((H * C) / (e * 1e-6 * Q)) * 100],
  ['blackbody', /black body of ([\d.]+) K shine most strongly, in nm/, (t) => 2.897771955e-3 / t / NM],
  ['blackbody', /most strongly at ([\d.]+) nm\. What is the temperature/, (l) => 2.897771955e-3 / (l * NM)],
  ['einstein', /are ([\d.]+) eV apart\. In thermal equilibrium at ([\d.]+) K/, (e, t) => Math.exp((-e * Q) / (KB * t))],
  ['fermi', /has n = ([\d.]+) free electrons per nm³\. What is its Fermi energy/, (n) => ((HBAR ** 2 / (2 * ME)) * (3 * PI ** 2 * n * 1e27) ** (2 / 3)) / Q],
  ['fermi', /has n = ([\d.]+) free electrons per nm³\. What is its Fermi temperature/, (n) => ((HBAR ** 2 / (2 * ME)) * (3 * PI ** 2 * n * 1e27) ** (2 / 3)) / KB / 1e4],
  ['fermi', /density ([\d.]+) g\/cm³ and the atomic mass ([\d.]+), and each atom gives (\w+) free/, (d, m, k) => ((HBAR ** 2 / (2 * ME)) * (3 * PI ** 2 * ((PART[k] * d * 1000) / (m * U))) ** (2 / 3)) / Q],
  ['fine', /shift for n = (\d), j = (\d)\/2/, (n, jj) => ((-RY * ALPHA ** 2) / n ** 4) * (n / (jj / 2 + 0.5) - 0.75) * 1e6],
  ['fine', /How large is it for n = (\d), l = (\d)/, (n, l) => (-((RY / n ** 2) ** 2) / (2 * 510998.95)) * ((4 * n) / (l + 0.5) - 3) * 1e6],
  ['larmor', /field of ([\d.]+) T, in μeV/, (b) => 2 * MU_B * b * 1e6],
  ['larmor', /field of ([\d.]+) T, in GHz/, (b) => (2 * MU_B * b * Q) / H / 1e9],
  ['larmor', /field of ([\d.]+) T, in picoseconds/, (b) => (H / (2 * MU_B * b * Q)) * 1e12],
  ['uncertainty', /σₓ = ([\d.]+) nm\. What is the smallest possible σₚ/, (x) => HBAR / (2 * x * NM) / 1e-25],
  ['uncertainty', /σₓ = ([\d.]+) nm\. How uncertain is its velocity/, (x) => HBAR / (2 * x * NM * ME) / 1000],
  ['energyTime', /lives for about ([\d.]+) ns/, (t) => HBAR / (2 * t * 1e-9) / Q / 1e-9],
  ['rutherford', /with E = ([\d.]+) MeV are scattered by \w+ nuclei \(Z = (\d+)\)\. How large is the differential cross-section at θ = (\d+)°/, (e, z, t) => ((COULOMB * 2 * z) / (4 * e * Math.sin(deg(t) / 2) ** 2)) ** 2],
  ['hardSphere', /radius R = ([\d.]+) mm and is scattered by θ = (\d+)°/, (r, t) => r * Math.cos(deg(t) / 2)],
  ['zeeman', /Landé g-factor of an electron state with l = (\d) and j = (\d)\/2/, (l, jj) => { const j = jj / 2; return 1 + (j * (j + 1) - l * (l + 1) + 0.75) / (2 * j * (j + 1)); }],
  ['radial', /What is P for b = ([\d.]*)a, where/, (b) => integral((r) => 4 * r * r * Math.exp(-2 * r), 0, b === '' ? 1 : b)],
  ['perturb', /In the left (\w+) of an infinite square well the potential is raised by V₀ = ([\d.]+) eV\. .* state n = (\d)/, (p, v, n) => v * integral((x) => psi(n, x) ** 2, 0, PART[p])],
  ['perturb', /width a = ([\d.]+) nm gets a small delta-function bump .* α = ([\d.]+) eV·nm\. .* state n = (\d)/, (a, k, n) => (k / a) * psi(n, 0.5) ** 2],
  ['where', /state n = (\d) of an infinite square well\. What is the probability of finding it in the left (\w+) of/, (n, p) => integral((x) => psi(n, x) ** 2, 0, PART[p])],
  ['normalize', /ψ\(x\) = A x\(a − x\) for 0 ≤ x ≤ a, with a = ([\d.]+) nm/, (a) => 1 / Math.sqrt(integral((x) => (x * (a - x)) ** 2, 0, a))],
  ['normalize', /ψ\(x\) = A x for 0 ≤ x ≤ a, with a = ([\d.]+) nm/, (a) => 1 / Math.sqrt(integral((x) => x * x, 0, a))],
  ['normalize', /ψ\(x\) = A exp\(−λ\|x\|\) with λ = ([\d.]+) per nm/, (l) => 1 / Math.sqrt(2 * integral((x) => Math.exp(-2 * l * x), 0, 40 / l))],
  // the ground state of a well that is suddenly twice as wide, in the states of the new well
  ['adiabatic', /state n = (\d) of the new well/, (n) => integral((x) => Math.SQRT2 * Math.sin(PI * x) * Math.sin((n * PI * x) / 2), 0, 1) ** 2],
  ['adiabatic', /energy ([\d.]+) eV\. The well is widened very slowly from ([\d.]+) nm to ([\d.]+) nm/, (e, a, b) => (e * a * a) / (b * b)],
  ['helium', /\(Z₀ = (\d)\), both electrons/, (z0) => lowest((z) => -RY * (-2 * z * z + (4 * z0 - 1.25) * z), 0, 6)],
  ['variational', /⟨H⟩ = ([\d.]+)b \+ ([\d.]+)\/b, in eV\. For which b/, (p, q) => at((b) => p * b + q / b, 0.001, 12)],
  ['variational', /⟨H⟩ = ([\d.]+)b \+ ([\d.]+)\/b, in eV\. What is the best/, (p, q) => lowest((b) => p * b + q / b, 0, 12)],
  ['variational', /⟨H⟩ = ([\d.]+)b \+ ([\d.]+)\/b², in eV\. What is the best/, (p, q) => lowest((b) => p * b + q / b ** 2, 0, 12)],
  ['degenerate', /Wₘₘ = ([\d.]+) eV, Wₙₙ = ([\d.]+) eV and Wₘₙ = ([\d.]+) eV between them\. What is the (higher|lower)/, (a, d, b, w) => eigen(a, b * b, d)[w === 'higher' ? 0 : 1]],
  ['eigen', /the (larger|smaller) eigenvalue of the matrix \((−?\d+), (−?\d+)i?; −?\d+i?, (−?\d+)\)/, (w, a, b, d) => eigen(a, b * b, d)[w === 'larger' ? 0 : 1]],
  ['addSpin', /two angular momenta j₁ = ([\d/]+) and j₂ = ([\d/]+)\. How many different states/, (a, b) => (2 * a + 1) * (2 * b + 1)],
  ['foucault', /in one day at the latitude (\d+)°/, (l) => 360 * Math.sin(deg(l))],
  ['foucault', /full turn at the latitude (\d+)°/, (l) => 24 / Math.sin(deg(l))],
  ['berry', /cone with the opening angle α = (\d+)° from its axis\. How large is Berry/, (a) => PI * (1 - Math.cos(deg(a)))],
  ['amplitude', /with the amplitude \|f\| = ([\d.]+) fm\. What is the total/, (f) => integral((t) => 2 * PI * f * f * Math.sin(t), 0, PI)],
  ['partial', /phase shift δ₀ = (\d+)°\. .* for k = ([\d.]+) fm⁻¹/, (d, k) => ((4 * PI) / k ** 2) * Math.sin(deg(d)) ** 2],
  ['count', /(Two|Three) (particles that can be told apart|identical bosons|identical fermions) can be in (\d+) different one-particle states/, (n, kind, s) => {
    let c = 0;
    for (let i = 0; i < s; i++) for (let j = 0; j < s; j++) for (let k = 0; k < (n === 'Three' ? s : 1); k++) {
      const three = n === 'Three';
      if (/apart/.test(kind) || (/bosons/.test(kind) ? i <= j && (!three || j <= k) : i < j && (!three || j < k))) c++;
    }
    return c;
  }],
];
const value = (s: string): number | string => { const t = s.replace('−', '-'); const f = t.match(/^(\d+)\/(\d+)$/); return f ? Number(f[1]) / Number(f[2]) : t !== '' && Number.isFinite(Number(t)) ? Number(t) : s; };
/** a few dozen problems of a kind, each with other numbers */
const problems = (id: string): Question[] => [1, 2, 3].flatMap((d) => Array.from({ length: 40 }, (_, i) => generateQuestion(`qm.${id}`, { subjectId: 1, topicId: 1, difficulty: (['easy', 'medium', 'hard'] as const)[d - 1], seed: i * 7919 + d })!));

describe('quantum problems, worked out a second time', () => {
  it.each(CHECKS)('%s: %s', (id, says, answer) => {
    let n = 0;
    for (const q of problems(id)) {
      const m = says.exec(q.prompt);
      if (!m) continue;
      n++;
      const right = answer(...m.slice(1).map(value));
      expect(evaluateAnswer(q, { kind: 'text', value: String(right) }).correct, `${q.prompt}\nworked out: ${right}, the app says: ${JSON.stringify((q.data as { answer: unknown }).answer)}`).toBe(true);
      // and an answer that is off by a tenth is wrong
      if (Math.abs(right) > 1e-9) expect(evaluateAnswer(q, { kind: 'text', value: String(right * 1.1 + (Number.isInteger(right) ? 1 : 0)) }).correct, q.prompt).toBe(false);
    }
    expect(n, 'problems of this kind').toBeGreaterThan(2);
  });
});
