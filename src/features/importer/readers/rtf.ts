// Rich text (.rtf) files: WordPad, old Word exports, notes apps.
import type { ParsedDoc } from '../types';
import { clean, letterCount, toSub, toSuper } from '../textKit';
import { parasToUnits, type Para } from '../structure';

interface State { bold: boolean; lined?: boolean; lit?: boolean; color?: number; size: number; pos: '' | 'super' | 'sub'; skip: boolean; uc: number; hidden: boolean; font: number }

/** Groups that hold settings and pictures instead of text. */
const SKIP = new Set((
  'fonttbl colortbl stylesheet info pict object objdata header headerl headerr headerf footer footerl footerr footerf generator listtable listoverridetable rsidtbl themedata colorschememapping '
  + 'latentstyles datastore xmlnstbl filetbl revtbl mmathPr pgdsctbl fldinst bkmkstart bkmkend nonshppict shpinst datafield template operator author company title subject keywords comment doccomm footnote annotation atnid atnauthor panose falt'
).split(' '));

const CHARSETS: Record<number, string> = { 0: 'windows-1252', 128: 'shift_jis', 129: 'euc-kr', 134: 'gbk', 136: 'big5', 161: 'windows-1253', 162: 'windows-1254', 163: 'windows-1258', 177: 'windows-1255', 178: 'windows-1256', 186: 'windows-1257', 204: 'windows-1251', 222: 'windows-874', 238: 'windows-1250' };

export function readRtf(bytes: Uint8Array): ParsedDoc {
  // RTF is written in plain ASCII; other characters are escaped
  let src = '';
  for (let i = 0; i < bytes.length; i += 32768) src += String.fromCharCode(...bytes.subarray(i, i + 32768));
  const page = src.match(/\\ansicpg(\d+)/)?.[1] ?? '1252';
  const decoders = new Map<string, TextDecoder>();
  const decoder = (enc: string) => { if (!decoders.has(enc)) { try { decoders.set(enc, new TextDecoder(enc)); } catch { decoders.set(enc, new TextDecoder('windows-1252')); } } return decoders.get(enc)!; };
  const base = page === '932' ? 'shift_jis' : page === '936' ? 'gbk' : page === '950' ? 'big5' : page === '949' ? 'euc-kr' : page === '65001' ? 'utf-8' : `windows-${page}`;
  const fonts = new Map<number, string>();
  for (const m of src.slice(0, 200_000).matchAll(/\\f(\d+)(?:\\[a-z]+-?\d*)*?\\fcharset(\d+)/g)) fonts.set(Number(m[1]), CHARSETS[Number(m[2])] ?? base);
  // which paragraph styles are headings ("heading 1" in the style list)
  const heads = new Map<number, number>();
  const sheet = src.match(/\{\\stylesheet([\s\S]*?)\}\}/)?.[1] ?? '';
  for (const m of sheet.matchAll(/\\s(\d+)[^{}]*?(?:\s|\})(heading|title)\s*(\d)?[^;{}]*;/gi)) heads.set(Number(m[1]), m[3] ? Number(m[3]) : 1);

  const paras: Para[] = [];
  let st: State = { bold: false, size: 24, pos: '', skip: false, uc: 1, hidden: false, font: 0 };
  const stack: State[] = [];
  let text = '', keys: string[] = [], under: string[] = [], bold = 0, hot = 0, chars = 0, size = 0;
  // where the last bold and the last underlined words end: what follows directly belongs to them
  let keyEnd = -1, underEnd = -1;
  // the colours of the file: 1-based, black and white are not colours here
  const colours = (src.match(/\{\\colortbl([^{}]*)\}/)?.[1] ?? '').split(';').map((c) => { const v = [...c.matchAll(/\\(?:red|green|blue)(\d+)/g)].map((m) => Number(m[1])); return v.length === 3 && !(Math.max(...v) < 60) && !(Math.min(...v) > 240); });
  let level: number | undefined, unit = 1, inTable = false;
  let row: string[] = [], rows: string[][] = [];
  let list = false, mark = '';
  let pending: number[] = [];

  const add = (t: string) => {
    if (st.skip || st.hidden || !t) return;
    if (st.pos === 'super') t = toSuper(t); else if (st.pos === 'sub') t = toSub(t);
    const letters = letterCount(t);
    chars += letters; if (st.bold) bold += letters;
    if (st.lined || st.lit || colours[st.color ?? 0]) hot += letters;
    if (st.lined && t.trim()) { under.push(under.length && underEnd === text.length ? under.pop()! + t : t); underEnd = text.length + t.length; }
    size = Math.max(size, st.size);
    if (st.bold && t.trim()) { keys.push(keys.length && keyEnd === text.length ? keys.pop()! + t : t); keyEnd = text.length + t.length; }
    text += t;
  };
  const flushBytes = () => { if (pending.length) { const b = Uint8Array.from(pending); pending = []; add(decoder(fonts.get(st.font) ?? base).decode(b)); } };
  const endTable = () => { if (rows.length) { paras.push({ text: '', block: { t: 'table', rows }, unit }); rows = []; } };
  const endPara = () => {
    flushBytes();
    const whole = chars > 0 && bold >= chars * 0.95;
    if (inTable) { if (text.trim()) text += ' / '; return; }
    endTable();
    for (const line of text.split('\n')) {
      const t = clean(line);
      const all = chars > 0 && hot >= chars * 0.95;
      if (t) paras.push({ text: t, bold: whole, ...(all ? { hot: true } : { under: under.map(clean).filter((k) => letterCount(k) > 1 && t.includes(k)) }), size, level, keys: whole ? [] : keys.map((k) => clean(k).replace(/[:;,.]+$/, '')).filter((k) => k.length > 2 && k.length < 60 && t.includes(k)), list: list ? { depth: 0, ...(mark ? { num: true, mark } : {}) } : undefined, unit });
    }
    text = ''; keys = []; under = []; bold = 0; hot = 0; chars = 0; size = 0; mark = '';
  };

  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === '{') { flushBytes(); stack.push({ ...st }); i++; continue; }
    if (c === '}') { flushBytes(); st = stack.pop() ?? st; i++; continue; }
    if (c === '\r' || c === '\n') { i++; continue; }
    if (c !== '\\') { if (pending.length) flushBytes(); let j = i + 1; while (j < src.length && !/[\\{}\r\n]/.test(src[j])) j++; add(src.slice(i, j)); i = j; continue; }
    const m = /^\\([a-zA-Z]+)(-?\d+)? ?/.exec(src.slice(i, i + 48));
    if (!m) {
      const ch = src[i + 1];
      if (ch === "'") { pending.push(parseInt(src.slice(i + 2, i + 4), 16) || 63); i += 4; if (st.skip || st.hidden) pending = []; continue; }
      flushBytes();
      if (ch === '*') { st.skip = true; i += 2; continue; }
      if (ch === '~') add(' '); else if (ch === '_') add('-'); else if (ch === '\\' || ch === '{' || ch === '}') add(ch); else if (ch === '\n' || ch === '\r') endPara();
      i += 2;
      continue;
    }
    flushBytes();
    i += m[0].length;
    const w = m[1], n = m[2] === undefined ? null : Number(m[2]);
    if (w === 'listtext' || w === 'pntext') {
      // the bullet or number a list item starts with, written out for old programs
      const shown = src.slice(i, i + 400).split('}')[0].replace(/\\'[0-9a-f]{2}/gi, '•').replace(/\\[a-z]+-?\d* ?/gi, '').trim();
      if (!st.skip) { list = true; mark = /^\(?[\da-z]{1,5}[.)]$/i.test(shown) ? shown : ''; }
      st.skip = true; continue;
    }
    if (st.skip && w !== 'bin' && w !== 'u') continue; // settings inside hidden parts are not ours
    if (SKIP.has(w)) { st.skip = true; continue; }
    switch (w) {
      case 'par': case 'sect': if (!st.skip) endPara(); break;
      case 'line': add('\n'); break;
      case 'page': if (!st.skip) { if (text.trim()) endPara(); unit++; } break;
      case 'tab': add(' '); break;
      case 'pard': level = undefined; inTable = false; list = false; break;
      case 'ul': case 'uld': case 'uldb': case 'ulw': st.lined = n !== 0; break;
      case 'ulnone': st.lined = false; break;
      case 'cf': st.color = n ?? 0; break;
      case 'highlight': case 'cb': case 'chcbpat': st.lit = !!n && w === 'highlight'; break;
      case 'plain': st.bold = false; st.lined = false; st.lit = false; st.color = 0; st.pos = ''; st.size = 24; st.hidden = false; break;
      case 's': if (n !== null && heads.has(n)) level = heads.get(n); break;
      case 'outlinelevel': if (n !== null && n < 9) level = n + 1; break;
      case 'b': st.bold = n !== 0; break;
      case 'fs': if (n) st.size = n; break;
      case 'f': if (n !== null) st.font = n; break;
      case 'super': st.pos = n === 0 ? '' : 'super'; break;
      case 'sub': st.pos = n === 0 ? '' : 'sub'; break;
      case 'up': st.pos = n ? 'super' : ''; break;
      case 'dn': st.pos = n ? 'sub' : ''; break;
      case 'nosupersub': st.pos = ''; break;
      case 'v': st.hidden = n !== 0; break;
      case 'intbl': inTable = true; break;
      case 'ls': if (n) list = true; break;
      case 'cell': case 'nestcell': row.push(clean(text.replace(/\s*\/\s*$/, ''))); text = ''; keys = []; under = []; bold = 0; hot = 0; chars = 0; size = 0; break;
      case 'row': case 'nestrow': if (row.some(Boolean)) rows.push(row); row = []; inTable = false; break;
      case 'uc': if (n !== null) st.uc = n; break;
      case 'u': {
        if (n === null) break;
        add(String.fromCharCode(n < 0 ? n + 65536 : n));
        // the plain-text stand-in that follows is for old programs
        let left = st.uc;
        while (left > 0 && i < src.length) {
          if (src[i] === '\\' && src[i + 1] === "'") i += 4; else if (src[i] === '\\' || src[i] === '{' || src[i] === '}') break; else i++;
          left--;
        }
        break;
      }
      case 'emdash': add('—'); break;
      case 'endash': add('–'); break;
      case 'bullet': add('•'); break;
      case 'lquote': add('‘'); break;
      case 'rquote': add('’'); break;
      case 'ldblquote': add('“'); break;
      case 'rdblquote': add('”'); break;
      case 'bin': if (n) i += n; break;
    }
  }
  endPara();
  endTable();
  const units = parasToUnits(paras);
  return { title: null, unitName: units.size > 1 ? 'page' : 'section', units: [...units.entries()].sort((a, b) => a[0] - b[0]).map(([k, blocks]) => ({ n: k, blocks })), warnings: [] };
}
