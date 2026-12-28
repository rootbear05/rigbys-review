import { describe, it, expect } from 'vitest';
import { parseFen, toFen, perft, legalMoves, makeMove, outcome, san, bestMove, START_FEN, sqIndex, type Position } from '@/features/minigames/chess/engine';

const play = (p: Position, ...sans: string[]) => sans.reduce((q, s) => {
  const m = legalMoves(q).find((x) => san(q, x).replace(/[+#]/, '') === s.replace(/[+#]/, ''));
  if (!m) throw new Error(`illegal ${s}`);
  return makeMove(q, m);
}, p);

describe('chess engine', () => {
  it('round-trips FEN', () => { expect(toFen(parseFen(START_FEN))).toBe(START_FEN); });
  it('perft from the start position', () => {
    const p = parseFen(START_FEN);
    expect(perft(p, 1)).toBe(20);
    expect(perft(p, 2)).toBe(400);
    expect(perft(p, 3)).toBe(8902);
  });
  it('perft on "kiwipete" (castling, en passant, promotion)', () => {
    const p = parseFen('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1');
    expect(perft(p, 1)).toBe(48);
    expect(perft(p, 2)).toBe(2039);
  });
  it('perft position 3 (en passant pins)', () => {
    const p = parseFen('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1');
    expect(perft(p, 3)).toBe(2812);
  });
  it('perft position 4 (promotions, castling through check)', () => {
    const p = parseFen('r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1');
    expect(perft(p, 2)).toBe(264);
  });
  it("detects fool's mate", () => {
    const p = play(parseFen(START_FEN), 'f3', 'e5', 'g4', 'Qh4');
    expect(outcome(p)).toEqual({ kind: 'checkmate', winner: 'b' });
  });
  it('detects stalemate and bare kings', () => {
    expect(outcome(parseFen('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'))).toEqual({ kind: 'stalemate' });
    expect(outcome(parseFen('7k/8/6K1/8/8/8/8/8 b - - 0 1'))).toEqual({ kind: 'material' });
  });
  it('writes SAN with castling, disambiguation and mate', () => {
    const p = parseFen('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
    const sans = legalMoves(p).map((m) => san(p, m));
    expect(sans).toContain('O-O');
    expect(sans).toContain('O-O-O');
    const q = parseFen('6k1/5ppp/8/8/8/8/8/R5RK w - - 0 1');
    expect(legalMoves(q).map((m) => san(q, m))).toContain('Rgb1');
    const mate = legalMoves(q).find((m) => m.from === sqIndex('a1') && m.to === sqIndex('a8'))!;
    expect(san(q, mate)).toBe('Ra8#');
  });
  it('finds mate in one at every level', () => {
    const p = parseFen('6k1/5ppp/8/8/8/8/8/R6K w - - 0 1');
    for (const lv of ['medium', 'hard'] as const) {
      const m = bestMove(p, lv, () => 0.99)!;
      expect([m.from, m.to]).toEqual([sqIndex('a1'), sqIndex('a8')]);
    }
  });
  it('takes a free queen', () => {
    const p = parseFen('4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1');
    const m = bestMove(p, 'medium', () => 0.5)!;
    expect(m.to).toBe(sqIndex('d5'));
  });
});
