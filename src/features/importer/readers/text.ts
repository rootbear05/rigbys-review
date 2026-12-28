// Plain text, Markdown, LaTeX, subtitles, source code, JSON, notebooks and XML.
import type { Block, Card, FoundQuestion, ParsedDoc, Unit } from '../types';
import { CannotRead } from '../types';
import { BULLET, NUMBERED, clean, cleanLines, decodeText, dropBetween, equationLine, joinWrapped, letterCount, pieces, stripBullet, toSub, toSuper, wordCount } from '../textKit';
import { NAMED_HEAD, cutBlocks, listMark, titleLike } from '../structure';
import { LABEL_LINE, keyLine, noBlank, partOf, starred, startsExamLine, tightChoice } from '../exam';
import { texToText } from '../mathText';
import { MAX_ROWS, fromParts, tooLong, understandTable } from './sheet';

const textOf = (b: Block) => (b.t === 'pic' ? '' : 'text' in b ? b.text : b.rows.map((r) => r.join(' ')).join(' '));

/** Long files without pages are cut into parts: at their main headings, or every few screens of text. */
export function splitUnits(all: Block[]): Unit[] {
  const { blocks } = cutBlocks(all);
  const counts = new Map<number, number>();
  for (const b of blocks) if (b.t === 'h') counts.set(b.level, (counts.get(b.level) ?? 0) + 1);
  const level = [...counts.keys()].sort((a, b) => a - b).find((l) => counts.get(l)! >= 2) ?? null;
  const units: Unit[] = [];
  let cur: Unit = { n: 1, blocks: [] };
  let size = 0;
  const push = () => { if (cur.blocks.length) units.push(cur); cur = { n: units.length + 1, blocks: [] }; size = 0; };
  for (const b of blocks) {
    if (b.t === 'h' && level !== null && b.level <= level && cur.blocks.some((x) => x.t !== 'h')) push();
    if (level === null && size > 3200 && b.t !== 'li') push();
    if (b.t === 'h' && !cur.label && !cur.blocks.length) cur.label = b.text;
    cur.blocks.push(b);
    size += textOf(b).length;
  }
  push();
  return units.length ? units : [{ n: 1, blocks }];
}

// ==================================================================== plain text
/** Columns typed with spaces: two or more lines whose parts stand under each other. */
function spacedTable(lines: string[], from: number): { rows: string[][] | null; next: number } {
  const none = (next = from + 1) => ({ rows: null, next });
  type Cell = { x: number; text: string };
  const cells = (l: string): Cell[] => {
    const out: Cell[] = [];
    for (const m of l.replace(/\t/g, '    ').matchAll(/\S+(?: {1,2}\S+)*/g)) {
      const last = out.at(-1);
      // "1.    What is …": the number belongs to the text after it
      if (last && /^(?:_{2,}\s*)?\(?(?:\d{1,3}|[a-zA-Z])[.)]$/.test(last.text)) last.text = `${last.text} ${clean(m[0])}`;
      else if (last && /^_{2,}$/.test(last.text)) last.text = `${last.text} ${clean(m[0])}`;
      else out.push({ x: m.index!, text: clean(m[0]) });
    }
    return out;
  };
  const first = cells(lines[from]);
  if (first.length < 2 || first.length > 6) return none();
  const got: Cell[][] = [];
  let k = from;
  for (; k < lines.length && lines[k].trim(); k++) {
    const c = cells(lines[k]);
    const alone = c.length === 1 && c[0].text.length < 60 && first.slice(1).some((f) => Math.abs(f.x - c[0].x) <= 4);
    if (c.length < 2 && !alone) break;
    if (c.length > 6) return none(k);
    got.push(c);
  }
  const full = got.filter((c) => c.length > 1);
  if (full.length < 2) return none(k);
  const most = Math.max(...full.map((c) => c.length));
  const starts = Array.from({ length: most }, (_, i) => { const xs = full.filter((c) => c.length === most).map((c) => c[i].x).sort((a, b) => a - b); return xs[Math.floor(xs.length / 2)]; });
  // the parts must start like entries, not in the middle of a sentence (text spread out to both margins)
  const later = full.flatMap((c) => c.slice(1));
  if (later.filter((c) => /^[\p{Lu}\p{N}(“"$₱€=+−-]|^\p{Ll}[.)]\s/u.test(c.text)).length < later.length * 0.6 && !full.every((c) => c.length === most && c.every((x) => x.text.length < 28))) return none(k);
  const rows: string[][] = [];
  for (const c of got) {
    const row = Array.from({ length: most }, () => '');
    if (c.length === most) c.forEach((x, i) => { row[i] = x.text; });
    else for (const x of c) {
      const at = starts.map((s, i) => ({ i, d: Math.abs(s - x.x) })).sort((a, b) => a.d - b.d)[0];
      if (at.d > 5 || row[at.i]) return none(k);
      row[at.i] = x.text;
    }
    rows.push(row);
  }
  return { rows, next: k };
}

export function textToBlocks(raw: string): { blocks: Block[]; cards: Card[] } {
  const lines = raw.replace(/\r\n?/g, '\n').replace(/\f/g, '\n\n').split('\n');
  const filled = lines.filter((l) => l.trim());
  // flashcard exports: one "term<TAB>meaning" per line
  const tabbed = filled.filter((l) => l.split('\t').filter((c) => c.trim()).length === 2);
  if (filled.length >= 3 && tabbed.length >= filled.length * 0.7) {
    const rows = filled.map((l) => l.split('\t').map(clean).filter(Boolean)).filter((r) => r.length === 2);
    const cards = rows.map((r) => ({ front: r[0], back: r[1] }));
    return { cards, blocks: cards.map((c) => ({ t: 'li', text: `${c.front}: ${c.back}`, depth: 0, keys: [c.front] })) };
  }
  // was the text wrapped at a fixed width? then the lines of a paragraph belong together
  const lens = filled.map((l) => l.length).sort((a, b) => a - b);
  const long = lens[Math.floor(lens.length * 0.9)] ?? 0;
  const wrapped = long > 40 && long < 110 && lens.filter((n) => n > long * 0.75).length > lens.length * 0.35;

  const out: Block[] = [];
  let buf = '';
  let lastLen = 0;
  const flush = () => { const t = clean(buf); if (t) out.push({ t: 'p', text: t }); buf = ''; };
  const tidy = lines.map(clean);
  // where columns were looked for without success: in long stretches not every line needs another look
  let noTabs = 0, noGrid = 0;
  const skip = (from: number, to: number) => (to - from > 40 ? from + ((to - from) >> 1) : 0);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const t = noBlank(starred(tidy[i]));
    if (!t) { flush(); continue; }
    const next = tidy[i + 1] ?? '', prev = tidy[i - 1] ?? '';
    if (/^([=\-~*_#])\1{2,}$/.test(t.replace(/\s/g, ''))) {
      // underlined title
      if (/^[=-]/.test(t) && buf && prev && titleLike(prev) && clean(buf) === prev) { buf = ''; out.push({ t: 'h', level: t[0] === '=' ? 1 : 2, text: prev }); } else flush();
      continue;
    }
    if (i >= noTabs && line.includes('\t') && !NUMBERED.test(t)) {
      // a small table typed with tabs
      const rows: string[][] = [];
      let k = i;
      while (k < lines.length && lines[k].trim() && lines[k].trim().split(/\t+/).length > 1) { rows.push(lines[k].trim().split(/\t+/).map(clean)); k++; }
      if (rows.length >= 2 && rows.every((r) => r.length === rows[0].length)) { flush(); out.push({ t: 'table', rows }); i = k - 1; continue; }
      noTabs = skip(i, k);
    }
    const grid = i >= noGrid && /\S {3,}\S/.test(line) ? spacedTable(lines, i) : null;
    if (grid && !grid.rows) noGrid = skip(i, grid.next);
    if (grid?.rows) { flush(); out.push({ t: 'table', rows: grid.rows }); i = grid.next - 1; lastLen = 0; continue; }
    // exams: "ANSWER KEY", "Test II. Identification. Write …", "Answer: B"
    const key = keyLine(t), part = key ? null : partOf(t);
    if (key && !key.entries.length) { flush(); out.push({ t: 'h', level: t === t.toUpperCase() ? 2 : 1, text: t.replace(/\s*[:.]$/, '') }); continue; }
    if (key || (part && (part.ask || part.lead || part.entries.length)) || LABEL_LINE.test(t)) { flush(); buf = t; lastLen = line.length; continue; }
    if (BULLET.test(t) && t.length > 2) { flush(); out.push({ t: 'li', text: stripBullet(t), depth: Math.min(3, Math.floor((line.length - line.trimStart().length) / 2)) }); lastLen = line.length; continue; }
    const num = NUMBERED.exec(t);
    if (num && t.length > num[0].length) { flush(); out.push({ t: 'li', text: t.slice(num[0].length), depth: 0, num: true, mark: num[0].trim() }); lastLen = line.length; continue; }
    const tight = tightChoice(t, [next, prev]);
    if (tight) { flush(); out.push({ t: 'li', text: t.slice(tight), depth: 0, num: true, mark: t.slice(0, tight) }); lastLen = line.length; continue; }
    const alone = !prev || !buf;
    const caps = t === t.toUpperCase() && letterCount(t) >= 4;
    if (titleLike(t) && (NAMED_HEAD.test(t) && wordCount(t) <= 12 || (caps && wordCount(t) <= 12 && alone) || (!prev && !next && wordCount(t) <= 10 && (tidy[i + 2] ?? '').length > 40) || (!prev && next.length > 60 && wordCount(t) <= 8 && !/[:,]$/.test(t)) || (!prev && wordCount(t) <= 6 && /^\p{Lu}[^:=]*[^:=.,;]$/u.test(t) && /^[^.]{1,45}?(?::\s|\s=\s)\S/.test(next)))) {
      flush();
      out.push({ t: 'h', level: /^(chapter|unit|module|part|kabanata|yunit)/i.test(t) ? 1 : caps ? 2 : 3, text: t.replace(/:$/, '') });
      continue;
    }
    // the rest of a list item or paragraph that was wrapped
    const last = out[out.length - 1];
    if (!buf && prev && last && last.t === 'li' && last.text.length < 4000 && wrapped && lastLen > long * 0.7 && /^[\p{Ll}(,]/u.test(t)) { last.text = joinWrapped(last.text, t); lastLen = line.length; continue; }
    const full = buf.length > 4000 && (/[.!?]$/.test(buf.slice(-1)) || buf.length > 12_000);
    if (buf && !full && (wrapped ? lastLen > long * 0.6 || /^\p{Ll}/u.test(t) : /^\p{Ll}/u.test(t) && !/[.:;?!]$/.test(buf.slice(-1)))) buf = joinWrapped(buf, t);
    else { flush(); buf = t; }
    // "F = m × a" and "where F is …" stay apart
    if (equationLine(t) && buf === t) flush();
    lastLen = line.length;
  }
  flush();
  return { blocks: out, cards: [] };
}

export function readText(bytes: Uint8Array): ParsedDoc {
  const raw = decodeText(bytes);
  if (!raw.trim()) throw new CannotRead('This file is empty.', 'empty');
  const { blocks, cards } = textToBlocks(raw);
  return { title: null, unitName: 'section', units: splitUnits(blocks), cards, warnings: [] };
}

// ==================================================================== Markdown
/** Removes Markdown marks from one line and collects the bold words. */
export function mdInline(s: string): { text: string; keys: string[] } {
  // the patterns below look for the other end of a mark: in a line without end that would take forever
  if (s.length > 4000) { const parts = pieces(s, 2400).map(mdInline); return { text: parts.map((x) => x.text).filter(Boolean).join(' '), keys: parts.flatMap((x) => x.keys) }; }
  const keys: string[] = [];
  const math: string[] = [];
  const hold = (t: string) => { math.push(t); return `\u0001${math.length - 1}\u0002`; };
  let t = s
    // a line to write on, not a sign for bold
    .replace(/_{4,}|(?<=^|\s)_{3}(?=\s|[.,;:?!)]|$)/g, () => hold('____'))
    .replace(/\$\$([^$]+)\$\$/g, (_m, x: string) => hold(texToText(x)))
    .replace(/\\\((.+?)\\\)/g, (_m, x: string) => hold(texToText(x)))
    .replace(/\\\[(.+?)\\\]/g, (_m, x: string) => hold(texToText(x)))
    .replace(/(?<![\\$\w])\$(?!\s)([^$\n]+?)(?<![\s\\])\$(?!\d)/g, (_m, x: string) => hold(texToText(x)))
    .replace(/`([^`]+)`/g, (_m, x: string) => hold(x));
  t = t.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[\^[^\]]+\]/g, '')
    .replace(/\[\[([^\][|]+\|)?([^\][]+)\]\]/g, '$2').replace(/\[((?:[^\][]|\[[^\][]*\])+)\]\((?:[^()]|\([^)]*\))*\)/g, '$1').replace(/\[([^\][]+)\]\[[^\]]*\]/g, '$1').replace(/<(https?:[^>]+)>/g, '$1');
  t = t.replace(/<sup>(.*?)<\/sup>/gi, (_m, x: string) => toSuper(x)).replace(/<sub>(.*?)<\/sub>/gi, (_m, x: string) => toSub(x)).replace(/<br\s*\/?>/gi, ' ').replace(/<\/?[a-z][^>]*>/gi, '');
  t = t.replace(/(?<=[A-Za-z)])~(\d+)~/g, (_m, x: string) => toSub(x)).replace(/(?<=[\w)])\^([\w+-]+)\^/g, (_m, x: string) => toSuper(x));
  t = t.replace(/(\*\*\*|___)(?=\S)(.+?)(?<=\S)\1/g, (_m, _a, x: string) => { keys.push(x); return x; });
  t = t.replace(/(\*\*|__|==)(?=\S)(.+?)(?<=\S)\1/g, (_m, _a, x: string) => { keys.push(x); return x; });
  t = t.replace(/(?<![\w*])\*(?=\S)([^*]+?)(?<=\S)\*(?!\w)/g, '$1').replace(/(?<![\w_])_(?=\S)([^_]+?)(?<=\S)_(?!\w)/g, '$1').replace(/~~(.+?)~~/g, '$1');
  t = t.replace(/\\([\\`*_{}[\]()#+\-.!|>~])/g, '$1');
  // eslint-disable-next-line no-control-regex
  const back = (x: string) => x.replace(/\u0001(\d+)\u0002/g, (_m, i: string) => math[Number(i)]);
  return { text: clean(decodeEntities(back(t))), keys: keys.map((k) => clean(decodeEntities(back(k))).replace(/[*_]/g, '').replace(/[:;,.]+$/, '')).filter((k) => k.length > 1 && k.length < 60) };
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', rarr: '→', times: '×', deg: '°', plusmn: '±', middot: '·', bull: '•' };
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (m, e: string) => (e[0] === '#' ? String.fromCodePoint(Math.min(0x10ffff, e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) || 32) : ENTITIES[e.toLowerCase()] ?? m));
}

export function markdownToBlocks(raw: string): { blocks: Block[]; cards: Card[]; title: string | null } {
  let src = raw.replace(/\r\n?/g, '\n');
  src = dropBetween(src, '<!--', '-->');
  let title: string | null = null;
  const fm = /^---\n([\s\S]*?)\n---\n/.exec(src);
  if (fm) { title = clean(fm[1].match(/^title:\s*["']?(.+?)["']?\s*$/m)?.[1] ?? '') || null; src = src.slice(fm[0].length); }
  const lines = src.split('\n');
  const out: Block[] = [];
  const cards: Card[] = [];
  let buf: string[] = [];
  const add = (t: 'p' | 'li', s: string, more: { depth?: number; num?: boolean; mark?: string } = {}) => {
    const x = mdInline(s);
    if (!x.text) return;
    const extra = x.keys.length ? { keys: x.keys } : {};
    const card = /^(.{2,90}?)\s*:{2,3}\s*(.{2,})$/.exec(x.text);
    if (card && !/https?$/.test(card[1])) { cards.push({ front: card[1], back: card[2] }); x.text = `${card[1]}: ${card[2]}`; }
    if (t === 'p') out.push({ t: 'p', text: x.text, ...extra });
    else out.push({ t: 'li', text: x.text, depth: more.depth ?? 0, ...(more.num ? { num: true, mark: more.mark } : {}), ...extra });
  };
  // short lines such as "F = ma" or "m: mass (kg)" are lines of their own, not one wrapped paragraph
  const flush = () => {
    const own = buf.length > 1 && buf.slice(0, -1).every((l) => l.length < 62) && (buf.filter((l) => /^.{1,40}?(?::\s|\s?=\s?|\s[–-]\s)\S/.test(l)).length >= buf.length / 2 || buf.slice(0, -1).every((l) => /[.!?:;]$/.test(l)));
    if (own) buf.forEach((l) => add('p', l)); else if (buf.length) add('p', buf.join(' '));
    buf = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const t = line.trim();
    if (!t) { flush(); continue; }
    const fence = /^(```+|~~~+)\s*([\w+#-]*)/.exec(t);
    if (fence) {
      flush();
      const body: string[] = [];
      for (i++; i < lines.length && !lines[i].trim().startsWith(fence[1]); i++) body.push(lines[i]);
      const code = cleanLines(body.join('\n'));
      if (/^(math|latex|tex)$/i.test(fence[2])) out.push({ t: 'math', text: texToText(code) }); else if (code && !/^(mermaid|dataview)$/i.test(fence[2])) out.push({ t: 'code', text: code, lang: fence[2] || undefined });
      continue;
    }
    if (/^(\$\$|\\\[)/.test(t)) {
      flush();
      const close = t.startsWith('$$') ? '$$' : '\\]';
      let body = t.slice(2);
      if (!body.includes(close)) {
        // without its end nearby it is only this line
        const end = lines.slice(i + 1, i + 200).findIndex((l) => l.includes(close));
        if (end >= 0) { body = [body, ...lines.slice(i + 1, i + 2 + end)].join(' '); i += end + 1; }
      }
      const m = texToText(body.replace(close, ''));
      if (m) out.push({ t: 'math', text: m });
      continue;
    }
    const h = /^(#{1,6})\s+(.+)$/.exec(t);
    if (h) { flush(); let end = h[2].length; while (end > 1 && h[2][end - 1] === '#') end--; const x = mdInline(h[2].slice(0, end).trim()).text; if (x) out.push({ t: 'h', level: h[1].length, text: x }); continue; }
    if (/^(=+|-{2,})$/.test(t) && buf.length === 1) { const x = mdInline(buf[0]).text; buf = []; out.push({ t: 'h', level: t[0] === '=' ? 1 : 2, text: x }); continue; }
    if (/^([-*_])(\s*\1){2,}$/.test(t)) { flush(); continue; }
    if (t.includes('|') && /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/.test((lines[i + 1] ?? '').trim())) {
      flush();
      const cells = (l: string) => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => mdInline(c).text);
      const rows = [cells(t)];
      for (i += 2; i < lines.length && lines[i].includes('|') && lines[i].trim(); i++) rows.push(cells(lines[i]));
      i--;
      out.push({ t: 'table', rows });
      continue;
    }
    const li = /^(\s*)([-*+•]|\d{1,3}(?:\s?[-–]\s?\d{1,3})?[.)])\s+(?:\[[ xX]\]\s+)?(.+)$/.exec(noBlank(line));
    if (li) {
      flush();
      // a ticked box marks the right choice
      let body = /^\s*(?:[-*+•]|\d{1,3}[.)])\s+\[[xX]\]\s/.test(line) ? `${li[3]} ✓` : li[3];
      const indent = li[1].replace(/\t/g, '    ').length;
      // a wrapped item continues on the next indented line
      while (i + 1 < lines.length && lines[i + 1].trim() && /^\s{2,}\S/.test(lines[i + 1]) && !/^\s*([-*+•]|\d{1,3}[.)])\s/.test(lines[i + 1]) && !/^\s*(```|\|)/.test(lines[i + 1]) && !startsExamLine(lines[i + 1].trim()) && !NUMBERED.test(lines[i + 1].trim())) body += ` ${lines[++i].trim()}`;
      add('li', body, { depth: Math.min(4, Math.floor(indent / 2)), num: /\d/.test(li[2]), mark: li[2].replace(')', '.') });
      continue;
    }
    const def = /^:\s+(.+)$/.exec(t);
    if (def && buf.length === 1) { const term = mdInline(buf[0]).text; buf = []; const d = mdInline(def[1]).text; cards.push({ front: term, back: d }); out.push({ t: 'li', text: `${term}: ${d}`, depth: 0, keys: [term] }); continue; }
    if (/^>/.test(t)) { flush(); const body = t.replace(/^(>\s?)+/, '').replace(/^\[!\w+\][+-]?\s*/, ''); if (body) add('p', body); continue; }
    if (/^\s{4,}\S/.test(line) && !buf.length && out.length && out[out.length - 1].t !== 'li') { const body = [line]; while (i + 1 < lines.length && (/^\s{4,}/.test(lines[i + 1]) || !lines[i + 1].trim())) body.push(lines[++i]); out.push({ t: 'code', text: cleanLines(body.map((l) => l.slice(4)).join('\n')) }); continue; }
    const typed = noBlank(starred(t));
    if (NUMBERED.test(typed) && (!buf.length || /^\(?\d/.test(typed))) { flush(); const m = NUMBERED.exec(typed)!; add('li', typed.slice(m[0].length), { num: true, mark: m[0].trim() }); continue; }
    const bare = t.replace(/^[*_]+|[*_]+$/g, '');
    if (/^(answer|ans|key|q|a)\s*[:.]/i.test(t) || startsExamLine(bare)) flush();
    const equation = equationLine(t.replace(/\$/g, '')) && !/^[*_]*[\p{L}\s]{3,30}[*_]*\s*=\s*\p{L}[\p{L}\s]*$/u.test(t);
    if (equation) flush();
    buf.push(t.replace(/\\$/, ''));
    if (equation) { flush(); continue; }
    if (/(?:\s\s|\\)$/.test(line) || /^(answer|ans|key|q|a)\s*[:.]/i.test(t) || (partOf(bare)?.ask && !partOf(bare)!.lead)) flush();
  }
  flush();
  return { blocks: out, cards, title };
}

export function readMarkdown(bytes: Uint8Array): ParsedDoc {
  const { blocks, cards, title } = markdownToBlocks(decodeText(bytes));
  if (!blocks.length) throw new CannotRead('This file is empty.', 'empty');
  return { title, unitName: 'section', units: splitUnits(blocks), cards, warnings: [] };
}

// ==================================================================== LaTeX
/** Text between matching braces starting at i (which must point at "{"). */
function braces(s: string, i: number): [string, number] {
  let depth = 0;
  for (let k = i; k < s.length; k++) { if (s[k] === '\\') { k++; continue; } if (s[k] === '{') depth++; else if (s[k] === '}' && --depth === 0) return [s.slice(i + 1, k), k + 1]; }
  return [s.slice(i + 1), s.length];
}

function texInline(s: string): { text: string; keys: string[] } {
  const keys: string[] = [];
  const math: string[] = [];
  const hold = (t: string) => { math.push(t); return `\u0001${math.length - 1}\u0002`; };
  let t = s.replace(/\\\((.+?)\\\)/gs, (_m, x: string) => hold(texToText(x))).replace(/(?<!\\)\$([^$]+?)(?<!\\)\$/g, (_m, x: string) => hold(texToText(x)));
  let out = '';
  for (let i = 0; i < t.length; i++) {
    if (t[i] !== '\\') { out += t[i] === '~' ? ' ' : t[i]; continue; }
    const m = /^\\([a-zA-Z]+)\*?\s*(\[[^\]]*\])?/.exec(t.slice(i));
    if (!m) { out += /[,;: ]/.test(t[i + 1] ?? '') ? ' ' : t[i + 1] === '\\' ? ' ' : t[i + 1] ?? ''; i++; continue; }
    i += m[0].length - 1;
    const cmd = m[1];
    const arg = () => { if (t[i + 1] !== '{') return ''; const [a, e] = braces(t, i + 1); i = e - 1; return a; };
    if (/^(textbf|keyword|alert|term|defn|hl)$/.test(cmd)) { const a = texInline(arg()); keys.push(a.text); out += a.text; } else if (/^(emph|textit|texttt|underline|textsc|textrm|textsf|mbox|text|uline|enquote|ce|SI|si|num|url)$/.test(cmd)) { const a = arg(); out += cmd === 'ce' ? hold(texToText(`\\ce{${a}}`)) : texInline(a).text; } else if (cmd === 'href') { arg(); out += texInline(arg()).text; } else if (/^(cite|citep|citet|ref|eqref|label|footnote|vspace|hspace|includegraphics|index|pagebreak|newpage|bibliography|bibliographystyle|color|textcolor|input|include|pause|usepackage|setlength)$/.test(cmd)) { arg(); if (cmd === 'textcolor') out += texInline(arg()).text; } else if (cmd === 'item') out += ' ';
    else if (/^(ldots|dots)$/.test(cmd)) out += '…'; else if (/^(LaTeX|TeX)$/.test(cmd)) out += cmd; else { const a = texToText(`\\${cmd}`); if (a !== cmd) out += a; if (t[i + 1] === '{') out += texInline(arg()).text; }
  }
  t = out.replace(/``|''/g, '"').replace(/---/g, '—').replace(/--/g, '–').replace(/[{}]/g, '');
  // eslint-disable-next-line no-control-regex
  return { text: clean(t.replace(/\u0001(\d+)\u0002/g, (_m, i: string) => math[Number(i)])), keys: keys.map(clean).filter((k) => k.length > 1 && k.length < 60) };
}

export function readLatex(bytes: Uint8Array): ParsedDoc {
  let src = decodeText(bytes).replace(/\r\n?/g, '\n').replace(/(?<!\\)%.*$/gm, '');
  const tm = src.indexOf('\\title{');
  const title = tm >= 0 ? texInline(braces(src, tm + 6)[0]).text : null;
  src = /\\begin\{document\}([\s\S]*?)(\\end\{document\}|$)/.exec(src)?.[1] ?? src;
  const out: Block[] = [];
  const LEVEL: Record<string, number> = { part: 1, chapter: 1, section: 2, subsection: 3, subsubsection: 4, paragraph: 5, frametitle: 3 };
  const para = (s: string, li?: { depth: number; num: boolean; mark?: string }) => {
    for (const p of s.split(/\n\s*\n|\\par\b/)) {
      const x = texInline(p.replace(/\n/g, ' '));
      if (letterCount(x.text) < 2 && !/\d/.test(x.text)) continue;
      const extra = x.keys.length ? { keys: x.keys } : {};
      out.push(li ? { t: 'li', text: x.text, depth: li.depth, num: li.num, ...(li.mark ? { mark: li.mark } : {}), ...extra } : { t: 'p', text: x.text, ...extra });
      li = undefined;
    }
  };
  const walk = (s: string, depth: number) => {
    let i = 0, start = 0;
    const flush = (to: number) => { para(s.slice(start, to)); };
    while (i < s.length) {
      const next = s.slice(i).search(/\\(part|chapter|section|subsection|subsubsection|paragraph|frametitle)\*?\s*(\[[^\]]*\])?\{|\\begin\{|\\\[|\$\$/);
      if (next < 0) break;
      i += next;
      const rest = s.slice(i);
      const head = /^\\(part|chapter|section|subsection|subsubsection|paragraph|frametitle)\*?\s*(\[[^\]]*\])?\{/.exec(rest);
      if (head) { flush(i); const [a, e] = braces(s, i + head[0].length - 1); const t = texInline(a).text; if (t) out.push({ t: 'h', level: LEVEL[head[1]], text: t }); i = start = e; continue; }
      const disp = rest.startsWith('$$') ? '$$' : rest.startsWith('\\[') ? '\\]' : null;
      if (disp) { flush(i); const end = s.indexOf(disp, i + 2); const to = end < 0 ? s.length : end; const m = texToText(s.slice(i + 2, to)); if (m) out.push({ t: 'math', text: m }); i = start = Math.min(s.length, to + 2); continue; }
      const env = /^\\begin\{([^}]+)\}/.exec(rest)!;
      if (!env) { i += 2; continue; }
      flush(i);
      const name = env[1];
      let level = 0, k = i;
      const re = new RegExp(`\\\\(begin|end)\\{${name.replace(/[*]/g, '\\*')}\\}`, 'g');
      re.lastIndex = i;
      let m: RegExpExecArray | null, end = s.length, after = s.length;
      while ((m = re.exec(s))) { level += m[1] === 'begin' ? 1 : -1; if (!level) { end = m.index; after = m.index + m[0].length; break; } }
      k = i + env[0].length;
      let body = s.slice(k, end);
      const plain = name.replace('*', '');
      if (/^(itemize|enumerate|description)$/.test(plain)) {
        body = body.replace(/^\s*\[[^\]]*\]/, '');
        // items of this list only (nested lists are walked on their own)
        let d = 0; const items: string[] = []; let from = -1;
        for (const x of body.matchAll(/\\begin\{(itemize|enumerate|description)\}|\\end\{(itemize|enumerate|description)\}|\\item\b/g)) { if (x[0].startsWith('\\begin')) d++; else if (x[0].startsWith('\\end')) d--; else if (d === 0) { if (from >= 0) items.push(body.slice(from, x.index)); from = x.index! + 5; } }
        if (from >= 0) items.push(body.slice(from));
        let count = 0;
        for (const it of items) {
          count++;
          const lab = /^\s*\[([^\]]*)\]/.exec(it);
          const text = lab ? `${lab[1]}: ${it.slice(lab[0].length)}` : it;
          const cut = text.search(/\\begin\{(itemize|enumerate|description)\}/);
          para((cut >= 0 ? text.slice(0, cut) : text).replace(/\n\s*\n/g, ' '), { depth, num: plain === 'enumerate', ...(plain === 'enumerate' && !lab ? { mark: listMark(count, depth ? 'lowerLetter' : '') } : {}) });
          if (cut >= 0) walk(text.slice(cut), depth + 1);
        }
      } else if (/^(equation|align|gather|displaymath|multline|eqnarray|math|flalign)$/.test(plain)) { for (const line of body.split('\\\\')) { const t = texToText(line); if (t) out.push({ t: 'math', text: t }); } } else if (/^(tabular|tabularx|longtable|array)$/.test(plain)) { const rows = body.replace(/^\s*(\{[^}]*\}|\[[^\]]*\]|\{[\d.]*\\textwidth\})+/, '').replace(/\\(hline|toprule|midrule|bottomrule|cline\{[^}]*\})/g, '').split('\\\\').map((r) => r.split(/(?<!\\)&/).map((c) => texInline(c).text)).filter((r) => r.some(Boolean)); if (rows.length) out.push({ t: 'table', rows }); } else if (/^(verbatim|lstlisting|minted)$/.test(plain)) out.push({ t: 'code', text: cleanLines(body.replace(/^\s*(\[[^\]]*\]|\{[^}]*\})+/, '')) }); else if (/^(tikzpicture|figure|thebibliography|filecontents)$/.test(plain)) { const c = body.indexOf('\\caption{'); if (c >= 0) para(braces(body, c + 8)[0]); } else {
        const opt = /^\s*\[([^\]]*)\]/.exec(body);
        if (opt) body = body.slice(opt[0].length);
        if (plain === 'frame') { const ft = /^\s*\{/.exec(body); if (ft) { const [a, e] = braces(body, body.indexOf('{')); const t = texInline(a).text; if (t) out.push({ t: 'h', level: 3, text: t }); body = body.slice(e); } } else if (/^(definition|theorem|lemma|corollary|proposition|example|remark|exercise|problem|solution|proof|note|defn|thm|ex|abstract)$/i.test(plain)) { const nice: Record<string, string> = { defn: 'Definition', thm: 'Theorem', ex: 'Example' }; const label = nice[plain] ?? plain[0].toUpperCase() + plain.slice(1); out.push({ t: 'h', level: 5, text: opt ? `${label}: ${texInline(opt[1]).text}` : label }); }
        walk(body, depth);
      }
      i = start = after;
    }
    para(s.slice(start));
  };
  walk(src, 0);
  if (!out.length) throw new CannotRead('No text was found in this LaTeX file.', 'empty');
  return { title: title || null, unitName: 'section', units: splitUnits(out), warnings: [] };
}

// ==================================================================== subtitles and transcripts
export function readSubtitles(bytes: Uint8Array): ParsedDoc {
  const raw = decodeText(bytes).replace(/\r\n?/g, '\n');
  const cues: { at: number; text: string }[] = [];
  const time = (s: string) => s.replace(',', '.').split(':').map(Number).reduce((a, b) => a * 60 + b, 0);
  const tidy = (s: string) => clean(s.replace(/<[^>]+>|\{[^}]*\}/g, '').replace(/\\N/gi, ' ').replace(/^-\s+/, '').replace(/\[(music|applause|laughter|inaudible)[^\]]*\]/gi, '').replace(/^(>>|♪.*♪?)/, ''));
  if (/^Dialogue:/m.test(raw)) {
    for (const l of raw.split('\n')) { const m = /^Dialogue:\s*[^,]*,([\d:.]+),[^,]*,(?:[^,]*,){6}(.*)$/.exec(l); if (m) cues.push({ at: time(m[1]), text: tidy(m[2]) }); }
  } else if (/^\[\d{1,3}:\d{2}/m.test(raw)) {
    for (const l of raw.split('\n')) { const m = /^(?:\[(\d{1,3}:\d{2}(?:[.:]\d{1,3})?)\])+(.*)$/.exec(l.trim()); if (m) cues.push({ at: time(m[1]), text: tidy(m[2]) }); }
  } else {
    for (const b of raw.split(/\n\s*\n/)) {
      const lines = b.split('\n');
      const k = lines.findIndex((l) => /\d:\d{2}(:\d{2})?[.,]\d{1,3}\s*(-->|,)/.test(l));
      if (k < 0) continue;
      const m = /([\d:]+[.,]\d{1,3})/.exec(lines[k]);
      cues.push({ at: m ? time(m[1]) : 0, text: tidy(lines.slice(k + 1).join(' ')) });
    }
  }
  if (!cues.length) return readText(bytes);
  // automatic captions repeat the previous line while scrolling
  let last = '';
  const parts: { at: number; text: string }[] = [];
  for (const c of cues) {
    let t = c.text;
    if (!t || t === last) continue;
    if (last && t.startsWith(last)) t = t.slice(last.length).trim();
    else { const words = last.split(' '); for (let n = Math.min(words.length, 12); n >= 3; n--) { const tail = words.slice(-n).join(' '); if (t.startsWith(`${tail} `)) { t = t.slice(tail.length).trim(); break; } } }
    last = c.text;
    if (t) parts.push({ at: c.at, text: t });
  }
  const stamp = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const units: Unit[] = [];
  let text = '', from = 0, prev = 0, sentences = 0, words = 0;
  let cur: Unit = { n: 1, label: '0:00', blocks: [] };
  const flush = () => { if (text.trim()) cur.blocks.push({ t: 'p', text: clean(text) }); text = ''; sentences = 0; words = 0; };
  for (const p of parts) {
    if (text && (p.at - prev > 4 || (sentences >= 4 && /[.!?]$/.test(text)) || words > 110)) flush();
    if (p.at - from >= 300 && cur.blocks.length && !text) { units.push(cur); from = p.at; cur = { n: units.length + 1, label: stamp(p.at), blocks: [] }; }
    text += `${text ? ' ' : ''}${p.text}`;
    sentences += (p.text.match(/[.!?](\s|$)/g) ?? []).length;
    words += p.text.split(' ').length;
    prev = p.at;
  }
  flush();
  if (cur.blocks.length) units.push(cur);
  return { title: null, unitName: 'part', units, warnings: [] };
}

// ==================================================================== source code
export function readCode(bytes: Uint8Array, ext: string): ParsedDoc {
  const src = cleanLines(decodeText(bytes));
  if (!src.trim()) throw new CannotRead('This file is empty.', 'empty');
  const lines = src.split('\n');
  const hash = /^(py|pyw|rb|sh|bash|zsh|r|jl|pl|pm|yaml|yml|toml|conf|cfg|cmake|tcl|awk|ex|exs|gd|ps1|psm1|graphql)$/.test(ext);
  const dash = /^(sql|lua|hs|vhd|vhdl)$/.test(ext);
  const lineComment = (l: string): string | null => {
    const t = l.trim();
    if (/^(\/\/+|\/\*+|\*+\/?|<!--)/.test(t) && !dash && !hash) return t.replace(/^(\/\/+!?|\/\*+|\*+\/|\*+|<!--)\s?/, '').replace(/(\*+\/|-->)\s*$/, '').trim();
    if (hash && /^#(?!!)/.test(t)) return t.replace(/^#+\s?/, '');
    if (dash && /^--/.test(t)) return t.replace(/^-+\s?/, '');
    if (/^(tex|erl|m)$/.test(ext) && /^%/.test(t)) return t.replace(/^%+\s?/, '');
    if (/^(asm|s|ini|clj)$/.test(ext) && /^;/.test(t)) return t.replace(/^;+\s?/, '');
    if (/^(vb|vbs|bas)$/.test(ext) && /^'/.test(t)) return t.replace(/^'+\s?/, '');
    return null;
  };
  const DEF = /^(?:\s{0,4})(?:export\s+|default\s+|public\s+|private\s+|protected\s+|static\s+|final\s+|abstract\s+|async\s+|virtual\s+|inline\s+|override\s+|pub\s+)*(?:(def|class|function|func|fn|interface|struct|enum|trait|module|sub|procedure|create\s+(?:table|view|function|procedure|trigger))\s+(?:if\s+not\s+exists\s+)?([\w.$`"[\]]+)|(?:[\w<>[\],*&:]+\s+)+(\w+)\s*\([^;{]*\)\s*(?:const\s*)?\{?\s*$)/i;
  const blocks: Block[] = [];
  const cards: Card[] = [];
  let code: string[] = [], note: string[] = [];
  const flushCode = () => { const t = cleanLines(code.join('\n')); if (t.trim()) blocks.push({ t: 'code', text: t, lang: ext }); code = []; };
  const flushNote = () => { const t = clean(note.join(' ')); if (letterCount(t) > 8) blocks.push({ t: 'p', text: t }); const keep = t; note = []; return keep; };
  let doc = false, docBuf: string[] = [], current = '';
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    // Python docstrings
    if (doc || (/^(py|pyw)$/.test(ext) && /^\s*[rf]?("""|''')/.test(l))) {
      const q = /("""|''')/;
      if (!doc) { const rest = l.replace(q, ''); if (q.test(rest)) { docBuf = [rest.replace(q, '')]; } else { doc = true; docBuf = [rest]; continue; } } else if (q.test(l)) { docBuf.push(l.replace(q, '')); doc = false; } else { docBuf.push(l); continue; }
      const t = clean(docBuf.join(' '));
      flushCode();
      if (t) { blocks.push({ t: 'p', text: t }); if (current && letterCount(t) > 10) cards.push({ front: `What does ${current} do?`, back: t.split(/(?<=\.)\s/)[0] }); }
      continue;
    }
    const c = lineComment(l);
    if (c !== null) { if (!note.length) flushCode(); note.push(c); continue; }
    if (note.length) {
      const text = flushNote();
      const d = DEF.exec(l);
      if (d && letterCount(text) > 10) cards.push({ front: `What does ${(d[2] ?? d[3]).replace(/[`"[\]]/g, '')} do?`, back: text.split(/(?<=\.)\s/)[0] });
    }
    const d = DEF.exec(l);
    if (d && !/^\s*(if|for|while|switch|return|else|catch)\b/.test(l)) {
      flushCode();
      current = (d[2] ?? d[3]).replace(/[`"[\]]/g, '');
      const kind = (d[1] ?? 'function').toLowerCase().replace(/^create\s+/, '');
      if (!/^\s{2,}/.test(l) || kind === 'def' || kind === 'class') blocks.push({ t: 'h', level: kind === 'class' || !/^\s/.test(l) ? 2 : 3, text: `${kind === 'def' || kind === 'func' || kind === 'fn' ? 'function' : kind} ${current}` });
    }
    code.push(l);
  }
  flushNote();
  flushCode();
  return { title: null, unitName: 'section', units: splitUnits(blocks), cards, warnings: [] };
}

// ==================================================================== JSON
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === 'string' ? clean(decodeEntities(v.replace(/<[^>]+>/g, ' '))) : typeof v === 'number' || typeof v === 'boolean' ? String(v) : '');

function pickKey(o: Record<string, unknown>, re: RegExp): unknown { const k = Object.keys(o).find((x) => re.test(x)); return k ? o[k] : undefined; }

/** Quiz questions and flashcards stored as lists of objects, in any of the usual shapes. */
function harvest(v: unknown, cards: Card[], questions: FoundQuestion[], tag?: string): number {
  let used = 0;
  if (Array.isArray(v)) {
    const objs = v.filter(isObj);
    for (const o of objs) {
      const q = str(pickKey(o, /^(question|prompt|stem|questiontext|question_text|tanong|q)$/i)) || (isObj(o.question) ? str(o.question.text) : '');
      const opts = pickKey(o, /^(options|choices|answers|alternatives|distractors|incorrect_answers)$/i);
      const ans = pickKey(o, /^(answer|correct|correct_?answer|correct_?option|correct_?index|answer_?index|key|solution|a)$/i);
      const why = str(pickKey(o, /^(explanation|rationale|feedback|reason)$/i));
      if (q) {
        let list = Array.isArray(opts) ? opts.map((x) => (isObj(x) ? str(x.text ?? x.answer ?? x.option ?? x.label ?? x.value ?? x.content) : str(x))) : isObj(opts) ? Object.values(opts).map(str) : [];
        list = list.filter(Boolean);
        let a = Array.isArray(ans) ? str(ans[0]) : str(ans);
        if (Array.isArray(opts)) { const right = opts.findIndex((x) => isObj(x) && (x.correct === true || x.isCorrect === true || x.is_correct === true)); if (right >= 0) a = list[right] ?? a; }
        if (typeof ans === 'number' && list.length) a = list[ans] ?? a; // indexes in data files count from 0
        if (/incorrect/i.test(Object.keys(o).find((k) => o[k] === opts) ?? '') && a) list = [...list, a].sort();
        questions.push(fromParts(q, list, a, why, undefined, tag)); used++;
        continue;
      }
      const f = str(pickKey(o, /^(term|word|front|name|title|concept|key|salita)$/i)), b = str(pickKey(o, /^(definition|meaning|back|description|explanation|value|details|kahulugan)$/i));
      if (f && b) { cards.push({ front: f, back: b, tag }); used++; }
    }
    if (!used) for (const o of v) used += harvest(o, cards, questions, tag);
  } else if (isObj(v)) for (const [k, x] of Object.entries(v)) if (typeof x === 'object') used += harvest(x, cards, questions, Array.isArray(x) && !/^(cards|questions|items|data|results|terms|notes)$/i.test(k) ? clean(k) : tag);
  return used;
}

function jsonBlocks(v: unknown, depth: number, out: Block[], notes: Set<string>, name?: string) {
  if (out.length > MAX_ROWS) { notes.add('This data file is very long, so only the first part of it was used.'); return; }
  if (Array.isArray(v)) {
    if (v.length && v.every(isObj)) {
      const keys = [...new Set(v.flatMap((o) => Object.keys(o as object)))];
      if (keys.length <= 12 && v.every((o) => Object.values(o as object).every((x) => typeof x !== 'object' || x === null))) { if (v.length > MAX_ROWS) notes.add(tooLong('A table in this file', v.length)); out.push({ t: 'table', rows: [keys, ...v.slice(0, MAX_ROWS).map((o) => keys.map((k) => str((o as any)[k])))] }); return; }
    }
    for (const x of v) if (typeof x === 'object') jsonBlocks(x, depth, out, notes); else if (str(x)) out.push({ t: 'li', text: str(x), depth: 0 });
    return;
  }
  if (isObj(v)) {
    for (const [k, x] of Object.entries(v)) {
      const label = clean(k.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' '));
      if (typeof x === 'object' && x) { if (letterCount(label) > 1) out.push({ t: 'h', level: Math.min(5, depth + 1), text: label[0].toUpperCase() + label.slice(1) }); jsonBlocks(x, depth + 1, out, notes, label); } else if (str(x)) out.push({ t: 'li', text: `${label}: ${str(x)}`, depth: 0 });
    }
    return;
  }
  if (str(v)) out.push({ t: 'p', text: name ? `${name}: ${str(v)}` : str(v) });
}

export function readJson(bytes: Uint8Array): ParsedDoc {
  const raw = decodeText(bytes).trim();
  let data: unknown;
  try { data = JSON.parse(raw); } catch {
    // one JSON object per line
    const rows = raw.split('\n').filter((l) => l.trim()).map((l) => { try { return JSON.parse(l) as unknown; } catch { return null; } }).filter((x) => x !== null);
    if (!rows.length) return readText(bytes);
    data = rows;
  }
  const cards: Card[] = [], questions: FoundQuestion[] = [];
  harvest(data, cards, questions);
  const blocks: Block[] = [], notes = new Set<string>();
  if (questions.length) { /* the quiz is the content */ } else if (cards.length) blocks.push(...cards.map((c) => ({ t: 'li' as const, text: `${c.front}: ${c.back}`, depth: 0, keys: [c.front] })));
  else jsonBlocks(data, 0, blocks, notes);
  if (!blocks.length && !questions.length) throw new CannotRead('No text was found in this data file.', 'empty');
  const title = isObj(data) ? str(data.title ?? data.name) : '';
  return { title: title || null, unitName: 'section', units: splitUnits(blocks), cards, questions, warnings: [...notes] };
}

/** Jupyter notebooks: the written cells are the notes, the code cells are examples. */
export function readNotebook(bytes: Uint8Array): ParsedDoc {
  let nb: any;
  try { nb = JSON.parse(decodeText(bytes)); } catch { throw new CannotRead('This notebook is damaged and could not be read.', 'damaged'); }
  const cells: any[] = nb.cells ?? nb.worksheets?.flatMap((w: any) => w.cells) ?? [];
  const blocks: Block[] = [], cards: Card[] = [];
  const join = (s: unknown) => (Array.isArray(s) ? s.join('') : String(s ?? ''));
  for (const c of cells) {
    const src = join(c.source ?? c.input);
    if (!src.trim()) continue;
    if (c.cell_type === 'markdown' || c.cell_type === 'heading') { const m = markdownToBlocks(c.cell_type === 'heading' ? `${'#'.repeat(c.level ?? 1)} ${src}` : src); blocks.push(...m.blocks); cards.push(...m.cards); continue; }
    if (c.cell_type !== 'code') continue;
    blocks.push({ t: 'code', text: cleanLines(src), lang: nb.metadata?.kernelspec?.language ?? 'python' });
    const text = (c.outputs ?? []).map((o: any) => join(o.text ?? o.data?.['text/plain'])).join('').trim();
    if (text && text.length < 600) blocks.push({ t: 'code', text: cleanLines(text), lang: 'output' });
  }
  if (!blocks.length) throw new CannotRead('This notebook is empty.', 'empty');
  return { title: str(nb.metadata?.title) || null, unitName: 'section', units: splitUnits(blocks), cards, warnings: [] };
}

// ==================================================================== XML
export function readXml(bytes: Uint8Array, htmlToText: (html: string) => { blocks: Block[] }): ParsedDoc {
  const head = decodeText(bytes.subarray(0, 200));
  const enc = /encoding=["']([\w-]+)["']/i.exec(head)?.[1];
  const doc = new DOMParser().parseFromString(decodeText(bytes, enc), 'application/xml');
  const root = doc.documentElement;
  if (!root || doc.getElementsByTagName('parsererror').length) return readText(bytes);
  const name = (e: Element) => e.localName.toLowerCase();
  const questions: FoundQuestion[] = [], cards: Card[] = [];
  const blocks: Block[] = [];

  // Moodle question banks
  if (name(root) === 'quiz') {
    let tag = '';
    const plain = (e: Element | undefined | null) => clean((e?.getElementsByTagName('text')[0]?.textContent ?? '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' '));
    for (const q of Array.from(root.children)) {
      const type = q.getAttribute('type') ?? '';
      if (type === 'category') { tag = plain(q.getElementsByTagName('category')[0]).split('/').pop() ?? ''; continue; }
      const prompt = plain(q.getElementsByTagName('questiontext')[0]);
      if (!prompt) continue;
      const ans = Array.from(q.children).filter((a) => name(a) === 'answer').map((a) => ({ text: plain(a), right: Number(a.getAttribute('fraction') ?? 0) }));
      const right = [...ans].sort((a, b) => b.right - a.right)[0];
      const why = plain(q.getElementsByTagName('generalfeedback')[0]);
      if (type === 'matching') { for (const s of Array.from(q.getElementsByTagName('subquestion'))) { const f = plain(s), b = plain(s.getElementsByTagName('answer')[0]); if (f && b) cards.push({ front: b, back: f, tag }); } continue; }
      questions.push(fromParts(prompt, type === 'multichoice' || type === 'truefalse' ? ans.map((a) => a.text) : [], right?.text ?? '', why, undefined, tag || undefined));
    }
  }
  if (!questions.length && !cards.length) {
    if (name(root) === 'opml') {
      const walk = (e: Element, d: number) => { for (const o of Array.from(e.children)) { if (name(o) !== 'outline') { walk(o, d); continue; } const t = clean(o.getAttribute('text') ?? o.getAttribute('title') ?? ''); const kids = Array.from(o.children).some((c) => name(c) === 'outline'); if (t) blocks.push(kids && d < 3 ? { t: 'h', level: d + 1, text: t } : { t: 'li', text: t, depth: Math.max(0, d - 1) }); const n = clean(o.getAttribute('_note') ?? ''); if (n) blocks.push({ t: 'p', text: n }); walk(o, d + 1); } };
      walk(root, 0);
    } else {
      const walk = (e: Element, d: number) => {
        const kids = Array.from(e.children);
        const n = name(e);
        const text = clean(e.textContent ?? '');
        if (!text) return;
        if (/<\/?(p|div|br|li|b|a)\b/i.test(e.textContent ?? '') && !kids.length) { blocks.push(...htmlToText(e.textContent ?? '').blocks); return; }
        if (/^(title|heading|head|h[1-6]|subtitle)$/.test(n)) { if (text.length < 160) blocks.push({ t: 'h', level: Math.min(5, Math.max(1, d - 1)), text }); return; }
        const mixed = Array.from(e.childNodes).some((c) => c.nodeType === 3 && letterCount(c.nodeValue ?? '') > 2);
        if (!kids.length || mixed || /^(p|para|paragraph|li|item|v|text)$/.test(n) && !kids.some((k) => k.children.length)) { if (letterCount(text) > 1) blocks.push(/^(li|item|listitem)$/.test(n) ? { t: 'li', text, depth: 0 } : { t: 'p', text }); return; }
        kids.forEach((k) => walk(k, d + 1));
      };
      walk(root, 0);
      // records with the same fields are a table in disguise
      const groups = new Map<string, Element[]>();
      for (const c of Array.from(root.children)) { const g = groups.get(name(c)); if (g) g.push(c); else groups.set(name(c), [c]); }
      for (const g of groups.values()) {
        if (g.length < 3 || !g.every((e) => e.children.length >= 2 && Array.from(e.children).every((c) => !c.children.length))) continue;
        const cols = [...new Set(g.flatMap((e) => Array.from(e.children).map(name)))];
        const rows = [cols, ...g.map((e) => cols.map((c) => clean(Array.from(e.children).find((x) => name(x) === c)?.textContent ?? '')))];
        const f = understandTable(rows);
        if (f.used) { cards.push(...f.cards); questions.push(...f.questions); blocks.length = 0; blocks.push(...f.cards.map((c) => ({ t: 'li' as const, text: `${c.front}: ${c.back}`, depth: 0, keys: [c.front] }))); } else { blocks.length = 0; blocks.push({ t: 'table', rows }); }
      }
    }
  }
  if (!blocks.length && !questions.length && !cards.length) throw new CannotRead('No text was found in this XML file.', 'empty');
  if (!blocks.length && cards.length) blocks.push(...cards.map((c) => ({ t: 'li' as const, text: `${c.front}: ${c.back}`, depth: 0, keys: [c.front] })));
  return { title: null, unitName: 'section', units: splitUnits(blocks), cards, questions, warnings: [] };
}
