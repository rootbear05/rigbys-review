// "Le Rigby": Rigby's French cousin and the chess opponent. The pixel Rigby gets a beret, a curled
// moustache and a baguette, all original pixel art drawn into the same 40-pixel grid as the stage sprites.
// He is drawn with hard pixel edges at a whole number of screen pixels per art pixel, so he stays crisp.
import { useEffect, useRef } from 'react';
import { pixelate, GRID_W, crispWidth } from '@/features/competitive/PixelRigby';

const TOP = 6; // empty rows added above the sprite so the beret fits
const RGB = (hex: string) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16), 255];
const OUT = '#1b1022';
const BERET = '#2d3150', BERET_HI = '#4d557f', STALK = '#20233a';
const MOUSTACHE: Record<string, string> = { o: OUT, M: '#3a2418' };
const CRUST = '#d99a52', CRUST_HI = '#f2cc8a', SCORE = '#9c5f27', PAW = '#a08f7e', PAW_DK = '#6e5f52';

/** handlebar moustache between the nose and the mouth: in the photo the pink nose ends at about y 165 and the
 *  open mouth starts at about y 195, centred on x 192, which is rows 14–16 around x 16 of the 40-pixel grid */
const STACHE: [number, number, string[]] = [9, 14, [
  'o....ooooo....o',
  'oo.ooMMMMMoo.oo',
  '.oMMMMMoMMMMMo.',
  '..ooooo.ooooo..',
]];

let cache: Promise<ImageData> | null = null;
export function leRigbyImage(): Promise<ImageData> {
  cache ??= pixelate('neutral').then((src) => {
    const w = src.width, h = src.height + TOP;
    const d = new ImageData(w, h);
    d.data.set(src.data, TOP * w * 4);
    const put = (x: number, y: number, hex: string) => {
      if (x < 0 || y < 0 || x >= w || y >= h) return;
      d.data.set(RGB(hex), (y * w + x) * 4);
    };
    const shape = (inside: (x: number, y: number) => boolean, paint: (x: number, y: number) => string) => {
      const ins = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && inside(x, y);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (ins(x, y)) put(x, y, paint(x, y));
        else if (ins(x - 1, y) || ins(x + 1, y) || ins(x, y - 1) || ins(x, y + 1)) put(x, y, OUT);
      }
    };

    // baguette, held over the shoulder: a long loaf from the paw up past the right ear
    const [ax, ay, bx, by] = [22, 46 + TOP, 37, 13 + TOP];
    const len = Math.hypot(bx - ax, by - ay);
    const along = (x: number, y: number) => ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / (len * len);
    const dist = (x: number, y: number) => {
      const t = Math.max(0, Math.min(1, along(x, y)));
      return Math.hypot(x - (ax + t * (bx - ax)), y - (ay + t * (by - ay)));
    };
    shape((x, y) => dist(x, y) <= 1.6, (x, y) => {
      const t = along(x, y);
      const across = ((x - ax) * -(by - ay) + (y - ay) * (bx - ax)) / len; // side of the loaf the pixel is on
      if (across < -0.6) return CRUST_HI;
      return Math.round(t * len) % 5 === 0 && t > 0.08 && t < 0.92 ? SCORE : CRUST;
    });
    // the paw gripping it
    const [px, py] = [Math.round(ax + 0.32 * (bx - ax)), Math.round(ay + 0.32 * (by - ay))];
    shape((x, y) => Math.hypot(x - px, (y - py) * 1.15) <= 2.2, (_x, y) => (y > py ? PAW_DK : PAW));

    // moustache
    const [sx, sy, rows] = STACHE;
    rows.forEach((row, dy) => [...row].forEach((ch, dx) => { if (MOUSTACHE[ch]) put(sx + dx, sy + TOP + dy, MOUSTACHE[ch]); }));

    // beret: a wide, slightly tilted disc sitting on the head, with its little stalk on top
    const [cx, cy, rx, ry] = [17, 6.4, 12.5, 3.4];
    const tilt = (x: number) => cy + (x - cx) * 0.14;
    shape((x, y) => ((x - cx) / rx) ** 2 + ((y - tilt(x)) / ry) ** 2 <= 1,
      (x, y) => (y < tilt(x) - 1 && x < cx + 3 ? BERET_HI : BERET));
    put(cx, Math.floor(tilt(cx) - ry) - 1, STALK); put(cx + 1, Math.floor(tilt(cx) - ry) - 1, STALK);
    put(cx + 1, Math.floor(tilt(cx) - ry) - 2, STALK);
    return d;
  });
  return cache;
}

export function LeRigbySprite({ size = 120, talking = false, mood = 'idle' }: { size?: number; talking?: boolean; mood?: 'idle' | 'happy' | 'sad' }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let alive = true;
    leRigbyImage().then((d) => {
      const c = ref.current;
      if (!alive || !c) return;
      c.width = d.width; c.height = d.height;
      c.getContext('2d')!.putImageData(d, 0, 0);
    }).catch(() => { /* sprite missing: leave blank */ });
    return () => { alive = false; };
  }, []);
  const { width, unit } = crispWidth(size, GRID_W);
  return <canvas ref={ref} className={`pixel-rigby le-rigby ${talking ? 'talking' : ''} mood-${mood}`}
    style={{ width, imageRendering: 'pixelated', ['--P' as string]: `${unit}px` }} aria-hidden />;
}
