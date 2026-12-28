// Equations as readable text: LaTeX, Word/PowerPoint equations and web page MathML all become the same
// style the solvers use, e.g. "x² + 3x", "(a + b)/(2c)", "√(x + 1)".
import { toSub, toSuper } from './textKit';

const simple = (s: string) => /^[\p{L}\p{N}.²³⁰-⁹₀-₉′'°π∞Δ]+$/u.test(s) || /^\([^()]*\)$/.test(s) || /^[∛√]?[\p{L}]*\([^()]*\)$/u.test(s) || /^[√∛][\p{L}\p{N}]+$/u.test(s);
const wrap = (s: string) => (simple(s) ? s : `(${s})`);

/** A minus in front of the whole top needs no brackets: −1/x */
export const frac = (a: string, b: string) => `${/^[−-]/.test(a.trim()) && simple(a.trim().slice(1)) ? a.trim() : wrap(a.trim())}/${wrap(b.trim())}`;
export const sup = (a: string, b: string) => `${a.trim().length > 1 && !simple(a.trim()) ? `(${a.trim()})` : a.trim()}${toSuper(b)}`;
export const sub = (a: string, b: string) => `${a.trim()}${toSub(b)}`;
export const root = (x: string, n = '') => `${n.trim() ? (n.trim() === '3' ? '∛' : `${toSuper(n)}√`) : '√'}${simple(x.trim()) && x.trim().length <= 3 ? x.trim() : `(${x.trim()})`}`;

const GREEK: Record<string, string> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'ϑ', iota: 'ι', kappa: 'κ',
  lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', varrho: 'ρ', sigma: 'σ', varsigma: 'ς', tau: 'τ', upsilon: 'υ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Upsilon: 'Υ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
};
const SYMBOLS: Record<string, string> = {
  ...GREEK,
  times: '×', cdot: '·', div: '÷', pm: '±', mp: '∓', ast: '*', star: '⋆', circ: '°', bullet: '•', oplus: '⊕', otimes: '⊗',
  leq: '≤', le: '≤', geq: '≥', ge: '≥', neq: '≠', ne: '≠', approx: '≈', sim: '~', simeq: '≃', cong: '≅', equiv: '≡', propto: '∝', ll: '≪', gg: '≫',
  infty: '∞', partial: '∂', nabla: '∇', int: '∫', iint: '∬', iiint: '∭', oint: '∮', sum: '∑', prod: '∏', lim: 'lim', limsup: 'lim sup', liminf: 'lim inf',
  to: '→', rightarrow: '→', longrightarrow: '→', leftarrow: '←', gets: '←', leftrightarrow: '↔', Rightarrow: '⇒', implies: '⇒', Leftarrow: '⇐', Leftrightarrow: '⇔', iff: '⇔',
  mapsto: '↦', uparrow: '↑', downarrow: '↓', rightleftharpoons: '⇌', leftrightharpoons: '⇌',
  in: '∈', notin: '∉', ni: '∋', subset: '⊂', subseteq: '⊆', supset: '⊃', supseteq: '⊇', cup: '∪', cap: '∩', setminus: '∖', emptyset: '∅', varnothing: '∅',
  forall: '∀', exists: '∃', neg: '¬', lnot: '¬', land: '∧', wedge: '∧', lor: '∨', vee: '∨', therefore: '∴', because: '∵', perp: '⊥', parallel: '∥', angle: '∠', degree: '°', triangle: '△',
  ldots: '…', cdots: '…', dots: '…', vdots: '⋮', ddots: '⋱', prime: '′', hbar: 'ℏ', ell: 'ℓ', Re: 'Re', Im: 'Im', aleph: 'ℵ',
  mid: '|', vert: '|', lvert: '|', rvert: '|', Vert: '‖', lVert: '‖', rVert: '‖', langle: '⟨', rangle: '⟩', lfloor: '⌊', rfloor: '⌋', lceil: '⌈', rceil: '⌉', lbrace: '{', rbrace: '}',
  quad: '  ', qquad: '   ', colon: ':', backslash: '\\', checkmark: '✓',
};
const NAMED = new Set('sin cos tan sec csc cot arcsin arccos arctan sinh cosh tanh log ln lg exp det dim ker deg gcd lcm min max sup inf arg mod Pr'.split(' '));
const IGNORED = new Set('left right big Big bigg Bigg bigl bigr Bigl Bigr displaystyle textstyle scriptstyle limits nolimits nonumber notag hline hfill noindent centering tag label'.split(' '));

/** Reads one LaTeX group or token starting at i: "{ab}" → "ab", "\alpha" → "\alpha", "x" → "x". */
function group(s: string, i: number): [string, number] {
  while (s[i] === ' ') i++;
  if (s[i] === '{') {
    let depth = 0;
    for (let k = i; k < s.length; k++) {
      if (s[k] === '\\') { k++; continue; }
      if (s[k] === '{') depth++;
      else if (s[k] === '}' && --depth === 0) return [s.slice(i + 1, k), k + 1];
    }
    return [s.slice(i + 1), s.length];
  }
  if (s[i] === '\\') {
    const m = /^\\([a-zA-Z]+|.)/.exec(s.slice(i));
    if (!m) return ['', i + 1];
    let end = i + m[0].length;
    // a command with its own arguments: \frac{a}{b}, \sqrt{x}
    if (/^(frac|dfrac|tfrac|sqrt|text|mathrm|mathbf|vec|bar|hat|overline|binom)$/.test(m[1])) {
      const n = /frac|binom/.test(m[1]) ? 2 : 1;
      for (let a = 0; a < n; a++) { const [, e] = group(s, end); end = e; }
    }
    return [s.slice(i, end), end];
  }
  return [s[i] ?? '', i + 1];
}

/** LaTeX math to text: "\frac{x^2}{2}" → "x²/2". */
export function texToText(tex: string): string {
  // no formula is this long: a dollar sign or bracket that was never closed
  if (tex.length > 12_000) return tex.replace(/\\[a-zA-Z]+|[{}\\]/g, ' ').replace(/\s+/g, ' ').trim();
  let s = tex.replace(/(?<!\\)%.*$/gm, '').replace(/\s+/g, ' ');
  s = s.replace(/\\begin\{(array|tabular)\}\{[^}]*\}/g, '').replace(/\\(begin|end)\{[^}]*\}(\[[^\]]*\])?/g, ' ').replace(/\\\\(\[[^\]]*\])?/g, '; ').replace(/(?<!\\)&/g, ' ');
  let out = '';
  let i = 0;
  /** where the last item starts, so ^ and _ know what they belong to */
  let last = 0;
  const push = (t: string) => { last = out.length; out += t; };
  while (i < s.length) {
    const c = s[i];
    if (c === '\\') {
      const m = /^\\([a-zA-Z]+)\*?|^\\(.)/.exec(s.slice(i))!;
      if (!m) { i++; continue; }
      i += m[0].length;
      const cmd = m[1];
      if (!cmd) { // \, \; \{ \% …
        const ch = m[2];
        if (ch === ',' || ch === ';' || ch === ':' || ch === ' ' || ch === '!') out += ch === '!' ? '' : ' ';
        else push(ch === '|' ? '‖' : ch);
        continue;
      }
      if (/^[dtc]?frac$/.test(cmd)) {
        const [a, e1] = group(s, i); const [b, e2] = group(s, e1);
        i = e2; push(frac(texToText(a), texToText(b)));
      } else if (cmd === 'sqrt') {
        let n = '';
        while (s[i] === ' ') i++;
        if (s[i] === '[') { const k = s.indexOf(']', i); if (k > 0) { n = s.slice(i + 1, k); i = k + 1; } }
        const [a, e] = group(s, i); i = e; push(root(texToText(a), texToText(n)));
      } else if (cmd === 'binom' || cmd === 'dbinom') {
        const [a, e1] = group(s, i); const [b, e2] = group(s, e1);
        i = e2; push(`C(${texToText(a)}, ${texToText(b)})`);
      } else if (/^(text|textbf|textit|textrm|mathrm|mathbf|mathit|mathsf|mathcal|mathbb|operatorname|mbox|hbox|emph|underline|boxed|boldsymbol|bm|ce|pu|mathtt|textnormal|color)$/.test(cmd)) {
        const [a, e] = group(s, i); i = e;
        if (cmd === 'color') continue;
        push(/^(text|mbox|hbox|emph|textnormal)/.test(cmd) ? a : cmd === 'ce' ? chem(a) : texToText(a));
      } else if (/^(vec|bar|hat|tilde|overline|dot|ddot|widehat|overrightarrow|underbrace|overbrace|cancel|phantom)$/.test(cmd)) {
        const [a, e] = group(s, i); i = e;
        const t = texToText(a);
        const mark: Record<string, string> = { vec: '\u20D7', overrightarrow: '\u20D7', bar: '\u0304', overline: '\u0304', hat: '\u0302', widehat: '\u0302', tilde: '\u0303', dot: '\u0307', ddot: '\u0308' };
        push(cmd === 'phantom' ? '' : t.length === 1 && mark[cmd] ? (t + mark[cmd]).normalize('NFC') : t);
      } else if (/^(stackrel|overset|underset)$/.test(cmd)) {
        const [a, e1] = group(s, i); const [b, e2] = group(s, e1);
        i = e2; push(`${texToText(b)}(${texToText(a)})`);
      } else if (/^x(right|left)arrow$/.test(cmd)) {
        const [a, e] = group(s, i); i = e; push(`${cmd === 'xrightarrow' ? '→' : '←'}${a.trim() ? ` (${texToText(a)}) ` : ''}`);
      } else if (cmd === 'left' || cmd === 'right') {
        if (s[i] === '.') i++;
      } else if (IGNORED.has(cmd)) {
        if ((cmd === 'tag' || cmd === 'label') && s[i] === '{') i = group(s, i)[1];
      } else if (cmd === 'begin' || cmd === 'end') {
        i = group(s, i)[1];
      } else if (SYMBOLS[cmd] !== undefined) push(SYMBOLS[cmd]);
      else if (NAMED.has(cmd)) push(`${out && /[\p{L}\p{N})]$/u.test(out.slice(-2)) ? ' ' : ''}${cmd}`);
      else push(cmd.length > 1 && s[i] === '{' ? '' : cmd);
      continue;
    }
    if (c === '^' || c === '_') {
      const [a, e] = group(s, i + 1);
      i = e;
      const t = texToText(a);
      if (c === '^' && t === '°') { out += '°'; continue; }
      const base = out.slice(last);
      // limits of a sum or integral read better as words
      if (/^(lim|lim sup|lim inf)$/.test(base.trim()) && c === '_') { out += `(${t.replace(/\s+/g, '')}) `; continue; }
      if (c === '^' && /[)\]\p{L}\p{N}′]$/u.test(out.slice(-2))) out += toSuper(t);
      else if (c === '_') out += toSub(t);
      else out += toSuper(t);
      continue;
    }
    if (c === '{') { const [a, e] = group(s, i); i = e; push(texToText(a)); continue; }
    if (c === '}') { i++; continue; }
    if (c === '~') { out += ' '; i++; continue; }
    if (c === "'") { out += '′'; i++; continue; }
    if (c === ' ') { out += ' '; i++; continue; }
    push(c); i++;
  }
  return out.replace(/\s+/g, ' ').replace(/\s*([=<>≤≥≠≈→⇒⇔⇌≡])\s*/g, ' $1 ').replace(/\(\s+/g, '(').replace(/\s+([),;])/g, '$1')
    .replace(/\blim\(([^()]*)\)/g, (_m, x: string) => `lim(${x.replace(/\s/g, '')})`).trim();
}

/** Chemistry in LaTeX (\ce{H2SO4}): digits after a letter are subscripts, charges are raised. */
export function chem(s: string): string {
  return s.replace(/([A-Za-z)\]])(\d+)/g, (_m, a: string, d: string) => a + toSub(d)).replace(/\^\{?([\d]*[+-])\}?/g, (_m, c: string) => toSuper(c))
    .replace(/<=>/g, '⇌').replace(/->/g, '→').replace(/\s+/g, ' ').trim();
}

// ---------------- Word / PowerPoint equations (OMML) ----------------
const local = (n: Node) => (n as Element).localName ?? '';
const elements = (n: Element) => Array.from(n.children);
const child = (n: Element, name: string) => elements(n).find((e) => local(e) === name);
const val = (n: Element | undefined, name: string) => {
  const p = n && child(n, name);
  if (!p) return undefined;
  return p.getAttribute('m:val') ?? p.getAttribute('val') ?? p.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/math', 'val') ?? '';
};

export function ommlToText(el: Element): string {
  const all = (n: Element | undefined): string => (n ? elements(n).map(one).join('') : '');
  const one = (n: Element): string => {
    switch (local(n)) {
      case 't': return n.textContent ?? '';
      case 'r': return elements(n).filter((e) => local(e) === 't').map((e) => e.textContent ?? '').join('');
      case 'f': return frac(all(child(n, 'num')), all(child(n, 'den')));
      case 'sSup': return sup(all(child(n, 'e')), all(child(n, 'sup')));
      case 'sSub': return sub(all(child(n, 'e')), all(child(n, 'sub')));
      case 'sSubSup': return `${sub(all(child(n, 'e')), all(child(n, 'sub')))}${toSuper(all(child(n, 'sup')))}`;
      case 'sPre': return `${toSuper(all(child(n, 'sup')))}${toSub(all(child(n, 'sub')))}${all(child(n, 'e'))}`;
      case 'rad': return root(all(child(n, 'e')), all(child(n, 'deg')));
      case 'd': {
        const pr = child(n, 'dPr');
        const inside = elements(n).filter((e) => local(e) === 'e').map(all).join(val(pr, 'sepChr') || ', ');
        return `${val(pr, 'begChr') ?? '('}${inside}${val(pr, 'endChr') ?? ')'}`;
      }
      case 'nary': {
        const c = val(child(n, 'naryPr'), 'chr') || '∫';
        const lo = all(child(n, 'sub')), hi = all(child(n, 'sup'));
        const range = lo && hi ? ` from ${lo} to ${hi} of ` : lo ? ` over ${lo} of ` : ' ';
        return `${c}${range}${all(child(n, 'e'))}`;
      }
      case 'func': return `${all(child(n, 'fName'))} ${all(child(n, 'e'))}`.replace(/\s+\(/, '(');
      case 'limLow': return `${all(child(n, 'e'))}(${all(child(n, 'lim')).replace(/\s+/g, '')}) `;
      case 'limUpp': return `${all(child(n, 'e'))}${toSuper(all(child(n, 'lim')))}`;
      case 'acc': case 'bar': case 'box': case 'borderBox': case 'groupChr': case 'phant': return all(child(n, 'e'));
      case 'm': return `[${elements(n).filter((e) => local(e) === 'mr').map((r) => elements(r).map(all).join(', ')).join('; ')}]`;
      case 'eqArr': return elements(n).filter((e) => local(e) === 'e').map(all).join('; ');
      case 'rPr': case 'ctrlPr': case 'fPr': case 'radPr': case 'dPr': case 'naryPr': case 'sSupPr': case 'sSubPr': case 'funcPr': return '';
      default: return all(n);
    }
  };
  return one(el).replace(/\s+/g, ' ').trim();
}

// ---------------- MathML (web pages, e-books) ----------------
export function mathmlToText(el: Element): string {
  const tex = Array.from(el.querySelectorAll('annotation')).find((a) => /tex/i.test(a.getAttribute('encoding') ?? ''));
  if (tex?.textContent) return texToText(tex.textContent);
  const alt = el.getAttribute('alttext');
  if (alt) return texToText(alt);
  const all = (n: Element): string => elements(n).map(one).join('');
  const one = (n: Element): string => {
    const k = elements(n);
    switch (local(n).toLowerCase()) {
      case 'mfrac': return k.length >= 2 ? frac(one(k[0]), one(k[1])) : all(n);
      case 'msup': return k.length >= 2 ? sup(one(k[0]), one(k[1])) : all(n);
      case 'msub': return k.length >= 2 ? sub(one(k[0]), one(k[1])) : all(n);
      case 'msubsup': return k.length >= 3 ? `${sub(one(k[0]), one(k[1]))}${toSuper(one(k[2]))}` : all(n);
      case 'munderover': return k.length >= 3 ? `${one(k[0])} from ${one(k[1])} to ${one(k[2])} of ` : all(n);
      case 'munder': return k.length >= 2 ? `${one(k[0])}(${one(k[1])})` : all(n);
      case 'mover': return k.length ? one(k[0]) : '';
      case 'msqrt': return root(all(n));
      case 'mroot': return k.length >= 2 ? root(one(k[0]), one(k[1])) : all(n);
      case 'mtable': return `[${k.map((r) => elements(r).map(all).join(', ')).join('; ')}]`;
      case 'mfenced': return `${n.getAttribute('open') ?? '('}${k.map(one).join(', ')}${n.getAttribute('close') ?? ')'}`;
      case 'mo': { const t = (n.textContent ?? '').trim(); return /^[=+\-−<>≤≥≈≠→±×]$/.test(t) ? ` ${t} ` : t === '\u2062' || t === '\u2061' ? '' : t; }
      case 'mspace': return ' ';
      case 'annotation': case 'annotation-xml': return '';
      default: return k.length ? all(n) : (n.textContent ?? '').trim();
    }
  };
  return one(el).replace(/\s+/g, ' ').trim();
}
