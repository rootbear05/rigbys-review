import { describe, it, expect } from 'vitest';
import { solvedCube, applyMove, applyMoves, isSolved, invert, scramble, moveFor, type Move } from '@/features/minigames/rubiks/cube';

describe('rubik model', () => {
  it('starts solved with 54 stickers', () => {
    const c = solvedCube();
    expect(c.length).toBe(54);
    expect(isSolved(c)).toBe(true);
  });
  it('each face turned 4 times returns to solved', () => {
    for (const f of ['U', 'D', 'R', 'L', 'F', 'B'] as Move[]) {
      let c = solvedCube();
      c = applyMove(c, f);
      expect(isSolved(c)).toBe(false);
      for (let i = 0; i < 3; i++) c = applyMove(c, f);
      expect(isSolved(c)).toBe(true);
    }
  });
  it('sexy move (R U R\' U\') has order 6', () => {
    const seq: Move[] = ['R', 'U', "R'", "U'"];
    let c = solvedCube();
    for (let i = 0; i < 6; i++) { c = applyMoves(c, seq); if (i < 5) expect(isSolved(c)).toBe(false); }
    expect(isSolved(c)).toBe(true);
  });
  it('scramble then inverse sequence solves', () => {
    const s = scramble(30);
    const c = applyMoves(solvedCube(), s);
    expect(isSolved(applyMoves(c, [...s].reverse().map(invert)))).toBe(true);
  });
  it('U moves front stickers to the left face', () => {
    const c = applyMove(solvedCube(), 'U');
    // the front edge sticker that was at (0,1,1) is now on the left face at (-1,1,0)
    const s = c.find((x) => x.color === 'F' && x.pos.join() === '-1,1,0');
    expect(s?.normal).toEqual([-1, 0, 0]);
  });
  it('middle slices turn and come back after four quarter turns', () => {
    for (const m of ['M', 'E', 'S'] as Move[]) {
      let c = applyMove(solvedCube(), m);
      expect(isSolved(c)).toBe(false);
      c = applyMoves(c, [m, m, m]);
      expect(isSolved(c)).toBe(true);
    }
  });
  it("R, L' and M' together turn the whole cube (still solved)", () => {
    expect(isSolved(applyMoves(solvedCube(), ['R', "L'", "M'"]))).toBe(true);
  });
  it('moveFor names the turn of any slice', () => {
    expect(moveFor(0, 1, -1)).toBe('R');
    expect(moveFor(0, 1, 1)).toBe("R'");
    expect(moveFor(1, 0, 1)).toBe('E');
    expect(moveFor(2, 0, 1)).toBe("S'");
  });
});
