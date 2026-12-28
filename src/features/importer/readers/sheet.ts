// Spreadsheets of every kind (Excel, OpenDocument, Numbers, CSV…). A sheet of "term | meaning" becomes
// flashcards, a sheet of "question | choices | answer" becomes a quiz, anything else stays a table.
import type { Block, Card, FoundQuestion, ParsedDoc } from '../types';
import { CannotRead } from '../types';
import { clean, decodeText, letterCount, wordCount } from '../textKit';
import { DAMAGED, partsLost, plainZip } from '../zip';
import { isOle, openOle } from '../ole';

export interface TableFind { cards: Card[]; questions: FoundQuestion[]; used: boolean }

const H = {
  term: /^(term|terms|word|words|vocabulary|vocab|keyword|key ?terms?|concept|name|front|salita|termino|item|title)$/i,
  meaning: /^(definition|definitions|meaning|meanings|description|back|explanation|kahulugan|depinisyon|details|function|functions|what it (is|means|does))$/i,
  question: /^(question|questions|question text|prompt|q|tanong|problem|item stem|stem)$/i,
  answer: /^(answer|answers|correct answer|correct|correct option|key|answer key|a|sagot|solution|right answer|response)$/i,
  choice: /^(?:(?:option|choice|answer|opt|distractor)\s*)?\(?([a-f]|[1-6])\)?$|^(?:option|choice|distractor|answer option)\s*(\w+)$/i,
  explain: /^(explanation|rationale|reason|why|feedback|solution|notes?)$/i,
  type: /^(type|question type)$/i,
  skip: /^(no\.?|#|number|item no\.?|id|index|time limit.*|points?|difficulty|tags?)$/i,
};

/** Finds cards or quiz questions in a table with recognisable columns. */
export function understandTable(rows: string[][], unit?: number, tag?: string): TableFind {
  const none: TableFind = { cards: [], questions: [], used: false };
  const body = rows.filter((r) => r.some(Boolean));
  if (body.length < 2) return none;
  const width = Math.max(...body.map((r) => r.length));
  // the header can sit under a title line
  for (let h = 0; h < Math.min(6, body.length - 1); h++) {
    const head = body[h].map((c) => clean(c).replace(/[:*]+$/, ''));
    const col = (re: RegExp) => head.findIndex((c) => re.test(c));
    const q = col(H.question);
    const choices = head.map((c, i) => (i !== q && H.choice.test(c) && !(H.answer.test(c) && !/^[a-f]$/i.test(c)) ? i : -1)).filter((i) => i >= 0);
    let ans = head.findIndex((c, i) => i !== q && !choices.includes(i) && H.answer.test(c));
    if (ans < 0) ans = head.findIndex((c, i) => i !== q && !choices.includes(i) && /correct|answer/i.test(c));
    const exp = head.findIndex((c, i) => i !== q && i !== ans && H.explain.test(c));
    if (q >= 0 && (ans >= 0 || choices.length >= 2)) {
      const questions: FoundQuestion[] = [];
      for (const r of body.slice(h + 1)) {
        const prompt = clean(r[q] ?? '');
        if (letterCount(prompt) < 3 && prompt.length < 3) continue;
        const opts = choices.map((i) => clean(r[i] ?? '')).filter(Boolean);
        const raw = ans >= 0 ? clean(r[ans] ?? '') : '';
        const explanation = exp >= 0 ? clean(r[exp] ?? '') : '';
        questions.push(fromParts(prompt, opts, raw, explanation, unit, tag));
      }
      if (questions.length) return { cards: [], questions, used: true };
    }
    const t = col(H.term), d = head.findIndex((c, i) => i !== t && H.meaning.test(c));
    if (t >= 0 && d >= 0) {
      const cards = body.slice(h + 1).map((r) => ({ front: clean(r[t] ?? ''), back: clean(r[d] ?? ''), unit, tag })).filter((c) => c.front && c.back);
      if (cards.length) return { cards, questions: [], used: true };
    }
  }
  // no header: two text columns with short terms and longer meanings
  if (width === 2 && body.length >= 3) {
    const full = body.filter((r) => r[0] && r[1]);
    const wordy = full.filter((r) => letterCount(r[0]) >= 2 && wordCount(r[0]) <= 8 && r[0].length <= 80 && letterCount(r[1]) >= 3);
    const longer = full.filter((r) => r[1].length > r[0].length);
    if (full.length >= body.length * 0.8 && wordy.length >= full.length * 0.85 && longer.length >= full.length * 0.6) return { cards: wordy.map((r) => ({ front: clean(r[0]), back: clean(r[1]), unit, tag })), questions: [], used: true };
  }
  return none;
}

/** One quiz row: works out which choice the answer column means (a letter, a number or the text). */
export function fromParts(prompt: string, choices: string[], answer: string, explanation = '', unit?: number, tag?: string): FoundQuestion {
  const base = { prompt, explanation: explanation || undefined, unit, tag };
  if (choices.length >= 2) {
    const letter = /^\(?([a-h])\)?[.):]?(\s|$)/i.exec(answer);
    const same = choices.findIndex((c) => c.toLowerCase() === answer.toLowerCase());
    let i = same;
    if (i < 0 && letter && (answer.length <= 3 || /^\(?[a-h][.)]/i.test(answer))) i = letter[1].toLowerCase().charCodeAt(0) - 97;
    if (i < 0 && /^[1-8]$/.test(answer)) i = Number(answer) - 1;
    if (i < 0 && answer) i = choices.findIndex((c) => answer.toLowerCase().endsWith(c.toLowerCase()) || c.toLowerCase().includes(answer.toLowerCase()));
    if (choices.length === 2 && choices.every((c) => /^(true|false|tama|mali)$/i.test(c)) && i >= 0) return { ...base, type: 'true_false', answer: /^(true|tama)$/i.test(choices[i]) };
    return { ...base, type: 'multiple_choice', choices, answer: i >= 0 && i < choices.length ? i : undefined };
  }
  if (/^(true|false|t|f|tama|mali)$/i.test(answer)) return { ...base, type: 'true_false', answer: /^(true|t|tama)$/i.test(answer) };
  if (/_{2,}/.test(prompt) && answer) return { ...base, type: 'fill_blank', answer: [answer] };
  if (answer && (answer.length > 70 || wordCount(answer) > 9)) return { ...base, type: 'short_answer', answer };
  return { ...base, type: 'identification', answer: answer || undefined };
}

const cellText = (v: unknown): string => {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`;
  return clean(String(v));
};

/** Drops empty rows and columns around the data. */
export function trimGrid(rows: string[][]): string[][] {
  const full = rows.filter((r) => r.some(Boolean));
  if (!full.length) return [];
  const width = Math.max(...full.map((r) => r.length));
  const keep = Array.from({ length: width }, (_, i) => full.some((r) => r[i]));
  return full.map((r) => Array.from({ length: width }, (_, i) => r[i] ?? '').filter((_, i) => keep[i]));
}

/** A sheet as study blocks: single-cell rows are titles or notes, the rest are tables. */
export function gridToBlocks(rows: string[][]): Block[] {
  const out: Block[] = [];
  let table: string[][] = [];
  const flush = () => { const t = trimGrid(table); if (t.length) out.push({ t: 'table', rows: t }); table = []; };
  rows.forEach((r, i) => {
    const filled = r.filter(Boolean);
    if (!filled.length) { flush(); return; }
    if (filled.length === 1) {
      const next = rows[i + 1]?.filter(Boolean).length ?? 0;
      const text = filled[0];
      if (table.length && next > 1) { table.push(r); return; }
      flush();
      if (letterCount(text) >= 3 && text.length < 90 && next > 1) out.push({ t: 'h', level: 2, text });
      else if (letterCount(text) >= 2) out.push(text.length < 200 && !/[.!?]$/.test(text) ? { t: 'li', text, depth: 0 } : { t: 'p', text });
      return;
    }
    table.push(r);
  });
  flush();
  return out;
}

/** What the spreadsheet library gets to see. Its own unpacking can run in circles on a damaged file, so that is done here. */
async function forLibrary(bytes: Uint8Array): Promise<Uint8Array> {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return plainZip(bytes, /(^|\/)(media|thumbnails|pictures)\/|\.(png|jpe?g|gif|emf|wmf|vml)$/i);
  if (!isOle(bytes)) return bytes;
  const file = openOle(bytes);
  const book = file.stream('Workbook') ?? file.stream('Book');
  if (!book?.length) throw new CannotRead(DAMAGED, 'damaged');
  return book;
}

export async function readSheet(bytes: Uint8Array, ext: string): Promise<ParsedDoc> {
  const XLSX = await import('xlsx');
  const plain = await forLibrary(bytes);
  let wb;
  try {
    wb = XLSX.read(plain, { type: 'array', cellDates: true, cellFormula: false, cellHTML: false, cellStyles: false });
  } catch (e) {
    const m = (e as Error).message ?? '';
    if (/password|encrypt/i.test(m)) throw new CannotRead('This spreadsheet is locked with a password. Open it, save a copy without the password, then import that copy.', 'locked');
    throw new CannotRead(partsLost(bytes) ? DAMAGED : `This spreadsheet could not be opened${ext ? ` (.${ext})` : ''}. Try saving it again as .xlsx or .csv.`, 'damaged');
  }
  const hidden = new Set((wb.Workbook?.Sheets ?? []).filter((s) => s.Hidden).map((s) => s.name));
  const names = wb.SheetNames.filter((n) => !hidden.has(n));
  const units: ParsedDoc['units'] = [];
  const cards: Card[] = [];
  const questions: FoundQuestion[] = [];
  const warnings: string[] = [];
  (names.length ? names : wb.SheetNames).forEach((name, i) => {
    const raw = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, raw: false, defval: '', blankrows: true });
    let rows = raw.map((r) => (r as unknown[]).map(cellText));
    if (rows.length > MAX_ROWS) { warnings.push(tooLong(`“${name}”`, rows.length)); rows = rows.slice(0, MAX_ROWS); }
    const grid = trimGrid(rows);
    if (!grid.length) return;
    const tag = names.length > 1 && !/^sheet\s*\d*$/i.test(name) ? name : undefined;
    const found = understandTable(grid, i + 1, tag);
    cards.push(...found.cards);
    questions.push(...found.questions);
    const blocks: Block[] = found.questions.length ? [] : found.cards.length ? found.cards.map((c) => ({ t: 'li' as const, text: `${c.front}: ${c.back}`, depth: 0, keys: [c.front] })) : gridToBlocks(rows);
    if (tag) blocks.unshift({ t: 'h', level: 1, text: tag });
    units.push({ n: i + 1, label: name, blocks });
  });
  if (!units.length) throw new CannotRead('This spreadsheet is empty.', 'empty');
  return { title: clean(String(wb.Props?.Title ?? '')) || null, unitName: 'sheet', units, cards, questions, warnings };
}

/** More rows than this are no longer a table to study. The reader says so when a table is longer. */
export const MAX_ROWS = 6000;
export const tooLong = (what: string, rows: number) => `${what} has ${rows.toLocaleString('en-US')} rows; the first ${MAX_ROWS.toLocaleString('en-US')} were used.`;

/** Splits one CSV/TSV text into rows, with quotes. */
export function parseDelimited(text: string, sep: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; continue; }
    if (c === '"' && !cell.trim()) { quoted = true; cell = ''; } else if (c === sep) { row.push(cell); cell = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map(clean));
}

/** The character that splits the columns: the one that gives the same number of columns on most lines. */
export function guessSeparator(text: string): string {
  const lines = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 40);
  const declared = /^sep=(.)/i.exec(lines[0] ?? '')?.[1];
  if (declared) return declared;
  let best = ',', score = -1;
  for (const s of ['\t', ',', ';', '|']) {
    const counts = lines.map((l) => { let n = 0, q = false; for (const c of l) { if (c === '"') q = !q; else if (c === s && !q) n++; } return n; });
    const first = counts[0];
    if (!first) continue;
    const same = counts.filter((c) => c === first).length / counts.length;
    const v = same * 10 + Math.min(first, 6) * 0.1 + (s === '\t' ? 0.5 : 0);
    if (v > score) { score = v; best = s; }
  }
  return best;
}

export function readCsv(bytes: Uint8Array): ParsedDoc {
  const text = decodeText(bytes).replace(/^\uFEFF/, '');
  const sep = guessSeparator(text);
  const all = parseDelimited(text.replace(/^sep=.\r?\n/i, ''), sep), rows = all.slice(0, MAX_ROWS);
  const grid = trimGrid(rows);
  if (!grid.length) throw new CannotRead('This table is empty.', 'empty');
  const found = understandTable(grid, 1);
  const blocks: Block[] = found.questions.length ? [] : found.cards.length ? found.cards.map((c) => ({ t: 'li', text: `${c.front}: ${c.back}`, depth: 0, keys: [c.front] })) : gridToBlocks(rows);
  return { title: null, unitName: 'section', units: [{ n: 1, blocks }], cards: found.cards, questions: found.questions, warnings: all.length > MAX_ROWS ? [tooLong('This table', all.length)] : [] };
}
