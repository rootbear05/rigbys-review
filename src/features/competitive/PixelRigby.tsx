// Rigby redrawn as pixel art for the game-show stage: the expression photo is shrunk to a small grid,
// its colours are reduced, a dark 1-pixel outline is traced around him, and the result is scaled up with
// hard pixel edges. Each rival's colour comes from its CSS filter. Results are cached per sprite.
import { useEffect, useRef } from 'react';
import type { Expression } from '@/types';
import { EXPRESSION_MAP, SPRITE_FILES, type SpriteKey } from '@/features/companion/companionConfig';
import { RIGBY_SKINS } from '@/config/cosmetics';
import { VARIANTS } from '@/config/rigbyVariants';
import { VARIANT_ART } from '@/config/variantArt';
import { PAL } from '@/config/cosmeticArt';
import { placeParts } from '@/features/companion/variantGear';

export const GRID_W = 40;            // art pixels across
const COLOURS = 16;           // size of each sprite's palette
const OUTLINE = [27, 16, 34]; // #1b1022

/** Turns the shrunk photo into clean pixel art: a little extra contrast, a small palette chosen for this
 *  sprite (k-means), then lone stray pixels are folded into their neighbours so fur reads as flat
 *  areas of colour instead of speckle. Works in place on the solid pixels. */
function cleanColours(px: Uint8ClampedArray, solid: Uint8Array, w: number, h: number) {
  const idx: number[] = [];
  for (let i = 0; i < w * h; i++) if (solid[i]) idx.push(i);
  if (!idx.length) return;
  // contrast and a touch of saturation, so the small sprite doesn't look washed out
  const cols = idx.map((i) => {
    const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2];
    const l = 0.299 * r + 0.587 * g + 0.114 * b;
    const f = (v: number) => Math.max(0, Math.min(255, (l + (v - l) * 1.15 - 128) * 1.08 + 128));
    return [f(r), f(g), f(b)];
  });
  // k-means, seeded from evenly spaced brightness quantiles
  const dist2 = (c: number[], m: number[]) => (c[0] - m[0]) ** 2 * 0.3 + (c[1] - m[1]) ** 2 * 0.59 + (c[2] - m[2]) ** 2 * 0.11;
  // farthest-point seeding: start from the middle brightness, then keep adding the colour least like any
  // chosen so far, so small but distinct features (pink nose, tongue, dark eyes) get their own colour
  const k = Math.min(COLOURS, cols.length);
  const byL = [...cols].sort((a, b) => (a[0] + a[1] + a[2]) - (b[0] + b[1] + b[2]));
  let cent: number[][] = [[...byL[byL.length >> 1]]];
  const dmin = cols.map((c) => dist2(c, cent[0]));
  while (cent.length < k) {
    let far = 0;
    dmin.forEach((d, n) => { if (d > dmin[far]) far = n; });
    cent.push([...cols[far]]);
    cols.forEach((c, n) => { dmin[n] = Math.min(dmin[n], dist2(c, cols[far])); });
  }
  const assign = new Uint8Array(cols.length);
  const near = (c: number[]) => {
    let best = 0, bd = Infinity;
    cent.forEach((m, j) => { const d = (c[0] - m[0]) ** 2 * 0.3 + (c[1] - m[1]) ** 2 * 0.59 + (c[2] - m[2]) ** 2 * 0.11; if (d < bd) { bd = d; best = j; } });
    return best;
  };
  for (let it = 0; it < 10; it++) {
    const sum = cent.map(() => [0, 0, 0, 0]);
    cols.forEach((c, n) => { const j = near(c); assign[n] = j; sum[j][0] += c[0]; sum[j][1] += c[1]; sum[j][2] += c[2]; sum[j][3]++; });
    cent = cent.map((m, j) => (sum[j][3] ? [sum[j][0] / sum[j][3], sum[j][1] / sum[j][3], sum[j][2] / sum[j][3]] : m));
  }
  // despeckle: a pixel that none of its neighbours share joins the colour most of them have
  const lab = new Int16Array(w * h).fill(-1);
  idx.forEach((i, n) => { lab[i] = assign[n]; });
  for (let pass = 0; pass < 2; pass++) {
    const next = lab.slice();
    for (const i of idx) {
      const x = i % w, y = (i / w) | 0;
      const count = new Map<number, number>();
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const l = lab[yy * w + xx];
        if (l >= 0) count.set(l, (count.get(l) ?? 0) + 1);
      }
      if ((count.get(lab[i]) ?? 0) >= 1) continue;
      let best = lab[i], bc = 0;
      count.forEach((c, l) => { if (c > bc) { bc = c; best = l; } });
      // only fold it in if it's a similar shade, so features like eyes and the nose are never erased
      if (bc >= 4 && dist2(cent[best], cent[lab[i]]) < 1600) next[i] = best;
    }
    lab.set(next);
  }
  for (const i of idx) { const c = cent[lab[i]]; px[i * 4] = Math.round(c[0]); px[i * 4 + 1] = Math.round(c[1]); px[i * 4 + 2] = Math.round(c[2]); }
}

/** Width for a pixel sprite of `grid` art pixels shown at about `size` CSS px, chosen so every art pixel is a
 *  whole number of real screen pixels (also at 125% or 150% display scaling). `unit` is CSS px per art pixel. */
export function crispWidth(size: number, grid: number): { width: number; unit: number } {
  const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
  const k = Math.max(1, Math.round((size * dpr) / grid));
  const unit = k / dpr;
  return { width: grid * unit, unit };
}

const cache = new Map<SpriteKey, Promise<ImageData>>();

function load(src: string) {
  return new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
}

export function pixelate(key: SpriteKey): Promise<ImageData> {
  let p = cache.get(key);
  if (p) return p;
  p = load(SPRITE_FILES[key]).then((img) => {
    const w = GRID_W, h = Math.round((img.height / img.width) * GRID_W);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h);
    const px = d.data;
    const solid = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      const a = px[i * 4 + 3];
      if (a < 110) { px[i * 4 + 3] = 0; continue; }
      solid[i] = 1; px[i * 4 + 3] = 255;
    }
    cleanColours(px, solid, w, h);
    // outline: empty pixels touching the cat become dark
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (solid[i]) continue;
      const near = (x > 0 && solid[i - 1]) || (x < w - 1 && solid[i + 1]) || (y > 0 && solid[i - w]) || (y < h - 1 && solid[i + w]);
      if (near) { px.set([...OUTLINE, 255], i * 4); }
    }
    return d;
  });
  cache.set(key, p);
  return p;
}

const srcCache = new Map<SpriteKey, Promise<string>>();
/** The pixel-art sprite as an image URL (for the Pixel Rigby skin on the companion). */
export function pixelSpriteSrc(key: SpriteKey): Promise<string> {
  let p = srcCache.get(key);
  if (!p) {
    p = pixelate(key).then((d) => {
      const c = document.createElement('canvas'); c.width = d.width; c.height = d.height;
      c.getContext('2d')!.putImageData(d, 0, 0);
      return c.toDataURL('image/png');
    });
    srcCache.set(key, p);
  }
  return p;
}

// ---------------------------------------------------------------- variants on the stage
/** empty pixels around a stage sprite, so hats, collars and held tools fit; every rival gets the same room
 *  so they all stand at the same size */
export const PAD_X = 6, PAD_T = 14;
export const STAGE_W = GRID_W + PAD_X * 2;

/** a skin's CSS filter split into the colour part (baked into the pixels) and any glow (drop-shadow, which
 *  would blur the pixels if baked in, so it is applied to the canvas instead) */
export function splitFilter(f?: string): { base: string; glow: string } {
  const re = /drop-shadow\((?:[^()]|\([^()]*\))*\)/g;
  return { base: (f ?? '').replace(re, '').trim(), glow: (f?.match(re) ?? []).join(' ') };
}

const colourCache = new Map<string, number[]>();
function rgba(c: string): number[] {
  let v = colourCache.get(c);
  if (!v) {
    const m = c.match(/rgba?\(([^)]+)\)/);
    v = m ? m[1].split(',').map((x, i) => (i < 3 ? +x : Math.round(+x * 255))) : [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
    if (v.length < 4) v.push(255);
    colourCache.set(c, v);
  }
  return v;
}

const variantCache = new Map<string, Promise<ImageData>>();
/** The pixel Rigby for one expression, recoloured for a skin and wearing that variant's accessories, which
 *  are stamped pixel for pixel. Size: STAGE_W × (grid height + PAD_T). */
export function variantPixels(sprite: SpriteKey, skin = 'classic'): Promise<ImageData> {
  const key = `${sprite}|${skin}`;
  let p = variantCache.get(key);
  if (p) return p;
  p = pixelate(sprite).then((src) => {
    const W = STAGE_W, H = src.height + PAD_T;
    const t = document.createElement('canvas'); t.width = src.width; t.height = src.height;
    t.getContext('2d')!.putImageData(src, 0, 0);
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.imageSmoothingEnabled = false;
    const { base } = splitFilter(RIGBY_SKINS[skin]?.filter);
    if (base) g.filter = base;
    g.drawImage(t, PAD_X, PAD_T);
    g.filter = 'none';
    const d = g.getImageData(0, 0, W, H);
    const px = d.data;
    for (const part of placeParts(VARIANTS[skin]?.parts, sprite)) {
      const art = VARIANT_ART[part.art];
      const pal = { ...PAL, ...art.pal };
      art.rows.forEach((row, ry) => {
        const r = part.flip ? [...row].reverse().join('') : row;
        for (let rx = 0; rx < r.length; rx++) {
          const col = r[rx] === '.' ? undefined : pal[r[rx]];
          if (!col) continue;
          const x = part.x + rx + PAD_X, y = part.y + ry + PAD_T;
          if (x < 0 || y < 0 || x >= W || y >= H) continue;
          const [cr, cg, cb, ca] = rgba(col), i = (y * W + x) * 4;
          const a = ca / 255, under = px[i + 3] / 255, out = a + under * (1 - a);
          if (out <= 0) continue;
          px[i] = Math.round((cr * a + px[i] * under * (1 - a)) / out);
          px[i + 1] = Math.round((cg * a + px[i + 1] * under * (1 - a)) / out);
          px[i + 2] = Math.round((cb * a + px[i + 2] * under * (1 - a)) / out);
          px[i + 3] = Math.round(out * 255);
        }
      });
    }
    return d;
  });
  variantCache.set(key, p);
  return p;
}

/** A Rigby variant as stage pixel art: recoloured, wearing its accessories, sharp at any display scaling.
 *  `size` is the width of Rigby himself; the canvas is a little wider to leave room for his gear. */
export function PixelRigby({ expression, skin = 'classic', talking, size = 72 }: { expression: Expression; skin?: string; talking?: boolean; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const sprite = (EXPRESSION_MAP[expression] ?? EXPRESSION_MAP.neutral).sprite;
  useEffect(() => {
    let alive = true;
    variantPixels(sprite, skin).then((d) => {
      const c = ref.current;
      if (!alive || !c) return;
      c.width = d.width; c.height = d.height;
      c.getContext('2d')!.putImageData(d, 0, 0);
    }).catch(() => { /* image missing: leave blank */ });
    return () => { alive = false; };
  }, [sprite, skin]);
  // whole screen pixels per art pixel, so the sprite is sharp at any display scaling
  const { width, unit } = crispWidth((size * STAGE_W) / GRID_W, STAGE_W);
  const glow = splitFilter(RIGBY_SKINS[skin]?.filter).glow;
  return (
    <canvas ref={ref} className={`pixel-rigby ${talking ? 'talking' : ''} motion-${EXPRESSION_MAP[expression]?.motion ?? 'idle'}`}
      style={{ width, filter: glow || undefined, imageRendering: 'pixelated', ['--P' as string]: `${unit}px` }} aria-hidden />
  );
}
