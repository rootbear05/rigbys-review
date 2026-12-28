// Small shared helpers.
import { nearly, sameWord } from './words';

export const nowIso = () => new Date().toISOString();

/** YYYY-MM-DD in the user's local timezone. */
export function localDate(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(y, m - 1, d + n);
  return localDate(dt);
}

export function parseJson<T>(text: string | null | undefined, fallback: T): T {
  if (!text) return fallback;
  try { return JSON.parse(text) as T; } catch { return fallback; }
}

export function clamp(n: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, n));
}

export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  if (m > 0) return `${m}m ${String(sec).padStart(2, '0')}s`;
  return `${sec}s`;
}

export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(sec).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function formatMs(ms: number): string {
  const s = ms / 1000;
  const m = Math.floor(s / 60);
  const rest = (s % 60).toFixed(2).padStart(5, '0');
  return m > 0 ? `${m}:${rest}` : `${(s).toFixed(2)}s`;
}

export function pct(n: number, digits = 0) {
  return `${(n * 100).toFixed(digits)}%`;
}

/** Seeded PRNG (mulberry32) so generated problems can be reproduced. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randInt(r: () => number, lo: number, hi: number) {
  return lo + Math.floor(r() * (hi - lo + 1));
}

export function pick<T>(r: () => number, arr: readonly T[]): T {
  return arr[Math.floor(r() * arr.length)];
}

export function shuffle<T>(arr: T[], r: () => number = Math.random): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function uid(prefix = 'id') {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-4)}`;
}

/** Normalise free text for comparison: lowercase, strip punctuation/diacritics/articles, collapse spaces. */
const SUB_SUP: Record<string, string> = {
  '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9',
  '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9',
  '⁺': '+', '⁻': '-', '₊': '+', '₋': '-', '−': '-', '–': '-', '—': '-', 'ø': 'o', 'Ø': 'o', 'ₙ': 'n', 'ⁿ': 'n', '∞': ' inf ',
  '≠': ' not equal to ', '≥': ' greater than or equal to ', '≤': ' less than or equal to ', '‴': ' triple prime ', '″': ' double prime ', '′': ' prime ',
  'λ': 'lambda', 'μ': 'mu', 'σ': 'sigma', 'π': 'pi', 'Δ': 'delta', 'δ': 'delta', 'θ': 'theta', 'α': 'alpha', 'β': 'beta', 'γ': 'gamma',
};
export function normalizeText(s: string): string {
  const t = s
    .replace(/<?[-=–−]+>|[→⇌⟶⟷↔⇒⇔➔➜]/g, ' = ') // "A -> B", "A ⇌ B"
    .replace(/&/g, ' and ')
    .replace(/[₀-₉⁰¹²³⁴-⁹⁺⁻₊₋−–—øØₙⁿ∞≠≥≤‴″′λμσπΔδθαβγ]/g, (c) => SUB_SUP[c] ?? c)
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC')
    .toLowerCase()
    .replace(/['’`]s\b/g, 's')
    .replace(/[^\p{L}\p{M}\p{N}\s.+\-*/^=()[\]]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  // "the cell" = "cell", but the answer "A" stays "a"
  return t.replace(/\b(the|a|an)\b/g, ' ').replace(/\s+/g, ' ').trim() || t;
}

/** Levenshtein distance (for typo-tolerant identification answers). */
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/**
 * True when two short answers match, allowing small typos proportional to length.
 * `exact` turns the typo tolerance off: used when another term of the same lesson is only a letter away.
 */
export function fuzzyEquals(given: string, expected: string, exact = false): boolean {
  const g = normalizeText(given);
  const e = normalizeText(expected);
  if (!g || !e) return false;
  if (g === e) return true;
  // "2-methylbutane" = "2 methylbutane" = "2methylbutane"
  const compact = (x: string) => x.replace(/[\s-]+/g, '');
  if (compact(g) === compact(e)) return true;
  // "deoxyribonucleic acid (DNA)": with or without the part in brackets
  const br = expected.match(/^([^()]{2,})\(([^()]{2,})\)\s*$/);
  if (br && (fuzzyEquals(given, br[1], exact) || (!/^(?:or|ex|e\.g)\b/i.test(br[2]) && normalizeText(br[2]) === g))) return true;
  // one cell, two cells
  const [gw, ew] = [g.split(' '), e.split(' ')];
  if (gw.length === ew.length && gw.every((w, i) => sameWord(w, ew[i]))) return true;
  // no typo tolerance when digits matter (formulas, locants like but-1-ene vs but-2-ene)
  // … nor for the one letter that tells things apart (type I / type II, vitamin B / vitamin C)
  const marks = (x: string) => x.split(' ').filter((w) => w.length === 1 || /^[ivx]+$/.test(w)).join(' ');
  if (exact || /\d/.test(e) || marks(g) !== marks(e)) return false;
  // short forms (DNA, NADPH) have to be right to the letter
  const short = /[a-z]/.test(expected) ? (expected.match(/\b\w*[A-Z]\w*[A-Z]\w*\b/g) ?? []).filter((w) => !/[a-z]{3}/.test(w)) : [];
  return nearly(g, e, new Set(short.map(normalizeText)));
}

const SMALL = new Set('of in on at to for by with from and or is are was were be its it as into that which this these those their his her than then ang ng mga sa ay at na si ni kay para o'.split(' '));
const mainWords = (s: string) => { const w = normalizeText(s).split(/[\s/()-]+/).filter(Boolean); const m = w.filter((x) => !SMALL.has(x)); return m.length ? m : w; };
/** For answers of several words: most of the words that matter are there ("explain purpose" = "Explain the purpose"). */
export function looseEquals(given: string, expected: string, share = 0.66): boolean {
  if (fuzzyEquals(given, expected)) return true;
  const [g, e] = [mainWords(given), mainWords(expected)];
  if (e.length < 2 || !g.length) return false;
  // numbers must be the same: "Type I" is not "Type II"
  const nums = (w: string[]) => w.filter((x) => /\d/.test(x) || /^[ivx]+$/.test(x)).sort().join(' ');
  if (nums(g) !== nums(e)) return false;
  const left = [...g];
  let hit = 0;
  for (const w of e) { const i = left.findIndex((x) => fuzzyEquals(x, w)); if (i >= 0) { hit++; left.splice(i, 1); } }
  // a "not" too much or too few turns the meaning around
  const no = (w: string[]) => w.some((x) => /^(?:not|no|never|non|without|hindi|walang?)$/.test(x));
  return no(g) === no(e) && hit >= 2 && hit / e.length >= share && left.length <= Math.max(2, e.length);
}

/** SHA-256 in plain JavaScript, for pages where the browser's own is switched off (plain http on a phone). */
function sha256Js(bytes: Uint8Array): Uint8Array {
  const K = SHA_K;
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const n = bytes.length;
  const all = new Uint8Array((((n + 8) >> 6) + 1) << 6);
  all.set(bytes);
  all[n] = 0x80;
  const view = new DataView(all.buffer);
  view.setUint32(all.length - 8, Math.floor(n / 0x20000000));
  view.setUint32(all.length - 4, (n << 3) >>> 0);
  const w = new Uint32Array(64);
  const rot = (x: number, k: number) => (x >>> k) | (x << (32 - k));
  for (let at = 0; at < all.length; at += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(at + i * 4);
    for (let i = 16; i < 64; i++) w[i] = (w[i - 16] + (rot(w[i - 15], 7) ^ rot(w[i - 15], 18) ^ (w[i - 15] >>> 3)) + w[i - 7] + (rot(w[i - 2], 17) ^ rot(w[i - 2], 19) ^ (w[i - 2] >>> 10))) | 0;
    let [a, b, c, d, e, f, g, x] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (x + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const t2 = ((rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      x = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    [a, b, c, d, e, f, g, x].forEach((v, i) => { h[i] = (h[i] + v) | 0; });
  }
  const out = new Uint8Array(32);
  h.forEach((v, i) => new DataView(out.buffer).setUint32(i * 4, v));
  return out;
}
/** the first 32 bits of the fractional parts of the cube roots of the first 64 primes */
const SHA_K = (() => {
  const k = new Uint32Array(64);
  let n = 2, i = 0;
  while (i < 64) { let prime = true; for (let d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break; } if (prime) { const c = Math.cbrt(n); k[i++] = Math.floor((c - Math.floor(c)) * 0x100000000); } n++; }
  return k;
})();

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = globalThis.crypto?.subtle ? new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as BufferSource)) : sha256Js(bytes);
  return Array.from(digest).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function debounce<T extends (...args: any[]) => void>(fn: T, ms: number) {
  let t: ReturnType<typeof setTimeout> | undefined;
  return (...args: Parameters<T>) => {
    if (t) clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

export function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** The screen gets its turn. (A timer would do as well, but timers nearly stand still while the window is minimised.) */
export const breath = () => new Promise<void>((r) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });
/** a number with its unit: "1 state" but "3 states", 26.57° without a space, and a real minus sign */
export function withUnit(n: string, unit?: string): string {
  const v = n.replace(/^-/, '−');
  if (!unit) return v;
  return unit === '°' ? `${v}°` : `${v} ${v === '1' && /^(?:states|values|electrons|hours|years|days)$/.test(unit) ? unit.slice(0, -1) : unit}`;
}
export function plural(n: number, word: string, pluralWord = `${word}s`) {
  return `${n} ${n === 1 ? word : pluralWord}`;
}
