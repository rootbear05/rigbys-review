// Exact 3×3 cube model: 54 stickers, each with an integer cubie position and a face normal.
// Moves rotate integer vectors, so the state never drifts.
export type Vec = [number, number, number];
export type Face = 'U' | 'D' | 'R' | 'L' | 'F' | 'B';
export interface Sticker { pos: Vec; normal: Vec; color: Face }
/** the six faces plus the three middle slices (M follows L, E follows D, S follows F) */
export type Layer = Face | 'M' | 'E' | 'S';
export type Move = `${Layer}${'' | "'" | '2'}`;

export const FACE_NORMAL: Record<Face, Vec> = { U: [0, 1, 0], D: [0, -1, 0], R: [1, 0, 0], L: [-1, 0, 0], F: [0, 0, 1], B: [0, 0, -1] };
/** axis index and the rotation sign (+1 = +90° right-hand) for a clockwise quarter turn of each face */
export const FACE_TURN: Record<Layer, { axis: 0 | 1 | 2; layer: number; sign: 1 | -1 }> = {
  U: { axis: 1, layer: 1, sign: -1 }, D: { axis: 1, layer: -1, sign: 1 },
  R: { axis: 0, layer: 1, sign: -1 }, L: { axis: 0, layer: -1, sign: 1 },
  F: { axis: 2, layer: 1, sign: -1 }, B: { axis: 2, layer: -1, sign: 1 },
  M: { axis: 0, layer: 0, sign: 1 }, E: { axis: 1, layer: 0, sign: 1 }, S: { axis: 2, layer: 0, sign: -1 },
};

/** the move that turns the slice at `layer` on `axis` by +90° (sign 1) or −90° (sign −1) about that axis */
export function moveFor(axis: 0 | 1 | 2, layer: number, sign: 1 | -1): Move {
  const name = (Object.keys(FACE_TURN) as Layer[]).find((k) => FACE_TURN[k].axis === axis && FACE_TURN[k].layer === layer)!;
  return (FACE_TURN[name].sign === sign ? name : `${name}'`) as Move;
}

export function solvedCube(): Sticker[] {
  const out: Sticker[] = [];
  (Object.keys(FACE_NORMAL) as Face[]).forEach((f) => {
    const n = FACE_NORMAL[f];
    const ax = n.findIndex((v) => v !== 0);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const others = [0, 1, 2].filter((i) => i !== ax);
      const pos: Vec = [0, 0, 0];
      pos[ax] = n[ax]; pos[others[0]] = a; pos[others[1]] = b;
      out.push({ pos, normal: [...n] as Vec, color: f });
    }
  });
  return out;
}

export function rotateVec(v: Vec, axis: 0 | 1 | 2, sign: 1 | -1): Vec {
  const [x, y, z] = v;
  if (axis === 0) return sign > 0 ? [x, -z, y] : [x, z, -y];
  if (axis === 1) return sign > 0 ? [z, y, -x] : [-z, y, x];
  return sign > 0 ? [-y, x, z] : [y, -x, z];
}

export function parseMove(m: Move): { face: Layer; turns: 1 | 2 | 3 } {
  const face = m[0] as Layer;
  return { face, turns: m.endsWith('2') ? 2 : m.endsWith("'") ? 3 : 1 };
}

export function applyMove(state: Sticker[], m: Move): Sticker[] {
  const { face, turns } = parseMove(m);
  const { axis, layer, sign } = FACE_TURN[face];
  return state.map((s) => {
    if (s.pos[axis] !== layer) return s;
    let pos = s.pos, normal = s.normal;
    for (let i = 0; i < turns; i++) { pos = rotateVec(pos, axis, sign); normal = rotateVec(normal, axis, sign); }
    return { ...s, pos, normal };
  });
}

export function applyMoves(state: Sticker[], moves: Move[]): Sticker[] {
  return moves.reduce(applyMove, state);
}

export function invert(m: Move): Move {
  const { face, turns } = parseMove(m);
  return (turns === 2 ? `${face}2` : turns === 1 ? `${face}'` : face) as Move;
}

export function isSolved(state: Sticker[]): boolean {
  const byFace = new Map<string, Face>();
  for (const s of state) {
    const k = s.normal.join(',');
    const c = byFace.get(k);
    if (c && c !== s.color) return false;
    byFace.set(k, s.color);
  }
  return true;
}

export function scramble(n = 22, r: () => number = Math.random): Move[] {
  const faces: Face[] = ['U', 'D', 'R', 'L', 'F', 'B'];
  const opposite: Record<Face, Face> = { U: 'D', D: 'U', R: 'L', L: 'R', F: 'B', B: 'F' };
  const out: Move[] = [];
  let last: Face | null = null, prev: Face | null = null;
  while (out.length < n) {
    const f = faces[Math.floor(r() * 6)];
    if (f === last || (f === prev && opposite[f] === last)) continue;
    out.push(`${f}${['', "'", '2'][Math.floor(r() * 3)]}` as Move);
    prev = last; last = f;
  }
  return out;
}

/** Sticker color lookup for rendering: key = "x,y,z|nx,ny,nz". */
export function colorMap(state: Sticker[]): Map<string, Face> {
  return new Map(state.map((s) => [`${s.pos.join(',')}|${s.normal.join(',')}`, s.color]));
}
