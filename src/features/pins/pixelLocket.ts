// The heart locket frame as pixel art: a stepped gold heart with a dark outline, a light edge on the upper left,
// a darker edge on the lower right and a sparkle, hanging from a dotted pixel chain. The heart is worked out from
// the classic heart curve on a small grid, so it is perfectly symmetrical. The picture shows through the
// heart's window, which is cut with the same stepped pixels (a mask made of whole-pixel squares).
import { pixelArt } from '@/config/cosmeticArt';

const W = 26;     // heart width in art pixels
const HH = 23;    // heart height
const TOP = 7;    // chain rows above the heart
const H = TOP + HH;

const PAL = { o: '#2b2233', y: '#e8b730', e: '#fff0a8', Y: '#a8741e', d: '#7a5214', w: '#ffffff', c: '#c8902a' };

function build() {
  // inside test for each cell centre, on the curve (x² + y² − 1)³ − x²y³ ≤ 0
  const inside: boolean[][] = [];
  for (let py = 0; py < HH; py++) {
    inside.push([]);
    for (let px = 0; px < W; px++) {
      const x = (((px + 0.5) / W) * 2 - 1) * 1.16;
      const y = 1.24 - ((py + 0.5) / HH) * 2.3;
      inside[py].push((x * x + y * y - 1) ** 3 - x * x * y * y * y <= 0);
    }
  }
  // distance from the edge (steps through neighbours), so the rim can be drawn in rings
  const dist = inside.map((r) => r.map((v) => (v ? Infinity : 0)));
  for (let pass = 0; pass < 6; pass++) {
    for (let py = 0; py < HH; py++) for (let px = 0; px < W; px++) {
      if (!inside[py][px]) continue;
      const n = (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= HH ? 0 : dist[y][x]);
      dist[py][px] = Math.min(dist[py][px], n(px - 1, py) + 1, n(px + 1, py) + 1, n(px, py - 1) + 1, n(px, py + 1) + 1);
    }
  }
  const rows: string[] = [];
  const hole: [number, number][] = [];
  // chain: a dotted arc from one lobe of the heart to the other
  const chain = new Set<string>();
  const cx = (W - 1) / 2, rx = W * 0.25, ry = TOP + 1.5;
  for (let i = 0; i <= 40; i++) {
    const t = (i / 40) * Math.PI;
    chain.add(`${Math.round(cx - rx * Math.cos(t))},${Math.round(TOP + 1 - ry * Math.sin(t))}`);
  }
  for (let y = 0; y < TOP; y++) {
    let r = '';
    for (let x = 0; x < W; x++) r += chain.has(`${x},${y}`) ? ((x + y) % 2 ? 'c' : 'y') : '.';
    rows.push(r);
  }
  for (let py = 0; py < HH; py++) {
    let r = '';
    for (let px = 0; px < W; px++) {
      const d = dist[py][px];
      if (!inside[py][px]) { r += chain.has(`${px},${py + TOP}`) ? 'y' : '.'; continue; }
      const diag = (px - W / 2) + (py - HH / 2) * 1.1; // < 0: upper left, > 0: lower right
      if (d === 1) r += 'o';
      else if (d <= 3) r += diag < -9 ? 'e' : diag > 7 ? 'Y' : 'y';
      else if (d === 4) r += 'd';
      else { r += '.'; hole.push([px, py]); }
    }
    rows.push(r);
  }
  // a little sparkle on the upper left lobe
  const sy = TOP + 3, sx = Math.round(W * 0.22);
  rows[sy] = rows[sy].slice(0, sx) + 'w' + rows[sy].slice(sx + 1);
  const frame = pixelArt({ rows, pal: PAL });
  const rects = hole.map(([x, y]) => `<rect x="${x}" y="${y}" width="1" height="1"/>`).join('');
  const mask = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${HH}" shape-rendering="crispEdges"><g fill="#fff">${rects}</g></svg>`)}")`;
  return { src: frame.src, w: W, h: H, top: TOP, heart: HH, mask };
}

let cached: ReturnType<typeof build> | null = null;
export function pixelLocket() {
  cached ??= build();
  return cached;
}
