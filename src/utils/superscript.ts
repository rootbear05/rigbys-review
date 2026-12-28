// Display powers the way they are written on paper: x^2 → x², 10^(-5) → 10⁻⁵, e^(-2x) → e⁻²ˣ, x^(1/2) → x¹ᐟ².
// Only exponents that Unicode can show as superscripts are converted; anything else is left as written.
// normalizeExpr (services/math) converts superscripts back to ^(…) so displayed answers can be parsed again.

const SUP: Record<string, string> = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
  '+': '⁺', '-': '⁻', '−': '⁻', '=': '⁼', '(': '⁽', ')': '⁾', '/': 'ᐟ',
  a: 'ᵃ', b: 'ᵇ', c: 'ᶜ', d: 'ᵈ', e: 'ᵉ', f: 'ᶠ', g: 'ᵍ', h: 'ʰ', i: 'ⁱ', j: 'ʲ', k: 'ᵏ', l: 'ˡ', m: 'ᵐ',
  n: 'ⁿ', o: 'ᵒ', p: 'ᵖ', r: 'ʳ', s: 'ˢ', t: 'ᵗ', u: 'ᵘ', v: 'ᵛ', w: 'ʷ', x: 'ˣ', y: 'ʸ', z: 'ᶻ',
};
const UNSUP: Record<string, string> = Object.fromEntries(
  Object.entries(SUP).filter(([k]) => k !== '−').map(([k, v]) => [v, k]),
);
export const SUPERSCRIPT_CHARS = Object.keys(UNSUP).join('');

function toSup(s: string): string | null {
  let out = '';
  for (const ch of s.replace(/[\s*·]/g, '')) {
    const c = SUP[ch];
    if (!c) return null;
    out += c;
  }
  return out || null;
}

/** Turn ^exponents into superscript characters wherever possible. */
export function supify(text: string): string {
  if (!text || !text.includes('^')) return text;
  let s = text;
  let guard = 0;
  let from = 0;
  while (guard++ < 200) {
    const i = s.indexOf('^', from);
    if (i < 0) break;
    let j = i + 1;
    while (s[j] === ' ') j++;
    let exp = '', end = j;
    if (s[j] === '(') {
      let depth = 0;
      for (let k = j; k < s.length; k++) {
        if (s[k] === '(') depth++;
        else if (s[k] === ')') { depth--; if (depth === 0) { end = k + 1; break; } }
      }
      exp = end > j ? s.slice(j + 1, end - 1) : '';
    } else {
      const m = /^[−-]?(\d+(\.\d+)?|[a-zA-Z](?![a-zA-Z(]))/.exec(s.slice(j));
      if (m) { exp = m[0]; end = j + m[0].length; }
    }
    const sup = exp && !exp.includes('^') ? toSup(exp) : null;
    if (sup) {
      // drop a space written before the ^ ("x ^ 2")
      let start = i;
      while (start > 0 && s[start - 1] === ' ') start--;
      s = s.slice(0, start) + sup + s.slice(end);
      from = start + sup.length;
    } else {
      from = i + 1;
    }
  }
  return s;
}

/** Superscript runs back to ^(…), so "x²" or "10⁻⁵" can be parsed as math. */
export function unsupify(text: string): string {
  if (!text) return text;
  return text.replace(new RegExp(`[${SUPERSCRIPT_CHARS.replace(/[-\\\]^]/g, '\\$&')}]+`, 'g'), (run) => {
    const plain = [...run].map((c) => UNSUP[c] ?? c).join('');
    return /^\d+$/.test(plain) ? `^${plain}` : `^(${plain})`;
  });
}

/** A question with every displayed string written with superscripts (the answer data is unchanged). */
export function supQuestion<Q extends { prompt: string; explanation: string; formula: string; solution: string[]; common_mistakes: string; type: string; data: any }>(q: Q): Q {
  const d = q.data ?? {};
  let data = d;
  if (q.type === 'multiple_choice' && Array.isArray(d.choices)) data = { ...d, choices: d.choices.map((c: string) => supify(c)) };
  if (q.type === 'modified_true_false' && d.underlined) data = { ...d, underlined: supify(d.underlined), correction: d.correction ? supify(d.correction) : d.correction };
  if (q.type === 'matching' && Array.isArray(d.left)) data = { ...d, left: d.left.map((x: string) => supify(x)), right: d.right.map((x: string) => supify(x)) };
  return {
    ...q, prompt: supify(q.prompt), explanation: supify(q.explanation), formula: supify(q.formula),
    common_mistakes: supify(q.common_mistakes), solution: (q.solution ?? []).map((s) => supify(s)), data,
  };
}

export function supItem<T extends { kind?: string; text: string; title?: string; steps?: string[]; rows?: string[][]; more?: string; note?: string }>(it: T): T {
  if (it.kind === 'code') return it;
  return {
    ...it, text: supify(it.text), title: it.title ? supify(it.title) : it.title, steps: it.steps?.map((s) => supify(s)),
    ...(it.rows ? { rows: it.rows.map((r) => r.map((c) => supify(c))) } : {}), ...(it.more ? { more: supify(it.more) } : {}), ...(it.note ? { note: supify(it.note) } : {}),
  };
}
