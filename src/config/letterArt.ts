// Pixel letters for the pin-up boards: a 5×7 pixel font drawn like little magnet letters, with a dark
// outline and a soft drop shadow. Original glyphs; any colour from LETTER_COLORS.
import { pixelArt } from './cosmeticArt';

const G: Record<string, string> = {
  A: '.###.|#...#|#...#|#####|#...#|#...#|#...#', B: '####.|#...#|#...#|####.|#...#|#...#|####.',
  C: '.###.|#...#|#....|#....|#....|#...#|.###.', D: '####.|#...#|#...#|#...#|#...#|#...#|####.',
  E: '#####|#....|#....|####.|#....|#....|#####', F: '#####|#....|#....|####.|#....|#....|#....',
  G: '.###.|#...#|#....|#.###|#...#|#...#|.####', H: '#...#|#...#|#...#|#####|#...#|#...#|#...#',
  I: '#####|..#..|..#..|..#..|..#..|..#..|#####', J: '..###|...#.|...#.|...#.|#..#.|#..#.|.##..',
  K: '#...#|#..#.|#.#..|##...|#.#..|#..#.|#...#', L: '#....|#....|#....|#....|#....|#....|#####',
  M: '#...#|##.##|#.#.#|#.#.#|#...#|#...#|#...#', N: '#...#|##..#|#.#.#|#.#.#|#..##|#...#|#...#',
  O: '.###.|#...#|#...#|#...#|#...#|#...#|.###.', P: '####.|#...#|#...#|####.|#....|#....|#....',
  Q: '.###.|#...#|#...#|#...#|#.#.#|#..#.|.##.#', R: '####.|#...#|#...#|####.|#.#..|#..#.|#...#',
  S: '.####|#....|#....|.###.|....#|....#|####.', T: '#####|..#..|..#..|..#..|..#..|..#..|..#..',
  U: '#...#|#...#|#...#|#...#|#...#|#...#|.###.', V: '#...#|#...#|#...#|#...#|#...#|.#.#.|..#..',
  W: '#...#|#...#|#...#|#.#.#|#.#.#|#.#.#|.#.#.', X: '#...#|#...#|.#.#.|..#..|.#.#.|#...#|#...#',
  Y: '#...#|#...#|.#.#.|..#..|..#..|..#..|..#..', Z: '#####|....#|...#.|..#..|.#...|#....|#####',
  0: '.###.|#...#|#..##|#.#.#|##..#|#...#|.###.', 1: '..#..|.##..|..#..|..#..|..#..|..#..|.###.',
  2: '.###.|#...#|....#|...#.|..#..|.#...|#####', 3: '####.|....#|....#|.###.|....#|....#|####.',
  4: '...#.|..##.|.#.#.|#..#.|#####|...#.|...#.', 5: '#####|#....|####.|....#|....#|#...#|.###.',
  6: '.###.|#....|#....|####.|#...#|#...#|.###.', 7: '#####|....#|...#.|..#..|.#...|.#...|.#...',
  8: '.###.|#...#|#...#|.###.|#...#|#...#|.###.', 9: '.###.|#...#|#...#|.####|....#|....#|.###.',
  '!': '..#..|..#..|..#..|..#..|..#..|.....|..#..', '?': '.###.|#...#|....#|...#.|..#..|.....|..#..',
  '.': '.....|.....|.....|.....|.....|.##..|.##..', ':': '.....|.##..|.##..|.....|.##..|.##..|.....',
  '-': '.....|.....|.....|#####|.....|.....|.....', '+': '.....|..#..|..#..|#####|..#..|..#..|.....',
  '&': '.##..|#..#.|#.#..|.#...|#.#.#|#..#.|.##.#', "'": '..#..|..#..|.#...|.....|.....|.....|.....',
  '♥': '.....|.#.#.|#####|#####|.###.|..#..|.....', '★': '..#..|..#..|#####|.###.|.###.|.#.#.|#...#',
};
export const LETTER_CHARS = Object.keys(G);

export const LETTER_COLORS: { id: string; name: string; fill: string; outline?: string }[] = [
  { id: 'pink', name: 'Pink', fill: '#F29BB8' }, { id: 'red', name: 'Cherry', fill: '#E85D75' },
  { id: 'orange', name: 'Peach', fill: '#F4A261' }, { id: 'yellow', name: 'Lemon', fill: '#F4D35E' },
  { id: 'mint', name: 'Mint', fill: '#8FD3C7' }, { id: 'green', name: 'Matcha', fill: '#8BC07A' },
  { id: 'blue', name: 'Sky', fill: '#7FB3E6' }, { id: 'purple', name: 'Lilac', fill: '#B9A0E6' },
  { id: 'cream', name: 'Cream', fill: '#FBF7EC' }, { id: 'ink', name: 'Ink', fill: '#2b2233', outline: '#FBF7EC' },
];
/** the order 'rainbow' words cycle through */
export const RAINBOW = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink'];

const cache = new Map<string, { src: string; w: number; h: number }>();
/** The image for one character in one colour (null for characters the font doesn't have). */
export function letterArt(ch: string, color = 'pink') {
  const key = `${ch}|${color}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const glyph = G[ch.toUpperCase()] ?? G[ch];
  if (!glyph) return null;
  const c = LETTER_COLORS.find((x) => x.id === color) ?? LETTER_COLORS[0];
  const src = glyph.split('|');
  // 5×7 glyph + 1 px outline + 1 px shadow on the right and bottom
  const W = 8, H = 10;
  const fill = (x: number, y: number) => x >= 1 && y >= 1 && x <= 5 && y <= 7 && src[y - 1][x - 1] === '#';
  const grid: string[][] = Array.from({ length: H }, () => Array(W).fill('.'));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (fill(x, y)) grid[y][x] = 'x';
    else if ([-1, 0, 1].some((dy) => [-1, 0, 1].some((dx) => fill(x + dx, y + dy)))) grid[y][x] = 'o';
  }
  for (let y = H - 1; y >= 1; y--) for (let x = W - 1; x >= 1; x--) {
    if (grid[y][x] === '.' && grid[y - 1][x - 1] === 'o') grid[y][x] = 'z';
  }
  const a = pixelArt({ rows: grid.map((r) => r.join('')), pal: { x: c.fill, o: c.outline ?? '#2b2233', z: 'rgba(43,34,51,0.28)' } });
  cache.set(key, a);
  return a;
}
