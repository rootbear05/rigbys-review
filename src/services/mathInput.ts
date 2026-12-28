// Structured ("natural display") math input: powers, square roots and n-th roots are boxes with
// slots you type into, instead of ^ and sqrt( ) text. The tree is turned into a plain math string
// only when it's handed to the locked math engine (services/math), which parses it; nothing is
// ever executed as code.

export type MItem = string | MBox;
export type MRow = MItem[];
/** pow: [base, exponent] · sqrt: [radicand] · root: [index, radicand] */
export interface MBox { kind: 'pow' | 'sqrt' | 'root'; slots: MRow[] }
/** path: for each nesting level, [item index of the box, slot index]; pos: caret index in the innermost row */
export interface MCursor { path: [number, number][]; pos: number }
export interface MathState { row: MRow; cur: MCursor }

export const emptyMath = (): MathState => ({ row: [], cur: { path: [], pos: 0 } });

const clone = (s: MathState): MathState => structuredClone(s);
const isBox = (it: MItem | undefined): it is MBox => !!it && typeof it !== 'string';

function rowAt(row: MRow, path: [number, number][]): MRow {
  let r = row;
  for (const [i, s] of path) r = (r[i] as MBox).slots[s];
  return r;
}

export function mathIsEmpty(s: MathState) { return s.row.length === 0; }

export function mathInsert(state: MathState, token: string): MathState {
  const s = clone(state);
  const row = rowAt(s.row, s.cur.path);
  row.splice(s.cur.pos, 0, token);
  s.cur.pos++;
  return s;
}

export function mathInsertText(state: MathState, text: string): MathState {
  let s = state;
  for (const ch of text) s = mathType(s, ch);
  return s;
}

/** Tokens that may form the base of a power when xʸ is pressed after them. */
const OPERAND = /^[0-9.a-zA-Zπ]$|^pi$|^Ans$/;

/** Take the operand just before the caret (a number, a name, a (...) group or a box). */
function takeOperand(row: MRow, pos: number): { start: number; items: MRow } {
  if (pos === 0) return { start: 0, items: [] };
  const prev = row[pos - 1];
  if (isBox(prev)) return { start: pos - 1, items: [prev] };
  if (prev === ')') {
    let depth = 0;
    for (let i = pos - 1; i >= 0; i--) {
      const t = row[i];
      if (t === ')') depth++;
      else if (typeof t === 'string' && t.endsWith('(')) { depth--; if (depth === 0) return { start: i, items: row.slice(i, pos) }; }
    }
    return { start: pos, items: [] };
  }
  let i = pos;
  while (i > 0 && typeof row[i - 1] === 'string' && OPERAND.test(row[i - 1] as string)) i--;
  return { start: i, items: row.slice(i, pos) };
}

export interface BoxOpts { base?: string[]; exp?: string[]; index?: string[]; caretAfter?: boolean }

export function mathInsertBox(state: MathState, kind: MBox['kind'], opts: BoxOpts = {}): MathState {
  const s = clone(state);
  const row = rowAt(s.row, s.cur.path);
  let box: MBox;
  let at = s.cur.pos;
  let slot = 0;
  if (kind === 'pow') {
    let base: MRow = opts.base ? [...opts.base] : [];
    if (!opts.base) {
      const op = takeOperand(row, s.cur.pos);
      base = op.items;
      row.splice(op.start, op.items.length);
      at = op.start;
    }
    box = { kind, slots: [base, opts.exp ? [...opts.exp] : []] };
    slot = base.length ? 1 : 0;
  } else if (kind === 'sqrt') {
    box = { kind, slots: [[]] };
  } else {
    box = { kind, slots: [opts.index ? [...opts.index] : [], []] };
    slot = opts.index ? 1 : 0;
  }
  row.splice(at, 0, box);
  // x² with nothing before it: type the base first
  if (opts.caretAfter && kind === 'pow' && !box.slots[0].length) { s.cur.path.push([at, 0]); s.cur.pos = 0; }
  else if (opts.caretAfter) s.cur.pos = at + 1;
  else { s.cur.path.push([at, slot]); s.cur.pos = box.slots[slot].length; }
  return s;
}

const FUNCS = ['asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh', 'sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'log', 'ln', 'exp', 'abs'];

/** Physical keyboard typing: ^ makes a power box, "sqrt(" becomes a root box, "sin(" one token. */
export function mathType(state: MathState, ch: string): MathState {
  if (ch === '^') return mathInsertBox(state, 'pow');
  if (ch === '²') return mathInsertBox(state, 'pow', { exp: ['2'], caretAfter: true });
  if (ch === '³') return mathInsertBox(state, 'pow', { exp: ['3'], caretAfter: true });
  if (ch === '√') return mathInsertBox(state, 'sqrt');
  if (ch === '(') {
    const row = rowAt(state.row, state.cur.path);
    let word = '';
    for (let i = state.cur.pos - 1; i >= 0 && typeof row[i] === 'string' && /^[a-z]$/i.test(row[i] as string); i--) word = (row[i] as string) + word;
    const name = ['sqrt', 'cbrt', ...FUNCS].find((f) => word.toLowerCase().endsWith(f));
    if (name) {
      const s = clone(state);
      const r = rowAt(s.row, s.cur.path);
      r.splice(s.cur.pos - name.length, name.length);
      s.cur.pos -= name.length;
      if (name === 'sqrt') return mathInsertBox(s, 'sqrt');
      if (name === 'cbrt') return mathInsertBox(s, 'root', { index: ['3'] });
      return mathInsert(s, `${name}(`);
    }
  }
  if (!/^[0-9a-zA-Z.+\-*/()!%,π×÷−= ]$/.test(ch)) return state;
  if (ch === ' ') return state;
  const map: Record<string, string> = { '×': '*', '÷': '/', '−': '-', 'π': 'pi' };
  return mathInsert(state, map[ch] ?? ch);
}

export function mathBackspace(state: MathState): MathState {
  const s = clone(state);
  const row = rowAt(s.row, s.cur.path);
  if (s.cur.pos > 0) {
    const prev = row[s.cur.pos - 1];
    if (isBox(prev) && prev.slots.some((sl) => sl.length)) {
      // step into the box instead of deleting it in one go
      const last = prev.slots.length - 1;
      s.cur.path.push([s.cur.pos - 1, last]);
      s.cur.pos = prev.slots[last].length;
      return s;
    }
    row.splice(s.cur.pos - 1, 1);
    s.cur.pos--;
    return s;
  }
  if (!s.cur.path.length) return s;
  const [bi, si] = s.cur.path[s.cur.path.length - 1];
  const parent = rowAt(s.row, s.cur.path.slice(0, -1));
  const box = parent[bi] as MBox;
  if (si > 0) { s.cur.path[s.cur.path.length - 1] = [bi, si - 1]; s.cur.pos = box.slots[si - 1].length; return s; }
  // at the very start of a box: an empty box is removed; a root is unwrapped (its radicand stays);
  // a power just steps out to the left so digits never merge by surprise
  s.cur.path.pop();
  s.cur.pos = bi;
  if (box.slots.every((sl) => !sl.length)) parent.splice(bi, 1);
  else if (box.kind !== 'pow') parent.splice(bi, 1, ...box.slots[box.slots.length - 1]);
  return s;
}

export function mathMove(state: MathState, dir: -1 | 1): MathState {
  const s = clone(state);
  const row = rowAt(s.row, s.cur.path);
  if (dir < 0 && s.cur.pos > 0) {
    const prev = row[s.cur.pos - 1];
    if (isBox(prev)) { const last = prev.slots.length - 1; s.cur.path.push([s.cur.pos - 1, last]); s.cur.pos = prev.slots[last].length; }
    else s.cur.pos--;
    return s;
  }
  if (dir > 0 && s.cur.pos < row.length) {
    const next = row[s.cur.pos];
    if (isBox(next)) { s.cur.path.push([s.cur.pos, 0]); s.cur.pos = 0; }
    else s.cur.pos++;
    return s;
  }
  if (!s.cur.path.length) return s;
  const [bi, si] = s.cur.path[s.cur.path.length - 1];
  const box = rowAt(s.row, s.cur.path.slice(0, -1))[bi] as MBox;
  if (dir < 0 && si > 0) { s.cur.path[s.cur.path.length - 1] = [bi, si - 1]; s.cur.pos = box.slots[si - 1].length; return s; }
  if (dir > 0 && si < box.slots.length - 1) { s.cur.path[s.cur.path.length - 1] = [bi, si + 1]; s.cur.pos = 0; return s; }
  s.cur.path.pop();
  s.cur.pos = dir < 0 ? bi : bi + 1;
  return s;
}

export function mathSetCursor(state: MathState, path: [number, number][], pos: number): MathState {
  return { row: state.row, cur: { path: path.map((p) => [...p] as [number, number]), pos } };
}

export class EmptySlotError extends Error { constructor() { super('Fill in the empty box'); } }

function need(row: MRow): string {
  if (!row.length) throw new EmptySlotError();
  return serializeMath(row);
}

/** Turn the tree into the plain string the math engine parses. */
export function serializeMath(row: MRow): string {
  return row.map((it) => {
    if (typeof it === 'string') return it;
    if (it.kind === 'pow') return `(${need(it.slots[0])})^(${need(it.slots[1])})`;
    if (it.kind === 'sqrt') return `sqrt(${need(it.slots[0])})`;
    return `nthRoot(${need(it.slots[1])}, ${need(it.slots[0])})`;
  }).join('');
}

/** Short readable text (for aria labels and history of old entries). */
export function mathToText(row: MRow): string {
  return row.map((it) => {
    if (typeof it === 'string') return DISPLAY[it] ?? it;
    if (it.kind === 'pow') return `${mathToText(it.slots[0])} to the power ${mathToText(it.slots[1])}`;
    if (it.kind === 'sqrt') return `square root of ${mathToText(it.slots[0])}`;
    return `root ${mathToText(it.slots[0])} of ${mathToText(it.slots[1])}`;
  }).join('');
}

/** How tokens are shown on screen. */
export const DISPLAY: Record<string, string> = { '*': '×', '/': '÷', '-': '−', pi: 'π', 'log10(': 'log(', ' mod ': ' mod ' };
