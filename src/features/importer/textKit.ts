// Small text helpers shared by all file readers: finding the text encoding, cleaning up odd characters,
// and writing powers and subscripts the way the rest of the app shows them.

const SUBS: Record<string, string> = {
  '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉',
  '+': '₊', '-': '₋', '−': '₋', '=': '₌', '(': '₍', ')': '₎',
  a: 'ₐ', e: 'ₑ', h: 'ₕ', i: 'ᵢ', j: 'ⱼ', k: 'ₖ', l: 'ₗ', m: 'ₘ', n: 'ₙ', o: 'ₒ', p: 'ₚ', r: 'ᵣ', s: 'ₛ', t: 'ₜ', u: 'ᵤ', v: 'ᵥ', x: 'ₓ',
};
const SUPS: Record<string, string> = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
  '+': '⁺', '-': '⁻', '−': '⁻', '–': '⁻', '=': '⁼', '(': '⁽', ')': '⁾', '/': 'ᐟ',
  a: 'ᵃ', b: 'ᵇ', c: 'ᶜ', d: 'ᵈ', e: 'ᵉ', f: 'ᶠ', g: 'ᵍ', h: 'ʰ', i: 'ⁱ', j: 'ʲ', k: 'ᵏ', l: 'ˡ', m: 'ᵐ',
  n: 'ⁿ', o: 'ᵒ', p: 'ᵖ', r: 'ʳ', s: 'ˢ', t: 'ᵗ', u: 'ᵘ', v: 'ᵛ', w: 'ʷ', x: 'ˣ', y: 'ʸ', z: 'ᶻ',
};

function mapAll(s: string, table: Record<string, string>): string | null {
  let out = '';
  for (const ch of s) {
    const c = table[ch] ?? (ch === ' ' ? '' : undefined);
    if (c === undefined) return null;
    out += c;
  }
  return out;
}

/** "2" → "²"; falls back to ^(…) when a character has no raised form. "th" in "4th" stays as it is. */
export function toSuper(s: string): string {
  const t = s.trim();
  if (!t) return s;
  if (/^(st|nd|rd|th|er|TM|®|©|™|SM|o|°)$/i.test(t)) return t === 'o' ? '°' : t;
  if (/^[*†‡§′″‴'’]+$/.test(t)) return t.replace(/['’]/g, '′');
  return mapAll(t, SUPS) ?? (t.length <= 12 ? `^(${t})` : ` ${t} `);
}

/** "2" → "₂"; falls back to _(…) or plain text when a character has no lowered form. */
export function toSub(s: string): string {
  const t = s.trim();
  if (!t) return s;
  return mapAll(t, SUBS) ?? (t.length <= 12 ? `_${/^[\p{L}\p{N}]+$/u.test(t) ? t : `(${t})`}` : ` ${t} `);
}

const LIGATURES: Record<string, string> = {
  'ﬀ': 'ff', 'ﬁ': 'fi', 'ﬂ': 'fl', 'ﬃ': 'ffi', 'ﬄ': 'ffl', 'ﬅ': 'st', 'ﬆ': 'st',
};

/** Symbol and Wingdings characters that programs store in the "private use" range. */
const PRIVATE_USE: Record<string, string> = {
  '\uF0B7': '•', '\uF0A7': '•', '\uF0D8': '•', '\uF0FC': '•', '\uF0A8': '•', '\uF076': '•', '\uF06E': '•', '\uF0D1': '•', '\uF0E8': '•', '\uF0B2': '•',
  '\uF0E0': '→', '\uF0AE': '→', '\uF0DE': '⇒', '\uF0AB': '↔', '\uF0AC': '←', '\uF0AD': '↑', '\uF0AF': '↓',
  '\uF0B4': '×', '\uF0B8': '÷', '\uF0B1': '±', '\uF0B3': '≥', '\uF0A3': '≤', '\uF0B9': '≠', '\uF0BB': '≈', '\uF0B0': '°', '\uF0D7': '·',
  '\uF061': 'α', '\uF062': 'β', '\uF067': 'γ', '\uF064': 'δ', '\uF065': 'ε', '\uF071': 'θ', '\uF06C': 'λ', '\uF06D': 'μ', '\uF070': 'π', '\uF072': 'ρ',
  '\uF073': 'σ', '\uF074': 'τ', '\uF066': 'φ', '\uF077': 'ω', '\uF044': 'Δ', '\uF053': 'Σ', '\uF057': 'Ω', '\uF0A5': '∞', '\uF0D6': '√', '\uF0F2': '∫', '\uF0E5': '∑',
  '\uF03D': '=', '\uF02B': '+', '\uF02D': '−', '\uF028': '(', '\uF029': ')', '\uF05B': '[', '\uF05D': ']', '\uF020': ' ',
};

/** 𝑥, 𝐱 and ℎ as ordinary letters. */
export const plainMaths = (s: string) => (/[\u{1D400}-\u{1D7FF}ℎ]/u.test(s) ? s.replace(/[\u{1D400}-\u{1D7FF}ℎ]/gu, (c) => (c === 'ℎ' ? 'h' : c.normalize('NFKC'))) : s);

/** One line or paragraph of text, tidied: odd spaces, hidden characters, joined letters. */
export function clean(s: string): string {
  if (!s) return '';
  let t = s.normalize('NFC');
  t = t.replace(/[\uFB00-\uFB06]/g, (c) => LIGATURES[c] ?? c);
  // slanted maths letters (𝑎, 𝐱) are ordinary letters to a reader
  t = plainMaths(t);
  t = t.replace(/[\uE000-\uF8FF]/g, (c) => PRIVATE_USE[c] ?? '');
  // while a reviewer is made, the app itself uses these as signs for pieces of a page (utils/cuts.ts)
  t = t.replace(/[\u{F0000}-\u{10FFFF}]/gu, '');
  // eslint-disable-next-line no-control-regex
  t = t.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u00AD\u200B-\u200F\u2028\u2029\u202A-\u202E\u2060-\u2064\uFEFF\uFFFC\uFFFD]/g, '');
  t = t.replace(/[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000\t]/g, ' ');
  t = t.replace(/\uA74F/g, '∞').replace(/\s+/g, ' ');
  // "dy/dx ." → "dy/dx."
  return t.replace(/ ([.,])(?= |$)/g, '$1').trim();
}

/** Same as clean, but keeps line breaks and indentation (for code). */
export function cleanLines(s: string): string {
  // eslint-disable-next-line no-control-regex
  return s.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u200B-\u200F\uFEFF\uFFFD]/g, '').replace(/\u00A0/g, ' ')
    .split('\n').map((l) => l.trimEnd()).join('\n').replace(/\n{3,}/g, '\n\n').replace(/^\n+|\n+$/g, '');
}

export const BULLET = /^(?:[•●○◦▪▫■□◆◇▶►▸‣⁃∙·❖➢➤➔✓✔★☆✦*]|[-–—](?=\s)|o(?=\s+[\p{Lu}“"'(\d]))\s*/u;
/** "1." "1)" "(a)" "iv." "8–10." at the start of a line, and "1.What" typed without a space */
export const NUMBERED = /^(?:(?:\(?(?:\d{1,3}(?:\s?[-–]\s?\d{1,3})?|[a-zA-Z]|[ivxIVX]{2,6})[.)]|\((?:\d{1,3}(?:\s?[-–]\s?\d{1,3})?|[a-zA-Z]|[ivxIVX]{2,6})\))\s+|\(?\d{1,3}[.)](?=\p{Lu}\p{Ll}|\p{Lu} \p{Ll}|_{2}))/u;
/** "F = m × a", "Current ratio = Current assets / Current liabilities": an equation with a line of its own */
export const equationLine = (t: string) => t.length <= 90 && /^[^=≈→⇌]{1,45}[=≈→⇌]\s*\S/.test(t) && !/[.!?]\s|:\s|={2,}/.test(t) && (t.match(/\p{L}{4,}/gu) ?? []).length <= 8 && !/\b(?:is|are|was|were|the|and|that|which|when|if|ang|ay|mga)\b/i.test(t);

export const stripBullet = (s: string) => s.replace(BULLET, '').trim();

/** Characters of the old "Symbol" font, which some programs store as if they were normal letters. */
const SYMBOL_FONT: Record<string, string> = {
  a: 'α', b: 'β', c: 'χ', d: 'δ', e: 'ε', f: 'φ', g: 'γ', h: 'η', i: 'ι', j: 'ϕ', k: 'κ', l: 'λ', m: 'μ', n: 'ν', o: 'ο', p: 'π', q: 'θ', r: 'ρ', s: 'σ', t: 'τ', u: 'υ', w: 'ω', x: 'ξ', y: 'ψ', z: 'ζ',
  A: 'Α', B: 'Β', C: 'Χ', D: 'Δ', E: 'Ε', F: 'Φ', G: 'Γ', H: 'Η', L: 'Λ', P: 'Π', Q: 'Θ', R: 'Ρ', S: 'Σ', T: 'Τ', W: 'Ω', X: 'Ξ', Y: 'Ψ', Z: 'Ζ',
  '"': '∀', $: '∃', "'": '∋', '-': '−', '@': '≅', '\\': '∴', '^': '⊥', '~': '∼',
  '¡': 'ϒ', '¢': '′', '£': '≤', '¤': '⁄', '¥': '∞', '¦': 'ƒ', '«': '↔', '¬': '←', '\u00AD': '↑', '®': '→', '¯': '↓', '°': '°', '±': '±', '²': '″', '³': '≥', '´': '×', 'µ': '∝', '¶': '∂', '·': '•', '¸': '÷',
  '¹': '≠', 'º': '≡', '»': '≈', '¼': '…', 'À': 'ℵ', 'Ä': '⊗', 'Å': '⊕', 'Æ': '∅', 'Ç': '∩', 'È': '∪', 'É': '⊃', 'Ê': '⊇', 'Ë': '⊄', 'Ì': '⊂', 'Í': '⊆', 'Î': '∈', 'Ï': '∉', 'Ð': '∠', 'Ñ': '∇', 'Õ': '∏', 'Ö': '√', '×': '·',
  'Ø': '¬', 'Ù': '∧', 'Ú': '∨', 'Û': '⇔', 'Ü': '⇐', 'Ý': '⇑', 'Þ': '⇒', 'ß': '⇓', 'å': '∑', 'ò': '∫',
};
export const fromSymbolFont = (s: string) => s.replace(/[\s\S]/g, (c) => SYMBOL_FONT[c] ?? c);

/** Older Word versions store equation letters under the codes of other alphabets: ݔ is x, ൌ is =. */
const MATHS_FONT = /[\u0723-\u0756\u07D9-\u07F1\u0B34-\u0B40\u0BD4-\u0BED\u0D45-\u0D5E\u05EC\u0DA5\u0DA7\u0DCD\u123A-\u123F\u1240-\u1245\u124A\u124B]/;
const MATHS_SIGNS: Record<string, string> = {
  'ൌ': '=', '൅': '+', 'െ': '−', 'ൈ': '×', '൉': '·', '൏': '<', '൐': '>', '൑': '≤', '൒': '≥', 'ൗ': '/', '׬': '∫', '෍': '∑', 'ඥ': '√', 'ට': '√', 'ା': '+', 'ି': '−', 'ୀ': '=',
  'ሺ': '(', 'ሻ': ')', 'ሼ': '{', 'ሽ': '}', 'ሾ': '[', 'ሿ': ']', 'ቀ': '(', 'ቁ': ')', 'ቂ': '[', 'ቃ': ']', 'ቄ': '{', 'ቅ': '}', 'ቊ': '{', 'ቋ': '}', '൫': '(', '൯': ')', '൜': '{', '൝': '{', '൞': '{',
};
const GREEK_ROW = 'αβγδεζηθικλμνξοπρσστυφχψω';
export const hasMathsFont = (s: string) => MATHS_FONT.test(s);
export const fromMathsFont = (s: string) => s.replace(/[\u0590-\u124F]/g, (c) => {
  if (MATHS_SIGNS[c]) return MATHS_SIGNS[c];
  const n = c.charCodeAt(0);
  if (n >= 0x723 && n <= 0x73c) return String.fromCharCode(65 + n - 0x723);
  if (n >= 0x73d && n <= 0x756) return String.fromCharCode(97 + n - 0x73d);
  if (n >= 0x7d9 && n <= 0x7f1) return GREEK_ROW[n - 0x7d9];
  if (n >= 0xb34 && n <= 0xb3d) return String(n - 0xb34);
  if (n >= 0xbd4 && n <= 0xbed) return String.fromCharCode(97 + n - 0xbd4);
  return c;
});

// ---------------- text encodings ----------------
function looksUtf16(b: Uint8Array): 'utf-16le' | 'utf-16be' | null {
  const n = Math.min(b.length, 4000);
  if (n < 8) return null;
  let even = 0, odd = 0;
  for (let i = 0; i + 1 < n; i += 2) { if (b[i] === 0) even++; if (b[i + 1] === 0) odd++; }
  const pairs = Math.floor(n / 2);
  if (odd > pairs * 0.4 && even < pairs * 0.05) return 'utf-16le';
  if (even > pairs * 0.4 && odd < pairs * 0.05) return 'utf-16be';
  return null;
}

/** Bytes to text: reads the byte order mark, tries UTF-8, then falls back to the Windows encoding. */
export function decodeText(b: Uint8Array, declared?: string | null): string {
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) return new TextDecoder('utf-8').decode(b.subarray(3));
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b.subarray(2));
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b.subarray(2));
  const wide = looksUtf16(b);
  if (wide) return new TextDecoder(wide).decode(b);
  if (declared) {
    try { return new TextDecoder(declared.trim().toLowerCase(), { fatal: true }).decode(b); } catch { /* wrong label: work it out below */ }
  }
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { /* not UTF-8 */ }
  return new TextDecoder('windows-1252').decode(b);
}

/** Is this plain, readable text (and not a binary format)? */
export function looksLikeText(b: Uint8Array): boolean {
  if (!b.length) return false;
  if ((b[0] === 0xff && b[1] === 0xfe) || (b[0] === 0xfe && b[1] === 0xff) || looksUtf16(b)) return true;
  const n = Math.min(b.length, 8000);
  let bad = 0, high = 0;
  for (let i = 0; i < n; i++) {
    const c = b[i];
    if (c === 0) return false;
    if (c < 9 || (c > 13 && c < 32 && c !== 27)) bad++;
    if (c >= 128) high++;
  }
  if (bad > n * 0.01) return false;
  if (high < n * 0.3) return true;
  // lots of high bytes: fine when they are valid UTF-8 (other alphabets), a binary file otherwise
  try { new TextDecoder('utf-8', { fatal: true }).decode(b.subarray(0, n - 4)); return true; } catch { return false; }
}

export const asciiAt = (b: Uint8Array, from: number, len: number) => String.fromCharCode(...b.subarray(from, from + len));

// ---------------- number names and joins ----------------
/** Joins a line that was broken by the page width: "exam-" + "ple" → "example", otherwise with a space. */
export function joinWrapped(a: string, b: string): string {
  if (!a) return b;
  if (!b) return a;
  if (a.endsWith('-') && /[\p{Ll}]-$/u.test(a.slice(-3)) && /^\p{Ll}/u.test(b)) {
    // keep the hyphen of real compound words ("well-" + "known")
    const left = a.slice(-60).match(/([\p{L}]+)-$/u)?.[1] ?? '';
    if (/^(self|non|well|co|pre|post|re|semi|anti|multi|inter|intra|high|low|long|short|half|cross|first|second|third|two|three|four|one|body|face|x|t|e)$/i.test(left)) return a + b;
    return a.slice(0, -1) + b;
  }
  return `${a} ${b}`;
}

/** Text without line breaks that goes on for pages (a transcript, a copied book) in readable parts, cut after a sentence where possible. */
export function pieces(s: string, most = 900): string[] {
  const out: string[] = [];
  let from = 0;
  while (s.length - from > most * 1.6) {
    const part = s.slice(from, from + most);
    let cut = 0;
    for (const m of part.matchAll(/[\p{Ll}\p{N})”"]{4}[.!?…][)"'”’]*\s+(?=[\p{Lu}\p{N}“"‘(¿¡])/gu)) cut = m.index + m[0].length;
    if (cut < most * 0.3) cut = part.lastIndexOf(' ') + 1;
    if (cut < most * 0.3) cut = most;
    out.push(s.slice(from, from + cut).trim());
    from += cut;
  }
  out.push(s.slice(from).trim());
  return out.filter(Boolean);
}
/** Removes everything between two marks, such as <!-- and -->. */
export function dropBetween(s: string, open: string, close: string): string {
  let out = '', from = 0;
  for (let a = s.indexOf(open); a >= 0; a = s.indexOf(open, from)) {
    const b = s.indexOf(close, a + open.length);
    if (b < 0) break;
    out += s.slice(from, a);
    from = b + close.length;
  }
  return out + s.slice(from);
}

export const wordCount = (s: string) => (s.match(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu) ?? []).length;
export const letterCount = (s: string) => (s.match(/\p{L}/gu) ?? []).length;

/** "THE LAW OF ACCELERATION" → "The Law of Acceleration" (formulas and short codes are kept). */
export function calmCaps(s: string): string {
  const letters = s.replace(/[^\p{L}]/gu, '');
  if (letters.length < 5 || letters !== letters.toUpperCase()) return s;
  const small = /^(a|an|and|as|at|but|by|for|from|in|into|is|nor|of|on|or|the|to|vs|with|ng|sa|ang|mga|at|na|ni|si|kay)$/i;
  let first = true;
  return s.replace(/[\p{L}][\p{L}'’]*/gu, (w, i: number) => {
    const prev = s.slice(0, i).trimEnd().slice(-1);
    const start = first || prev === ':' || prev === '.' || prev === '–' || prev === '—';
    first = false;
    if (/^(I{1,3}|IV|VI{0,3}|IX|XI{0,3}|XIV|XV|XIX|XX|XXI|DNA|RNA|ATP|USA|UN|EU|UK|US|WWII|WW|PH|NATO|ASEAN|HTML|CSS|SQL|CPU|RAM|GDP|KKK|NCCA|PDF|ICT|IT|AI)$/.test(w)) return w;
    if (!start && small.test(w)) return w.toLowerCase();
    // "WKB", "NMR", "LCD": without a vowel it is an abbreviation
    if (w.length > 1 && !/[AEIOUYÀ-ÖØ-Ý]/.test(w)) return w;
    return w[0] + w.slice(1).toLowerCase();
  });
}

/** File name to a readable title: "Module_11-chem(1).pdf" → "Module 11 chem". */
export function titleFromName(name: string): string {
  const base = name.replace(/\.[a-z0-9]{1,8}$/i, '').replace(/\.(pptx?|docx?|xlsx?|pdf)$/i, '');
  const t = clean(base.replace(/[_]+/g, ' ').replace(/\s*\(\d+\)\s*$/, '').replace(/(\p{L})-(?=\p{L}{4,})/gu, '$1 ').replace(/\s+/g, ' '));
  return t || name;
}
