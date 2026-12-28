// Original pixel art for the widget board, drawn in code so it stays crisp at any size and
// follows the matcha palette: small still-life sprites, a time-of-day window scene, and a
// napping cat cut from your pet sprite sheet.
import { useEffect, useRef, type CSSProperties, type ReactElement } from 'react';
import { useSettings } from '@/stores/settingsStore';
import { fitPixelCanvas, watchPixelCanvas } from '@/utils/pixelCanvas';

export type Palette = Record<string, string>;

const BASE: Palette = {
  o: '#354936', // outline (theme text green, never black)
  w: '#FFFDF6', // white
  c: '#F5F1E6', // cream
  s: '#D9CFBA', // cream shade
  m: '#8FB06A', // matcha
  M: '#5E8C4F', // deep matcha
  f: '#DCE8C4', // foam
  l: '#7FA36A', // leaf
  L: '#3E6B35', // dark leaf
  d: '#6B4F2E', // stem / wood
  p: '#C98A5C', // terracotta
  P: '#E3A97E', // terracotta light
  r: '#C4675A', // berry red
  R: '#E39A8E', // pink
  g: '#7FA7C9', // sky blue
  b: '#A98BC4', // lavender
  y: '#F2D35B', // butter yellow
  Y: '#E9B949', // honey
  k: '#B7C4D6', // steam / mist
  n: '#9C7B5B', // brown
};

/** Pixel grids: one string per row, one char per pixel ('.' = empty). */
export const SPRITES = {
  latte: { art: [
    '....k...k.......',
    '.....k...k......',
    '....k...k.......',
    '................',
    '.oooooooooooo...',
    '.offffmmffffooo.',
    '.ofmmffffmmfo.o.',
    '.occcccccccco.o.',
    '.occcccccccco.o.',
    '.occcccccccsooo.',
    '..occcccccsso...',
    '..occcccccsso...',
    '...oocccsso.....',
    'oooooooooooooo..',
    '.osssssssssso...',
    '..oooooooooo....',
  ] },
  plant: { art: [
    '......l..l......',
    '....l.lllLl.l...',
    '...lllLlLlLll...',
    '..llLllLllLlll..',
    '..lLllllLllLll..',
    '...llLlLllLll...',
    '.....lLlLlL.....',
    '.......dd.......',
    '...oooooooooo...',
    '...oppppppppo...',
    '....oPpppppo....',
    '....oPpppppo....',
    '....oPpppppo....',
    '.....oPpppo.....',
    '.....oooooo.....',
    '................',
  ] },
  books: { art: [
    '................',
    '...oooooooooo...',
    '...orrrrrrrro...',
    '...orwwwwwwro...',
    '...oooooooooo...',
    '..oooooooooooo..',
    '..ommmmmmmmmmo..',
    '..omwwwwwwwwmo..',
    '..oooooooooooo..',
    '.oooooooooooo...',
    '.obbbbbbbbbbo...',
    '.obwwwwwwwwbo...',
    '.oooooooooooo...',
    '..ooooooooooooo.',
    '..oyyyyyyyyyyyo.',
    '..ooooooooooooo.',
  ] },
  cassette: { art: [
    '................',
    '.oooooooooooooo.',
    '.oRRRRRRRRRRRRo.',
    '.oRccccccccccRo.',
    '.oRcooo..ooocRo.',
    '.oRcowo..owocRo.',
    '.oRcooo..ooocRo.',
    '.oRccccccccccRo.',
    '.oRRRoooooRRRRo.',
    '.oRRosssssoRRRo.',
    '.oooooooooooooo.',
  ] },
  cloud: { art: [
    '......wwww......',
    '....wwwwwwww....',
    '...wwwwwwwwwww..',
    '.wwwwwwwwwwwwww.',
    'wwwwwwwwwwwwwwww',
    '.kkkkkkkkkkkkkk.',
  ] },
  sun: { art: [
    '.....y....',
    '..y.yyy.y.',
    '...yYYYy..',
    '.yyYYYYYyy',
    '..yYYYYYy.',
    '...yYYYy..',
    '..y.yyy.y.',
    '.....y....',
  ] },
  moon: { art: [
    '..cccc...',
    '.cccs....',
    'cccs.....',
    'cccs.....',
    'cccss....',
    '.ccccs..c',
    '..cccccc.',
  ] },
  mushroom: { art: [
    '...oooooo...',
    '..orrwrrro..',
    '.orwrrrrwro.',
    'orrrrwrrrrro',
    'oooooooooooo',
    '...occcco...',
    '...occcco...',
    '...oosso....',
  ] },
  heart: { art: [
    '.oo...oo.',
    'oRro.orro',
    'oRrrorrro',
    'orrrrrrro',
    '.orrrrro.',
    '..orrro..',
    '...oro...',
    '....o....',
  ] },
  sparkle: { art: [
    '...y...',
    '...y...',
    '..yYy..',
    'yyYwYyy',
    '..yYy..',
    '...y...',
    '...y...',
  ] },
} satisfies Record<string, { art: string[] }>;

export type SpriteName = keyof typeof SPRITES;

/** Renders any pixel grid as crisp SVG rectangles (runs of the same color are merged). */
export function PixelGrid({ art, scale = 3, palette, className, style, title }: {
  art: string[]; scale?: number; palette?: Palette; className?: string; style?: CSSProperties; title?: string;
}) {
  const pal = { ...BASE, ...palette };
  const w = Math.max(...art.map((r) => r.length)), h = art.length;
  const rects: ReactElement[] = [];
  art.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const ch = row[x];
      if (ch === '.' || !pal[ch]) { x++; continue; }
      let run = 1;
      while (row[x + run] === ch) run++;
      rects.push(<rect key={`${x}-${y}`} x={x} y={y} width={run} height={1} fill={pal[ch]} />);
      x += run;
    }
  });
  return (
    <svg className={className} style={style} width={w * scale} height={h * scale} viewBox={`0 0 ${w} ${h}`}
      shapeRendering="crispEdges" role={title ? 'img' : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      {rects}
    </svg>
  );
}

export function PixelSprite({ name, ...rest }: {
  name: SpriteName; scale?: number; palette?: Palette; className?: string; style?: CSSProperties; title?: string;
}) {
  return <PixelGrid art={SPRITES[name].art} {...rest} />;
}

// ---------------- time-of-day window scene ----------------
type RGB = [number, number, number];
const hex = (h: string): RGB => { const n = parseInt(h.replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const mixc = (a: RGB, b: RGB, t: number) => `rgb(${Math.round(a[0] + (b[0] - a[0]) * t)},${Math.round(a[1] + (b[1] - a[1]) * t)},${Math.round(a[2] + (b[2] - a[2]) * t)})`;

export type DayPhase = 'dawn' | 'day' | 'dusk' | 'night';
export function dayPhase(d = new Date()): DayPhase {
  const h = d.getHours() + d.getMinutes() / 60;
  if (h >= 5 && h < 7.5) return 'dawn';
  if (h >= 7.5 && h < 17) return 'day';
  if (h >= 17 && h < 19.5) return 'dusk';
  return 'night';
}

const SKIES: Record<DayPhase, { top: string; bottom: string; hills: [string, string, string] }> = {
  dawn: { top: '#E9B8A8', bottom: '#F7E3C4', hills: ['#B9C9A6', '#93AE80', '#6E8F5E'] },
  day: { top: '#8FB6D9', bottom: '#DCEBF2', hills: ['#BFD4A5', '#93B67A', '#5E8C4F'] },
  dusk: { top: '#8E7BB0', bottom: '#F0B98F', hills: ['#9DA88A', '#76876A', '#4F6347'] },
  night: { top: '#1E2A3A', bottom: '#3D4F5C', hills: ['#3E5244', '#2F4135', '#22312A'] },
};

function rng(seed: number) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

/**
 * A little window onto matcha hills: the sky follows the real time of day, clouds drift,
 * stars and fireflies come out at night. Low resolution, scaled up with crisp pixels.
 */
export function PixelScene({ className, style, phase: forced, words }: { className?: string; style?: CSSProperties; phase?: DayPhase; /** there is text in the upper left corner: sun and moon stay on the right */ words?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduced = useSettings((s) => s.settings.a11y.reducedMotion);
  useEffect(() => {
    const el = ref.current;
    const c2d = el?.getContext('2d');
    if (!el || !c2d) return;
    const cv: HTMLCanvasElement = el, ctx: CanvasRenderingContext2D = c2d;
    const W = 128, H = 72;
    let sized = false;
    const unwatch = watchPixelCanvas(cv, () => { sized = false; draw(performance.now()); });
    let raf = 0, last = 0, t0 = performance.now();
    const r = rng(11);
    const stars = Array.from({ length: 34 }, () => ({ x: Math.floor(r() * W), y: Math.floor(r() * H * 0.55), tw: r() * 6 }));
    const flies = Array.from({ length: 7 }, () => ({ x: r() * W, y: H * 0.6 + r() * H * 0.3, p: r() * 6 }));
    const clouds = Array.from({ length: 4 }, (_, i) => ({ x: r() * W, y: 6 + i * 7 + r() * 4, w: 14 + Math.floor(r() * 12), v: 0.6 + r() * 0.8 }));

    function draw(now: number) {
      if (!sized && !(sized = fitPixelCanvas(cv, ctx, W, H))) return;
      const ph = forced ?? dayPhase();
      const sky = SKIES[ph];
      const t = (now - t0) / 1000;
      const top = hex(sky.top), bottom = hex(sky.bottom);
      // dithered vertical gradient: alternate two bands on checker pixels
      const bands = 9;
      for (let y = 0; y < H; y++) {
        const v = (y / H) * bands, b = Math.floor(v), f = v - b;
        for (let x = 0; x < W; x++) {
          const useNext = f > 0.5 ? ((x + y) % 2 === 0 || f > 0.8) : ((x + y) % 2 === 0 && f > 0.25);
          ctx.fillStyle = mixc(top, bottom, Math.min(1, (b + (useNext ? 1 : 0)) / bands));
          ctx.fillRect(x, y, 1, 1);
        }
      }
      // stars
      if (ph === 'night' || ph === 'dusk') {
        for (const s of stars) {
          const on = ph === 'night' ? Math.sin(t * 1.5 + s.tw) > -0.6 : s.tw > 4;
          if (!on) continue;
          ctx.fillStyle = s.tw > 5 ? '#F2D35B' : '#EDF1E5';
          ctx.fillRect(s.x, s.y, 1, 1);
        }
      }
      // sun or moon follows the hour across the sky
      const hr = new Date().getHours() + new Date().getMinutes() / 60;
      const dayT = ph === 'night' ? (((hr + 24 - 19.5) % 24) / 9.5) : Math.min(1, Math.max(0, (hr - 5) / 14.5));
      // in a narrow frame the sides of the picture are cut off: it stays in the part that can be seen
      const m = ctx.getTransform(), left = Math.max(0, -m.e / m.a), seen = Math.min(W, (cv.width - m.e) / m.a) - left, above = Math.max(0, -m.f / m.d);
      const way = words ? 0.56 + dayT * 0.32 : (10 + dayT * (W - 26)) / W;
      const bx = Math.round(left + way * seen), by = Math.round(Math.max(above + 2, 26 - Math.sin(dayT * Math.PI) * 18));
      if (ph === 'night') {
        ctx.fillStyle = '#F5F1E6';
        ctx.fillRect(bx + 1, by, 5, 1); ctx.fillRect(bx, by + 1, 7, 5); ctx.fillRect(bx + 1, by + 6, 5, 1);
        ctx.fillStyle = sky.top; ctx.fillRect(bx + 3, by + 1, 4, 4); ctx.fillRect(bx + 4, by, 3, 1);
      } else {
        ctx.fillStyle = ph === 'day' ? '#F2D35B' : '#F3A86B';
        ctx.fillRect(bx + 1, by, 6, 8); ctx.fillRect(bx, by + 1, 8, 6);
        ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(bx + 2, by + 1, 2, 2);
      }
      // drifting clouds
      ctx.fillStyle = ph === 'night' ? 'rgba(180,195,205,.35)' : `rgba(255,253,246,${words ? 0.45 : 0.9})`; // paler behind white words
      for (const c of clouds) {
        const x = Math.round(((c.x + (reduced ? 0 : t * c.v)) % (W + c.w)) - c.w);
        ctx.fillRect(x + 3, c.y, c.w - 6, 1); ctx.fillRect(x + 1, c.y + 1, c.w - 2, 2); ctx.fillRect(x, c.y + 3, c.w, 2);
      }
      // three layers of rolling hills with tea rows
      sky.hills.forEach((col, i) => {
        ctx.fillStyle = col;
        const base = H * (0.5 + i * 0.14);
        for (let x = 0; x < W; x++) {
          const h = base + Math.sin(x / (22 - i * 5) + i * 2) * (6 - i) + Math.sin(x / 7 + i) * 1.2;
          ctx.fillRect(x, Math.round(h), 1, H);
        }
        ctx.fillStyle = 'rgba(255,255,255,.10)';
        for (let x = (i * 5) % 7; x < W; x += 7) ctx.fillRect(x, Math.round(base + 5 + i), 3, 1);
      });
      // little house with a lit window
      const hx = 92, hy = Math.round(H * 0.5 + 4);
      ctx.fillStyle = '#F5F1E6'; ctx.fillRect(hx, hy, 12, 8);
      ctx.fillStyle = '#C4675A'; ctx.fillRect(hx - 1, hy - 2, 14, 2); ctx.fillRect(hx + 1, hy - 4, 10, 2); ctx.fillRect(hx + 3, hy - 5, 6, 1);
      ctx.fillStyle = ph === 'night' || ph === 'dusk' ? '#F2D35B' : '#7FA7C9'; ctx.fillRect(hx + 2, hy + 2, 3, 3);
      ctx.fillStyle = '#6B4F2E'; ctx.fillRect(hx + 7, hy + 3, 3, 5);
      // fireflies
      if (ph === 'night') {
        for (const f of flies) {
          const a = Math.sin(t * 2 + f.p);
          if (a < 0) continue;
          ctx.fillStyle = `rgba(242,211,91,${0.4 + a * 0.6})`;
          ctx.fillRect(Math.round(f.x + Math.sin(t * 0.7 + f.p) * 3), Math.round(f.y + Math.cos(t * 0.5 + f.p) * 2), 1, 1);
        }
      }
    }
    const loop = (now: number) => {
      if (now - last > 120) { draw(now); last = now; } // ~8 fps is plenty for pixel art
      raf = requestAnimationFrame(loop);
    };
    if (reduced) { draw(performance.now()); const id = setInterval(() => draw(performance.now()), 60000); return () => { clearInterval(id); unwatch(); }; }
    raf = requestAnimationFrame(loop);
    const onVis = () => { if (document.hidden) cancelAnimationFrame(raf); else raf = requestAnimationFrame(loop); };
    document.addEventListener('visibilitychange', onVis);
    return () => { cancelAnimationFrame(raf); document.removeEventListener('visibilitychange', onVis); unwatch(); };
  }, [reduced, forced, words]);
  return <canvas ref={ref} className={`pixelated ${className ?? ''}`} style={style} aria-hidden />;
}

/** The pet cat asleep (row 7 of your 4×8 pet sprite sheet), gently breathing. */
export function NappingCat({ size = 96 }: { size?: number }) {
  return (
    <span className="napping-cat" aria-hidden style={{
      width: size, height: size,
      backgroundImage: 'url(assets/pet/cat-pixel.png)', imageRendering: 'pixelated',
      backgroundSize: `${size * 4}px ${size * 8}px`,
      backgroundPosition: `0 ${-size * 7}px`,
      ['--cat-size' as string]: `${size}px`,
    }} />
  );
}
