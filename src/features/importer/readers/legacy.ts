// Old Word (.doc) and PowerPoint (.ppt) files from Office 97–2003. Both keep their text in binary
// records inside an OLE container; only the parts that matter for studying are read.
import type { Block, ParsedDoc } from '../types';
import { CannotRead } from '../types';
import { clean, letterCount, toSub, toSuper } from '../textKit';
import { parasToUnits, type Para } from '../structure';
import { openOle } from '../ole';

const u16 = (b: Uint8Array, i: number) => (b[i] ?? 0) | ((b[i + 1] ?? 0) << 8);
const u32 = (b: Uint8Array, i: number) => (u16(b, i) | (u16(b, i + 2) << 16)) >>> 0;
const utf16 = new TextDecoder('utf-16le');
const cp1252 = new TextDecoder('windows-1252');

// ==================================================================== Word 97–2003
interface Piece { cp: number; end: number; fc: number; wide: boolean }

/** One formatting run list (paragraphs or characters) stored in 512-byte pages. */
function runsOf(doc: Uint8Array, table: Uint8Array, fc: number, len: number, para: boolean): { from: number; to: number; istd: number; props: Uint8Array }[] {
  const out: { from: number; to: number; istd: number; props: Uint8Array }[] = [];
  const n = Math.floor((len - 4) / 8);
  for (let i = 0; i < n; i++) {
    const page = (u32(table, fc + (n + 1) * 4 + i * 4) & 0x3fffff) * 512;
    if (page + 512 > doc.length) continue;
    const count = doc[page + 511];
    for (let k = 0; k < count; k++) {
      const from = u32(doc, page + k * 4), to = u32(doc, page + (k + 1) * 4);
      const slot = page + (count + 1) * 4 + k * (para ? 13 : 1);
      const off = doc[slot] * 2;
      let istd = 0;
      let props = new Uint8Array();
      if (off) {
        let p = page + off;
        if (para) {
          let size = doc[p++];
          if (size) size = size * 2 - 1; else size = doc[p++] * 2;
          istd = u16(doc, p);
          props = doc.slice(p + 2, p + size);
        } else { const size = doc[p]; props = doc.slice(p + 1, p + 1 + size); }
      }
      out.push({ from, to, istd, props });
    }
  }
  return out.sort((a, b) => a.from - b.from);
}

/** Formatting commands: code → value. */
function sprms(p: Uint8Array): Map<number, number> {
  const out = new Map<number, number>();
  let i = 0;
  while (i + 2 <= p.length) {
    const op = u16(p, i); i += 2;
    const kind = op >> 13;
    const size = kind <= 1 ? 1 : kind === 2 || kind === 4 || kind === 5 ? 2 : kind === 3 ? 4 : kind === 7 ? 3 : op === 0xd608 ? u16(p, i) + 1 : (p[i] ?? 0) + 1;
    out.set(op, kind === 6 ? 1 : size === 1 ? p[i] : size === 4 ? u32(p, i) : u16(p, i));
    i += size;
  }
  return out;
}

const findRun = <T extends { from: number; to: number }>(runs: T[], fc: number): T | undefined => {
  let lo = 0, hi = runs.length - 1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (fc < runs[m].from) hi = m - 1; else if (fc >= runs[m].to) lo = m + 1; else return runs[m]; }
  return undefined;
};

export async function readDoc(bytes: Uint8Array): Promise<ParsedDoc> {
  const ole = openOle(bytes);
  const doc = ole.stream('WordDocument');
  if (!doc || doc.length < 0x200) throw new CannotRead('This Word file is damaged: its text is missing.', 'damaged');
  const flags = u16(doc, 0x0a);
  if (flags & 0x0100) throw new CannotRead('This Word file is locked with a password. Open it in Word, save a copy without the password, then import that copy.', 'locked');
  const version = u16(doc, 2);
  const pieces: Piece[] = [];
  let paraRuns: ReturnType<typeof runsOf> = [], charRuns: ReturnType<typeof runsOf> = [];
  let total: number;

  if (version >= 193) {
    const table = ole.stream(flags & 0x0200 ? '1Table' : '0Table');
    if (!table) throw new CannotRead('This Word file is damaged: part of it is missing.', 'damaged');
    total = u32(doc, 0x4c);
    let p = u32(doc, 0x1a2);
    const end = p + u32(doc, 0x1a6);
    while (p < end && table[p] === 1) p += 3 + u16(table, p + 1);
    if (table[p] === 2) {
      const size = u32(table, p + 1);
      const at = p + 5;
      const n = Math.floor((size - 4) / 12);
      for (let i = 0; i < n; i++) {
        const raw = u32(table, at + (n + 1) * 4 + i * 8 + 2);
        const narrow = (raw & 0x40000000) !== 0;
        pieces.push({ cp: u32(table, at + i * 4), end: u32(table, at + (i + 1) * 4), fc: narrow ? (raw & 0x3fffffff) >>> 1 : raw & 0x3fffffff, wide: !narrow });
      }
    }
    try {
      charRuns = runsOf(doc, table, u32(doc, 0xfa), u32(doc, 0xfe), false);
      paraRuns = runsOf(doc, table, u32(doc, 0x102), u32(doc, 0x106), true);
    } catch { /* formatting is optional */ }
  } else {
    // Word 6 and 95 keep the text in one plain piece
    total = u32(doc, 0x34);
    pieces.push({ cp: 0, end: total, fc: u32(doc, 0x18), wide: false });
  }
  if (!pieces.length || !total) throw new CannotRead('This Word file has no readable text.', 'empty');

  const paras: Para[] = [];
  let text = '', keys: string[] = [], bold = 0, chars = 0, size = 0;
  let unit = 1, paged = false;
  let row: string[] = [], rows: string[][] = [];
  /** field codes: 1 = inside the instruction (hidden), 2 = inside the shown result */
  const fields: { state: 1 | 2; code: string; toc: boolean }[] = [];
  let cache: { from: number; to: number; bold: boolean; pos: number; size: number; hidden: boolean } | null = null;

  const look = (fc: number) => {
    if (cache && fc >= cache.from && fc < cache.to) return cache;
    const r = findRun(charRuns, fc);
    const s = r ? sprms(r.props) : new Map<number, number>();
    const b = s.get(0x0835);
    cache = { from: r?.from ?? fc, to: r?.to ?? fc + 1, bold: b === 1 || b === 0x81, pos: s.get(0x2a48) ?? 0, size: s.get(0x4a43) ?? 0, hidden: s.get(0x083c) === 1 };
    return cache;
  };
  const endTable = () => { if (rows.length) { paras.push({ text: '', block: { t: 'table', rows }, unit }); rows = []; } };
  const reset = () => { text = ''; keys = []; bold = 0; chars = 0; size = 0; };
  const endPara = (fc: number) => {
    endTable();
    const pr = findRun(paraRuns, fc);
    const level = pr && pr.istd >= 1 && pr.istd <= 9 ? pr.istd : undefined;
    const s = pr ? sprms(pr.props) : undefined;
    const inList = !!s && (s.get(0x460b) ?? 0) > 0;
    const whole = chars > 0 && bold >= chars * 0.95;
    text.split('\n').map(clean).filter(Boolean).forEach((t, i) => paras.push({
      text: t, level: i === 0 ? level : undefined, bold: whole, size: size || undefined,
      keys: whole ? [] : keys.map((k) => clean(k).replace(/[:;,.]+$/, '')).filter((k) => k.length > 2 && k.length < 60 && t.includes(k)),
      list: inList && !level ? { depth: s!.get(0x260a) ?? 0 } : undefined, unit,
    }));
    reset();
  };

  let last = 0;
  for (const pc of pieces) {
    const n = Math.min(pc.end, total) - pc.cp;
    if (n <= 0) continue;
    const raw = pc.wide ? utf16.decode(doc.subarray(pc.fc, pc.fc + n * 2)) : cp1252.decode(doc.subarray(pc.fc, pc.fc + n));
    for (let i = 0; i < raw.length; i++) {
      const c = raw.charCodeAt(i);
      const fc = pc.fc + i * (pc.wide ? 2 : 1);
      last = fc;
      const f = fields[fields.length - 1];
      if (c === 0x13) { fields.push({ state: 1, code: '', toc: false }); continue; }
      if (c === 0x14) { if (f) { f.state = 2; f.toc = /^\s*(TOC|PAGE|INDEX)\b/i.test(f.code); } continue; }
      if (c === 0x15) { fields.pop(); continue; }
      if (f && f.state === 1) { f.code += raw[i]; continue; }
      if (fields.some((x) => x.toc)) continue;
      if (c === 0x0d) { endPara(fc); continue; }
      if (c === 0x07) {
        const t = clean(text.replace(/\n/g, ' / '));
        const next = raw.charCodeAt(i + 1);
        if (!t && row.length && next !== 0x07) { if (row.some(Boolean)) rows.push(row); row = []; } else row.push(t);
        reset();
        continue;
      }
      if (c === 0x0c) { if (text.trim()) endPara(fc); unit++; paged = true; continue; }
      if (c === 0x0b) { text += '\n'; continue; }
      if (c < 0x20 && c !== 9) { if (c === 0x1e) text += '-'; continue; }
      const st = look(fc);
      if (st.hidden) continue;
      let ch = c === 9 ? ' ' : raw[i];
      if (st.pos === 1) ch = toSuper(ch); else if (st.pos === 2) ch = toSub(ch);
      if (letterCount(ch)) { chars++; if (st.bold) bold++; }
      if (st.size) size = Math.max(size, st.size);
      if (st.bold) keys.push(keys.length && text.endsWith(keys[keys.length - 1]) ? keys.pop()! + ch : ch);
      text += ch;
    }
  }
  endPara(last);
  endTable();
  const units = parasToUnits(paras);
  if (!units.size) throw new CannotRead('This Word file has no readable text.', 'empty');
  return { title: null, unitName: paged ? 'page' : 'section', units: [...units.entries()].sort((a, b) => a[0] - b[0]).map(([n, blocks]) => ({ n, blocks })), warnings: [] };
}

// ==================================================================== PowerPoint 97–2003
interface Rec { type: number; inst: number; box: boolean; at: number; len: number }

function* records(b: Uint8Array, from: number, to: number): Generator<Rec> {
  let p = from;
  while (p + 8 <= to) {
    const h = u16(b, p);
    const len = u32(b, p + 4);
    if (p + 8 + len > to + 8) return;
    yield { type: u16(b, p + 2), inst: h >> 4, box: (h & 15) === 15, at: p + 8, len };
    p += 8 + len;
  }
}
const inside = (b: Uint8Array, r: Rec) => records(b, r.at, r.at + r.len);

interface Txt { kind: number; text: string; rows?: string[][] }

/** Text atoms directly inside a record: a type marker followed by the characters. */
function textsIn(b: Uint8Array, r: Rec, outline: Txt[]): Txt[] {
  const out: Txt[] = [];
  let kind = 4;
  for (const c of inside(b, r)) {
    if (c.type === 0x0f9f) kind = u32(b, c.at);
    else if (c.type === 0x0fa0) out.push({ kind, text: utf16.decode(b.subarray(c.at, c.at + c.len)) });
    else if (c.type === 0x0fa8) out.push({ kind, text: cp1252.decode(b.subarray(c.at, c.at + c.len)) });
    else if (c.type === 0x0f9e) { const t = outline[u32(b, c.at)]; if (t) out.push(t); }
  }
  return out;
}

const i32 = (b: Uint8Array, i: number) => u32(b, i) | 0;

/** A table is a group of text boxes that stand in rows and columns. */
function gridIn(b: Uint8Array, group: Rec, outline: Txt[]): string[][] | null {
  const cells: { x: number; y: number; text: string }[] = [];
  let groups = 0;
  for (const sp of inside(b, group)) {
    if (sp.type === 0xf003) groups++;
    if (sp.type !== 0xf004) continue;
    let x = 0, y = 0, placed = false, text = '';
    for (const c of inside(b, sp)) {
      if (c.type === 0xf00f && c.len >= 16) { x = i32(b, c.at); y = i32(b, c.at + 4); placed = true; } else if (c.type === 0xf00d) text = textsIn(b, c, outline).map((t) => clean(t.text.replace(/[\r\v]/g, ' '))).join(' ').trim();
    }
    if (placed && text) cells.push({ x, y, text });
  }
  const xs = [...new Set(cells.map((c) => c.x))].sort((p, q) => p - q), ys = [...new Set(cells.map((c) => c.y))].sort((p, q) => p - q);
  if (groups || cells.length < 4 || xs.length < 2 || ys.length < 2 || cells.length < xs.length * ys.length * 0.6) return null;
  return ys.map((y) => xs.map((x) => cells.find((c) => c.x === x && c.y === y)?.text ?? ''));
}

/** Every text box of a slide drawing, in the order the shapes were added. */
function drawingTexts(b: Uint8Array, r: Rec, outline: Txt[], out: Txt[]) {
  if (r.type === 0xf003) { const rows = gridIn(b, r, outline); if (rows) { out.push({ kind: 4, text: '', rows }); return; } }
  for (const c of inside(b, r)) {
    if (c.type === 0xf00d) out.push(...textsIn(b, c, outline));
    else if (c.box) drawingTexts(b, c, outline, out);
  }
}

export async function readPpt(bytes: Uint8Array): Promise<ParsedDoc> {
  const ole = openOle(bytes);
  const b = ole.stream('PowerPoint Document');
  const user = ole.stream('Current User');
  if (!b) throw new CannotRead('This PowerPoint file is damaged: its slides are missing.', 'damaged');
  if (user && u32(user, 12) === 0xf3d1c4df) throw new CannotRead('This PowerPoint file is locked with a password. Save a copy without the password, then import that copy.', 'locked');

  // where each slide is stored: the newest save wins
  const where = new Map<number, number>();
  let docId = 0;
  let edit = user ? u32(user, 16) : 0;
  let guard = 0;
  while (edit && edit + 28 < b.length && guard++ < 200) {
    if (u16(b, edit + 2) !== 0x0ff5) break;
    const dir = u32(b, edit + 20);
    if (!docId) docId = u32(b, edit + 24);
    if (u16(b, dir + 2) === 0x1772) {
      const end = dir + 8 + u32(b, dir + 4);
      let p = dir + 8;
      while (p + 4 <= end) {
        const head = u32(b, p); p += 4;
        const first = head & 0xfffff, count = head >>> 20;
        for (let i = 0; i < count && p + 4 <= end; i++, p += 4) if (!where.has(first + i)) where.set(first + i, u32(b, p));
      }
    }
    edit = u32(b, edit + 16);
  }
  const recAt = (o: number): Rec | null => (o + 8 <= b.length ? { type: u16(b, o + 2), inst: u16(b, o) >> 4, box: (b[o] & 15) === 15, at: o + 8, len: u32(b, o + 4) } : null);

  const slides: { ref: number; id: number; texts: Txt[] }[] = [];
  const notes: { ref: number }[] = [];
  const docRec = where.has(docId) ? recAt(where.get(docId)!) : null;
  const root = docRec && docRec.type === 1000 ? docRec : [...records(b, 0, b.length)].reverse().find((r) => r.type === 1000) ?? null;
  if (root) {
    for (const r of inside(b, root)) {
      if (r.type !== 0x0ff0) continue;
      let kind = 4;
      for (const c of inside(b, r)) {
        if (c.type === 0x03f3) { if (r.inst === 0) slides.push({ ref: u32(b, c.at), id: u32(b, c.at + 12), texts: [] }); else if (r.inst === 2) notes.push({ ref: u32(b, c.at) }); kind = 4; continue; }
        const s = r.inst === 0 ? slides[slides.length - 1] : undefined;
        if (!s) continue;
        if (c.type === 0x0f9f) kind = u32(b, c.at);
        else if (c.type === 0x0fa0) s.texts.push({ kind, text: utf16.decode(b.subarray(c.at, c.at + c.len)) });
        else if (c.type === 0x0fa8) s.texts.push({ kind, text: cp1252.decode(b.subarray(c.at, c.at + c.len)) });
      }
    }
  }
  const noteOf = new Map<number, string[]>();
  for (const nt of notes) {
    const r = where.has(nt.ref) ? recAt(where.get(nt.ref)!) : null;
    if (!r || r.type !== 1008) continue;
    let slideId = 0;
    const found: Txt[] = [];
    for (const c of inside(b, r)) { if (c.type === 1009) slideId = u32(b, c.at); else if (c.type === 1036) drawingTexts(b, c, [], found); }
    const lines = found.filter((t) => t.kind === 2).flatMap((t) => t.text.split(/[\r\v]/)).map(clean).filter((t) => letterCount(t) > 3);
    if (lines.length) noteOf.set(slideId, lines);
  }

  const build = (texts: Txt[], i: number, extra: string[]): { n: number; blocks: Block[] } => {
    const blocks: Block[] = [];
    let title = '';
    for (const t of texts) {
      if (t.rows) { blocks.push({ t: 'table', rows: t.rows }); continue; }
      if (t.kind === 0 || t.kind === 6) { const x = clean(t.text.replace(/[\r\v]/g, ' ')); if (x && !title) { title = x; continue; } }
      for (const raw of t.text.split(/[\r\v]/)) {
        const x = clean(raw);
        if (!x || /^\*$/.test(x)) continue; // "*" stands for the slide number
        blocks.push(t.kind === 1 || t.kind === 7 || t.kind === 8 ? { t: 'li', text: x, depth: 0 } : { t: 'p', text: x });
      }
    }
    for (const x of extra) blocks.push({ t: 'p', text: x });
    if (title) blocks.unshift({ t: 'h', level: i === 0 ? 1 : 2, text: title });
    return { n: i + 1, blocks };
  };

  let units = slides.map((s, i) => {
    const r = where.has(s.ref) ? recAt(where.get(s.ref)!) : null;
    const texts: Txt[] = [];
    if (r && r.type === 1006) for (const c of inside(b, r)) if (c.type === 1036) drawingTexts(b, c, s.texts, texts);
    // text that only exists in the outline
    for (const t of s.texts) if (!texts.some((x) => x.text === t.text)) texts.unshift(t);
    return build(texts, i, noteOf.get(s.id) ?? []);
  });
  if (!units.length) {
    // a damaged index: read every slide record in the file instead
    let i = 0;
    for (const r of records(b, 0, b.length)) { if (r.type !== 1006) continue; const texts: Txt[] = []; for (const c of inside(b, r)) if (c.type === 1036) drawingTexts(b, c, [], texts); units.push(build(texts, i++, [])); }
  }
  units = units.filter((u) => u.blocks.length);
  if (!units.length) throw new CannotRead('No text was found in this PowerPoint file. If its slides are pictures, save it as PDF and import that.', 'empty');
  const first = units[0].blocks[0];
  return { title: first?.t === 'h' ? first.text : null, unitName: 'slide', deck: true, units, warnings: [] };
}
