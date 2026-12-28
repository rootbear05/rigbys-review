// Pixel-art tiles for the game-show stage, drawn as tiny SVGs (one rect per pixel run) and used as
// CSS backgrounds at a whole-number scale, so every pixel stays square and sharp.

type Palette = Record<string, string>;

/** rows of characters → an SVG data URI; '.' is transparent */
export function pixelTile(rows: string[], pal: Palette): string {
  const w = rows[0].length, h = rows.length;
  let rects = '';
  rows.forEach((row, y) => {
    let x = 0;
    while (x < w) {
      const ch = row[x];
      if (ch === '.' || !pal[ch]) { x++; continue; }
      let run = 1;
      while (x + run < w && row[x + run] === ch) run++;
      rects += `<rect x="${x}" y="${y}" width="${run}" height="1" fill="${pal[ch]}"/>`;
      x += run;
    }
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges">${rects}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

const CURTAIN: Palette = { L: '#d0566a', R: '#b02a42', r: '#8e1f33', d: '#5a1220', g: '#f2c94c', G: '#b8892a' };
const WOOD: Palette = { h: '#94603e', B: '#6b3f2a', b: '#4a2a1c', d: '#331c12' };
const BULB: Palette = { Y: '#fff7c2', y: '#f2c94c', o: '#7a5a16', D: '#5c4a2a', e: '#3a2e1a' };
const SKY: Palette = { a: '#2b1838', b: '#341d44' };

export const STAGE_TILES = {
  /** scalloped valance along the top, 8×6 */
  valance: pixelTile([
    'RRRRRRRR',
    'LRRRRRRL',
    'rRRRRRRr',
    'drRRRRrd',
    '.drRRrd.',
    '..dddd..',
  ], CURTAIN),
  /** curtain folds, 6×1 repeated down */
  curtain: pixelTile(['LRRrdr'], CURTAIN),
  /** gold tie-back band, 6×3 */
  tie: pixelTile(['GgggGg', 'gggggg', 'GgGgGG'], CURTAIN),
  /** stage floor planks, 16×8 */
  floor: pixelTile([
    'hhhhhhhhhhhhhhhh',
    'BBBBBBBdBBBBBBBB',
    'BBBBBBBdBBBBBBBB',
    'bbbbbbbbbbbbbbbb',
    'BBBBBBBBBBBBBBBd',
    'BBBBBBBBBBBBBBBd',
    'BBBBBBBBBBBBBBBd',
    'dddddddddddddddd',
  ], WOOD),
  /** marquee bulbs: a lit and an unlit bulb side by side (12×6), shifted to make them chase */
  bulbs: pixelTile([
    '.oooo..eeee.',
    'oyYYyo.eDDe.',
    'oYYYYo.eDDe.',
    'oYYYYo.eDDe.',
    'oyYYyo.eDDe.',
    '.oooo..eeee.',
  ], BULB),
  /** dithered night backdrop, 2×2 */
  dither: pixelTile(['ab', 'ba'], SKY),
  /** a pixel crown for the winner, 9×7 */
  crown: pixelTile([
    'o...o...o',
    'oYo.oYo.o',
    'oYYoYYYoo',
    'oYYYYYYYo',
    'oYrYYYrYo',
    'oYYYYYYYo',
    'ooooooooo',
  ], { ...BULB, r: '#e0466a' }),
};

/** A dithered spotlight cone (pixel art), w×h art pixels, brighter when `strong`. */
export function beamTile(w = 22, h = 56, strong = false): string {
  const rows: string[] = [];
  const c = (w - 1) / 2;
  for (let y = 0; y < h; y++) {
    const half = 1.2 + (y / h) * (c - 0.5);
    let row = '';
    for (let x = 0; x < w; x++) {
      const inside = Math.abs(x - c) <= half;
      const edge = Math.abs(x - c) > half - 1.4;
      // checkerboard dither, thinning out toward the edges and the bottom
      const dense = !edge && (strong || y < h * 0.7);
      row += inside && (dense || (x + y) % 2 === 0) ? ((x + y) % 2 === 0 || dense ? 'w' : '.') : '.';
    }
    rows.push(row);
  }
  return pixelTile(rows, { w: strong ? 'rgba(255,246,205,0.34)' : 'rgba(255,244,200,0.16)' });
}
