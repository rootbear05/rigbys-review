// Original 16 × 16 pixel-art chess pieces. o = outline, f = fill, h = highlight, s = shade.
import type { ReactElement } from 'react';
import type { Piece } from './engine';

export const PIECE_ART: Record<'P' | 'N' | 'B' | 'R' | 'Q' | 'K', string[]> = {
  P: [
    '................',
    '................',
    '................',
    '......oooo......',
    '.....ohhffo.....',
    '.....ohfffo.....',
    '.....offfso.....',
    '......offo......',
    '.....offffo.....',
    '......offo......',
    '......ohfo......',
    '.....ohffso.....',
    '....ohfffffo....',
    '...ohffffffso...',
    '...oooooooooo...',
    '................',
  ],
  N: [
    '................',
    '......oo.oo.....',
    '.....ohfofho....',
    '....ohffffffo...',
    '...ohfoffffffo..',
    '..ohffffffffffo.',
    '..offfoofffffso.',
    '...ooo.offfffso.',
    '......offfffso..',
    '.....ohffffso...',
    '.....ohffffso...',
    '....ohfffffso...',
    '....oooooooooo..',
    '...ohffffffffso.',
    '...oooooooooooo.',
    '................',
  ],
  B: [
    '................',
    '.......oo.......',
    '......ohfo......',
    '.......oo.......',
    '......ohfo......',
    '.....ohffoo.....',
    '....ohffoffo....',
    '....ohfoffso....',
    '....ohffffso....',
    '.....offffo.....',
    '......offo......',
    '.....oooooo.....',
    '....ohffffso....',
    '...oooooooooo...',
    '...ohffffffso...',
    '...oooooooooo...',
  ],
  R: [
    '................',
    '...ooo.oo.ooo...',
    '...ohfoffofso...',
    '...ohffffffso...',
    '...oooooooooo...',
    '....ohffffso....',
    '....ohffffso....',
    '....ohffffso....',
    '....ohffffso....',
    '....ohffffso....',
    '....ohffffso....',
    '...oooooooooo...',
    '...ohffffffso...',
    '..oooooooooooo..',
    '..ohffffffffso..',
    '..oooooooooooo..',
  ],
  Q: [
    '................',
    '..o....oo....o..',
    '.ofo..ohfo..ofo.',
    '..o....oo....o..',
    '..oo..offo..oo..',
    '..ofo.offo.ofo..',
    '..offoffffoffo..',
    '..ohfffffffffo..',
    '...ohffffffso...',
    '...ohffffffso...',
    '....offffffo....',
    '....oooooooo....',
    '...ohffffffso...',
    '..oooooooooooo..',
    '..ohffffffffso..',
    '..oooooooooooo..',
  ],
  K: [
    '.......oo.......',
    '......ohfo......',
    '.....oohfoo.....',
    '.....ohfffo.....',
    '......ohfo......',
    '..oooo.oo.oooo..',
    '.ohfffooooffffo.',
    '.ohffffffffffso.',
    '.ohffffffffffso.',
    '..ohfffffffffo..',
    '...offffffffo...',
    '....oooooooo....',
    '...ohffffffso...',
    '..oooooooooooo..',
    '..ohffffffffso..',
    '..oooooooooooo..',
  ],
};

const SIDE = {
  w: { o: '#1b1022', f: '#f6e7cb', h: '#ffffff', s: '#cdb48d' },
  b: { o: '#1b1022', f: '#4b3a57', h: '#77628a', s: '#2b2133' },
};

/** one piece as crisp SVG rects (one rect per run of same-colour pixels) */
export function PieceSprite({ piece, className = '' }: { piece: Piece; className?: string }) {
  const white = piece === piece.toUpperCase();
  const pal = SIDE[white ? 'w' : 'b'];
  const art = PIECE_ART[piece.toUpperCase() as keyof typeof PIECE_ART];
  const rects: ReactElement[] = [];
  art.forEach((row, y) => {
    let x = 0;
    while (x < 16) {
      const ch = row[x];
      let run = 1;
      while (x + run < 16 && row[x + run] === ch) run++;
      const fill = pal[ch as keyof typeof pal];
      if (fill) rects.push(<rect key={`${x}-${y}`} x={x} y={y} width={run} height={1} fill={fill} />);
      x += run;
    }
  });
  return <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={`chess-piece ${className}`} aria-hidden>{rects}</svg>;
}
