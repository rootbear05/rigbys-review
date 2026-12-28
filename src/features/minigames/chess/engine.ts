// A small, complete chess engine for the "Le Rigby" game: legal move generation (castling, en passant,
// promotion), check / mate / draw detection, SAN notation and an alpha-beta search with three strengths.
// Squares are 0..63, index = row * 8 + file, row 0 = rank 8 (Black's back rank), file 0 = the a-file.

export type Color = 'w' | 'b';
/** uppercase = White, lowercase = Black: P N B R Q K */
export type Piece = 'P' | 'N' | 'B' | 'R' | 'Q' | 'K' | 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export interface Castling { K: boolean; Q: boolean; k: boolean; q: boolean }
export interface Position {
  board: (Piece | null)[];
  turn: Color;
  castle: Castling;
  /** en-passant target square (the square the capturing pawn lands on), or null */
  ep: number | null;
  half: number;
  full: number;
}
export interface Move {
  from: number; to: number; piece: Piece;
  captured?: Piece; promo?: Piece; castle?: 'K' | 'Q'; ep?: boolean;
}

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const N_OFF = [-17, -15, -10, -6, 6, 10, 15, 17];
const K_OFF = [-9, -8, -7, -1, 1, 7, 8, 9];
const DIAG = [-9, -7, 7, 9];
const ORTH = [-8, -1, 1, 8];

export const colorOf = (p: Piece): Color => (p === p.toUpperCase() ? 'w' : 'b');
export const typeOf = (p: Piece) => p.toUpperCase() as 'P' | 'N' | 'B' | 'R' | 'Q' | 'K';
const fileOf = (s: number) => s & 7;
const rowOf = (s: number) => s >> 3;
/** true when stepping from s by off stays on the board without wrapping round an edge */
function step(s: number, off: number): number {
  const t = s + off;
  if (t < 0 || t > 63) return -1;
  return Math.abs(fileOf(t) - fileOf(s)) > 2 ? -1 : t;
}
export const sqName = (s: number) => 'abcdefgh'[fileOf(s)] + (8 - rowOf(s));
export const sqIndex = (n: string) => (8 - Number(n[1])) * 8 + 'abcdefgh'.indexOf(n[0]);

// ---------------- FEN ----------------
export function parseFen(fen: string): Position {
  const [placement, turn, castle, ep, half, full] = fen.trim().split(/\s+/);
  const board: (Piece | null)[] = [];
  for (const ch of placement.replace(/\//g, '')) {
    if (/\d/.test(ch)) for (let i = 0; i < Number(ch); i++) board.push(null);
    else board.push(ch as Piece);
  }
  if (board.length !== 64) throw new Error('bad FEN');
  return {
    board, turn: turn === 'b' ? 'b' : 'w',
    castle: { K: castle.includes('K'), Q: castle.includes('Q'), k: castle.includes('k'), q: castle.includes('q') },
    ep: ep && ep !== '-' ? sqIndex(ep) : null,
    half: Number(half) || 0, full: Number(full) || 1,
  };
}
export function toFen(p: Position): string {
  let s = '';
  for (let r = 0; r < 8; r++) {
    let empty = 0;
    for (let f = 0; f < 8; f++) {
      const pc = p.board[r * 8 + f];
      if (!pc) { empty++; continue; }
      if (empty) { s += empty; empty = 0; }
      s += pc;
    }
    if (empty) s += empty;
    if (r < 7) s += '/';
  }
  const c = (p.castle.K ? 'K' : '') + (p.castle.Q ? 'Q' : '') + (p.castle.k ? 'k' : '') + (p.castle.q ? 'q' : '');
  return `${s} ${p.turn} ${c || '-'} ${p.ep !== null ? sqName(p.ep) : '-'} ${p.half} ${p.full}`;
}
/** position key for repetition: placement, side, castling and en passant */
export const posKey = (p: Position) => toFen(p).split(' ').slice(0, 4).join(' ');

// ---------------- attacks & moves ----------------
export function isAttacked(b: (Piece | null)[], sq: number, by: Color): boolean {
  const pawn = by === 'w' ? 'P' : 'p';
  // a white pawn attacks upward (towards row 0), so it sits below the square
  for (const off of by === 'w' ? [7, 9] : [-7, -9]) {
    const t = step(sq, off);
    if (t >= 0 && b[t] === pawn) return true;
  }
  const knight = by === 'w' ? 'N' : 'n', king = by === 'w' ? 'K' : 'k';
  for (const off of N_OFF) { const t = step(sq, off); if (t >= 0 && b[t] === knight) return true; }
  for (const off of K_OFF) { const t = step(sq, off); if (t >= 0 && b[t] === king) return true; }
  const [bish, rook, queen] = by === 'w' ? ['B', 'R', 'Q'] : ['b', 'r', 'q'];
  for (const off of DIAG) {
    let t = step(sq, off);
    while (t >= 0) { const pc = b[t]; if (pc) { if (pc === bish || pc === queen) return true; break; } t = step(t, off); }
  }
  for (const off of ORTH) {
    let t = step(sq, off);
    while (t >= 0) { const pc = b[t]; if (pc) { if (pc === rook || pc === queen) return true; break; } t = step(t, off); }
  }
  return false;
}

export function kingSquare(b: (Piece | null)[], c: Color) { return b.indexOf(c === 'w' ? 'K' : 'k'); }
export function inCheck(p: Position, c: Color = p.turn) {
  const k = kingSquare(p.board, c);
  return k >= 0 && isAttacked(p.board, k, c === 'w' ? 'b' : 'w');
}

function pseudoMoves(p: Position): Move[] {
  const out: Move[] = [], b = p.board, me = p.turn, them: Color = me === 'w' ? 'b' : 'w';
  const add = (from: number, to: number, extra: Partial<Move> = {}) => {
    const piece = b[from]!, captured = b[to] ?? undefined;
    if (typeOf(piece) === 'P' && (rowOf(to) === 0 || rowOf(to) === 7)) {
      for (const pr of ['Q', 'R', 'B', 'N']) out.push({ from, to, piece, captured, promo: (me === 'w' ? pr : pr.toLowerCase()) as Piece, ...extra });
    } else out.push({ from, to, piece, captured, ...extra });
  };
  for (let s = 0; s < 64; s++) {
    const pc = b[s];
    if (!pc || colorOf(pc) !== me) continue;
    const t = typeOf(pc);
    if (t === 'P') {
      const dir = me === 'w' ? -8 : 8, startRow = me === 'w' ? 6 : 1;
      const one = s + dir;
      if (one >= 0 && one < 64 && !b[one]) {
        add(s, one);
        if (rowOf(s) === startRow && !b[one + dir]) add(s, one + dir);
      }
      for (const off of me === 'w' ? [-9, -7] : [7, 9]) {
        const to = step(s, off);
        if (to < 0) continue;
        if (b[to] && colorOf(b[to]!) === them) add(s, to);
        else if (to === p.ep) out.push({ from: s, to, piece: pc, captured: me === 'w' ? 'p' : 'P', ep: true });
      }
    } else if (t === 'N' || t === 'K') {
      for (const off of t === 'N' ? N_OFF : K_OFF) {
        const to = step(s, off);
        if (to >= 0 && (!b[to] || colorOf(b[to]!) === them)) add(s, to);
      }
    } else {
      const dirs = t === 'B' ? DIAG : t === 'R' ? ORTH : [...DIAG, ...ORTH];
      for (const off of dirs) {
        let to = step(s, off);
        while (to >= 0) {
          if (b[to]) { if (colorOf(b[to]!) === them) add(s, to); break; }
          add(s, to);
          to = step(to, off);
        }
      }
    }
  }
  // castling: the king and rook are home, the squares between are empty and the king never crosses check
  const row = me === 'w' ? 56 : 0, k = me === 'w' ? 'K' : 'k', r = me === 'w' ? 'R' : 'r';
  if (b[row + 4] === k && !isAttacked(b, row + 4, them)) {
    const [kRight, qRight] = me === 'w' ? [p.castle.K, p.castle.Q] : [p.castle.k, p.castle.q];
    if (kRight && b[row + 7] === r && !b[row + 5] && !b[row + 6] && !isAttacked(b, row + 5, them) && !isAttacked(b, row + 6, them))
      out.push({ from: row + 4, to: row + 6, piece: k, castle: 'K' });
    if (qRight && b[row] === r && !b[row + 1] && !b[row + 2] && !b[row + 3] && !isAttacked(b, row + 3, them) && !isAttacked(b, row + 2, them))
      out.push({ from: row + 4, to: row + 2, piece: k, castle: 'Q' });
  }
  return out;
}

export function makeMove(p: Position, m: Move): Position {
  const b = p.board.slice();
  const me = p.turn;
  b[m.to] = m.promo ?? m.piece;
  b[m.from] = null;
  if (m.ep) b[m.to + (me === 'w' ? 8 : -8)] = null;
  if (m.castle) {
    const row = me === 'w' ? 56 : 0;
    if (m.castle === 'K') { b[row + 5] = b[row + 7]; b[row + 7] = null; } else { b[row + 3] = b[row]; b[row] = null; }
  }
  const castle = { ...p.castle };
  const touch = (s: number) => {
    if (s === 63) castle.K = false; if (s === 56) castle.Q = false;
    if (s === 7) castle.k = false; if (s === 0) castle.q = false;
    if (s === 60) { castle.K = false; castle.Q = false; }
    if (s === 4) { castle.k = false; castle.q = false; }
  };
  touch(m.from); touch(m.to);
  const pawn = typeOf(m.piece) === 'P';
  return {
    board: b, turn: me === 'w' ? 'b' : 'w', castle,
    ep: pawn && Math.abs(m.to - m.from) === 16 ? (m.to + m.from) / 2 : null,
    half: pawn || m.captured ? 0 : p.half + 1,
    full: me === 'b' ? p.full + 1 : p.full,
  };
}

export function legalMoves(p: Position): Move[] {
  return pseudoMoves(p).filter((m) => !inCheck(makeMove(p, m), p.turn));
}

export function perft(p: Position, depth: number): number {
  if (depth === 0) return 1;
  const ms = legalMoves(p);
  if (depth === 1) return ms.length;
  let n = 0;
  for (const m of ms) n += perft(makeMove(p, m), depth - 1);
  return n;
}

// ---------------- game state ----------------
export type Outcome =
  | { kind: 'checkmate'; winner: Color }
  | { kind: 'stalemate' | 'fifty' | 'material' | 'repetition' };

function insufficient(b: (Piece | null)[]): boolean {
  const rest = b.filter((x): x is Piece => !!x && typeOf(x) !== 'K');
  if (!rest.length) return true;
  if (rest.length === 1 && (typeOf(rest[0]) === 'N' || typeOf(rest[0]) === 'B')) return true;
  // only bishops, all on the same colour of square
  if (rest.every((x) => typeOf(x) === 'B')) {
    const shades = new Set(b.map((x, i) => (x && typeOf(x) === 'B' ? (rowOf(i) + fileOf(i)) % 2 : -1)).filter((v) => v >= 0));
    return shades.size === 1;
  }
  return false;
}

/** null while the game goes on. `history` = position keys so far, for threefold repetition. */
export function outcome(p: Position, history: string[] = []): Outcome | null {
  if (!legalMoves(p).length) return inCheck(p) ? { kind: 'checkmate', winner: p.turn === 'w' ? 'b' : 'w' } : { kind: 'stalemate' };
  if (p.half >= 100) return { kind: 'fifty' };
  if (insufficient(p.board)) return { kind: 'material' };
  const key = posKey(p);
  if (history.filter((k) => k === key).length >= 3) return { kind: 'repetition' };
  return null;
}

/** Standard algebraic notation for a legal move in position p. */
export function san(p: Position, m: Move): string {
  let s: string;
  if (m.castle) s = m.castle === 'K' ? 'O-O' : 'O-O-O';
  else {
    const t = typeOf(m.piece);
    const cap = m.captured ? 'x' : '';
    if (t === 'P') s = (cap ? 'abcdefgh'[fileOf(m.from)] : '') + cap + sqName(m.to) + (m.promo ? '=' + typeOf(m.promo) : '');
    else {
      const rivals = legalMoves(p).filter((o) => o.piece === m.piece && o.to === m.to && o.from !== m.from);
      let dis = '';
      if (rivals.length) {
        const sameFile = rivals.some((o) => fileOf(o.from) === fileOf(m.from));
        const sameRow = rivals.some((o) => rowOf(o.from) === rowOf(m.from));
        dis = !sameFile ? 'abcdefgh'[fileOf(m.from)] : !sameRow ? String(8 - rowOf(m.from)) : sqName(m.from);
      }
      s = t + dis + cap + sqName(m.to);
    }
  }
  const next = makeMove(p, m);
  if (inCheck(next)) s += legalMoves(next).length ? '+' : '#';
  return s;
}

// ---------------- search ----------------
const VALUE: Record<string, number> = { P: 100, N: 320, B: 330, R: 500, Q: 900, K: 0 };
// piece-square tables from White's side, row 0 = rank 8
const PST: Record<string, number[]> = {
  P: [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5,
    0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
  N: [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30,
    -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
  B: [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10,
    -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
  R: [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
  Q: [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5,
    0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
  K: [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30,
    -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20],
};
const K_END = [-50, -40, -30, -20, -20, -30, -40, -50, -30, -20, -10, 0, 0, -10, -20, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30,
  -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -30, 0, 0, 0, 0, -30, -30, -50, -30, -30, -30, -30, -30, -30, -50];

/** score from the side to move's point of view, in centipawns */
export function evaluate(p: Position): number {
  let score = 0, majors = 0;
  for (const pc of p.board) if (pc && typeOf(pc) !== 'K' && typeOf(pc) !== 'P') majors += VALUE[typeOf(pc)];
  const endgame = majors <= 1600;
  p.board.forEach((pc, s) => {
    if (!pc) return;
    const t = typeOf(pc), white = colorOf(pc) === 'w';
    const idx = white ? s : (7 - rowOf(s)) * 8 + fileOf(s);
    const table = t === 'K' && endgame ? K_END : PST[t];
    const v = VALUE[t] + table[idx];
    score += white ? v : -v;
  });
  return p.turn === 'w' ? score : -score;
}

const MATE = 100000;
function order(ms: Move[]): Move[] {
  const key = (m: Move) => (m.captured ? 10 * VALUE[typeOf(m.captured)] - VALUE[typeOf(m.piece)] + 1000 : 0) + (m.promo ? 800 : 0);
  return ms.sort((a, b) => key(b) - key(a));
}

interface Search { nodes: number; deadline: number; stop: boolean }
function quiesce(p: Position, alpha: number, beta: number, s: Search, depth: number): number {
  s.nodes++;
  const stand = evaluate(p);
  if (stand >= beta) return beta;
  if (alpha < stand) alpha = stand;
  if (depth <= 0) return alpha;
  for (const m of order(legalMoves(p).filter((x) => x.captured || x.promo))) {
    const v = -quiesce(makeMove(p, m), -beta, -alpha, s, depth - 1);
    if (v >= beta) return beta;
    if (v > alpha) alpha = v;
  }
  return alpha;
}
function negamax(p: Position, depth: number, alpha: number, beta: number, ply: number, s: Search): number {
  if ((++s.nodes & 1023) === 0 && Date.now() > s.deadline) s.stop = true;
  if (s.stop) return 0;
  const ms = legalMoves(p);
  if (!ms.length) return inCheck(p) ? -MATE + ply : 0;
  if (p.half >= 100) return 0;
  if (depth === 0) return quiesce(p, alpha, beta, s, 4);
  for (const m of order(ms)) {
    const v = -negamax(makeMove(p, m), depth - 1, -beta, -alpha, ply + 1, s);
    if (s.stop) return 0;
    if (v >= beta) return beta;
    if (v > alpha) alpha = v;
  }
  return alpha;
}

export type Level = 'easy' | 'medium' | 'hard';
export const LEVEL_DEPTH: Record<Level, number> = { easy: 1, medium: 2, hard: 4 };

/** Le Rigby's choice. `rand` is injectable for tests. Easy sometimes plays a casual move instead of the best. */
export function bestMove(p: Position, level: Level, rand: () => number = Math.random, timeMs = 2500): Move | null {
  const ms = order(legalMoves(p));
  if (!ms.length) return null;
  if (level === 'easy' && rand() < 0.3) return ms[Math.floor(rand() * ms.length)];
  const s: Search = { nodes: 0, deadline: Date.now() + timeMs, stop: false };
  let best: Move = ms[0];
  // among moves within a few centipawns of the best, one is picked at random so games vary
  const slack = level === 'hard' ? 5 : 20;
  // iterative deepening: keep the deepest fully searched answer
  for (let d = 1; d <= LEVEL_DEPTH[level]; d++) {
    let alpha = -Infinity, choice: Move | null = null;
    const scored: { m: Move; v: number }[] = [];
    for (const m of ms) {
      // the window still gives exact scores for moves close to the best; worse ones come back as alpha - slack
      const v = -negamax(makeMove(p, m), d - 1, -Infinity, -(alpha - slack), 1, s);
      if (s.stop) break;
      scored.push({ m, v });
      if (v > alpha) { alpha = v; choice = m; }
    }
    if (s.stop || !choice) break;
    const near = scored.filter((x) => x.v > alpha - slack);
    best = near[Math.floor(rand() * near.length)]?.m ?? choice;
    // search the best move first next iteration
    ms.splice(ms.indexOf(choice), 1); ms.unshift(choice);
  }
  return best;
}
