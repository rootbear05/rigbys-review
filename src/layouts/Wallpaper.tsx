// Procedural pixel-art wallpapers (original artwork generated at runtime, crisp at any size).
import { useEffect, useRef } from 'react';
import { useSettings } from '@/stores/settingsStore';
import { rng } from '@/utils';
import { fitPixelCanvas, watchPixelCanvas } from '@/utils/pixelCanvas';

const W = 320;
const H = 180;

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mix(a: [number, number, number], b: [number, number, number], t: number): string {
  return `rgb(${Math.round(a[0] + (b[0] - a[0]) * t)},${Math.round(a[1] + (b[1] - a[1]) * t)},${Math.round(a[2] + (b[2] - a[2]) * t)})`;
}
function cssVar(name: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#A8B89A';
}

// Value noise for organic patches
function noise2(seed: number) {
  const r = rng(seed);
  const grid: number[][] = Array.from({ length: 12 }, () => Array.from({ length: 20 }, () => r()));
  return (x: number, y: number) => {
    const gx = (x / W) * 19, gy = (y / H) * 11;
    const x0 = Math.floor(gx), y0 = Math.floor(gy);
    const fx = gx - x0, fy = gy - y0;
    const s = (t: number) => t * t * (3 - 2 * t);
    const v = (i: number, j: number) => grid[Math.min(11, j)][Math.min(19, i)];
    const a = v(x0, y0) + (v(x0 + 1, y0) - v(x0, y0)) * s(fx);
    const b = v(x0, y0 + 1) + (v(x0 + 1, y0 + 1) - v(x0, y0 + 1)) * s(fx);
    return a + (b - a) * s(fy);
  };
}

function drawMeadow(ctx: CanvasRenderingContext2D) {
  const base = hexToRgb(cssVar('--c-primary'));
  const dark = hexToRgb(cssVar('--c-primary-dark'));
  const light = hexToRgb(cssVar('--c-highlight'));
  const n = noise2(7);
  const n2 = noise2(91);
  const r = rng(3);
  // vignette-ish darker edges, lighter clearing in the middle like a forest meadow
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dx = (x - W / 2) / (W / 2), dy = (y - H / 2) / (H / 2);
      const edge = Math.min(1, Math.sqrt(dx * dx * 0.8 + dy * dy * 1.1));
      const v = n(x, y) * 0.55 + n2(x * 2 % W, y * 2 % H) * 0.25 + edge * 0.55;
      const dither = ((x + y) % 2) * 0.06 + (r() - 0.5) * 0.04;
      const t = v + dither;
      let c: string;
      if (t < 0.55) c = mix(base, light, 0.35);
      else if (t < 0.7) c = mix(base, light, 0.12);
      else if (t < 0.85) c = mix(base, dark, 0.25);
      else if (t < 1.0) c = mix(base, dark, 0.5);
      else c = mix(base, dark, 0.75);
      ctx.fillStyle = c;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  // grass tufts
  for (let i = 0; i < 70; i++) {
    const x = Math.floor(r() * W), y = Math.floor(r() * H);
    ctx.fillStyle = mix(base, light, 0.65);
    ctx.fillRect(x, y, 1, 2); ctx.fillRect(x + 2, y - 1, 1, 3); ctx.fillRect(x + 4, y, 1, 2);
  }
  // tiny flowers
  for (let i = 0; i < 18; i++) {
    const x = Math.floor(r() * W), y = Math.floor(r() * H);
    ctx.fillStyle = i % 3 ? '#FFF6E0' : '#F2C6CF';
    ctx.fillRect(x, y, 1, 1); ctx.fillRect(x - 1, y, 1, 1); ctx.fillRect(x + 1, y, 1, 1); ctx.fillRect(x, y - 1, 1, 1);
    ctx.fillStyle = '#E9C46A'; ctx.fillRect(x, y, 1, 1);
  }
}

function drawSky(ctx: CanvasRenderingContext2D) {
  const top: [number, number, number] = [134, 170, 214];
  const bottom: [number, number, number] = [205, 223, 236];
  for (let y = 0; y < H; y++) {
    ctx.fillStyle = mix(top, bottom, y / H);
    ctx.fillRect(0, y, W, 1);
  }
  const n = noise2(42);
  // halftone clouds: dot size grows with cloud density
  for (let y = 2; y < H; y += 4) {
    for (let x = 2 + ((y / 4) % 2) * 2; x < W; x += 4) {
      const d = n(x, y) * 1.4 - 0.55 + (1 - y / H) * 0.1;
      if (d <= 0) continue;
      const size = Math.min(3, Math.round(d * 4));
      if (!size) continue;
      ctx.fillStyle = `rgba(255,255,255,${Math.min(1, 0.5 + d)})`;
      ctx.fillRect(x - Math.floor(size / 2), y - Math.floor(size / 2), size, size);
    }
  }
}

function drawPattern(ctx: CanvasRenderingContext2D, kind: string) {
  const a = cssVar('--c-primary'), b = cssVar('--c-highlight'), c = cssVar('--c-secondary');
  ctx.fillStyle = b; ctx.fillRect(0, 0, W, H);
  if (kind === 'checker') {
    for (let y = 0; y < H; y += 10) for (let x = 0; x < W; x += 10) {
      const on = ((x + y) / 10) % 2 === 0;
      ctx.fillStyle = on ? a : c; ctx.globalAlpha = on ? 0.6 : 0.4; ctx.fillRect(x, y, 10, 10);
    }
    ctx.globalAlpha = 1;
  } else if (kind === 'dots') {
    ctx.fillStyle = a;
    for (let y = 4; y < H; y += 12) for (let x = (y / 12) % 2 ? 10 : 4; x < W; x += 12) ctx.fillRect(x, y, 3, 3);
  } else if (kind === 'stripes') {
    ctx.fillStyle = c;
    for (let x = -H; x < W; x += 14) for (let y = 0; y < H; y++) ctx.fillRect(x + y, y, 6, 1);
  } else if (kind === 'hills') {
    const sky1 = hexToRgb('#F2C6A0'), sky2 = hexToRgb(cssVar('--c-highlight'));
    for (let y = 0; y < H; y++) { ctx.fillStyle = mix(sky1, sky2, y / H); ctx.fillRect(0, y, W, 1); }
    const layers = [cssVar('--c-secondary'), cssVar('--c-primary'), cssVar('--c-primary-dark')];
    layers.forEach((col, i) => {
      ctx.fillStyle = col;
      for (let x = 0; x < W; x++) {
        const h = H * (0.45 + i * 0.15) + Math.sin(x / (30 - i * 6) + i) * (10 - i * 2) + Math.sin(x / 11 + i * 3) * 2;
        ctx.fillRect(x, Math.round(h), 1, H);
      }
      // tea bush rows
      ctx.fillStyle = 'rgba(255,255,255,.12)';
      for (let x = (i * 7) % 9; x < W; x += 9) ctx.fillRect(x, Math.round(H * (0.5 + i * 0.15)) + 6, 4, 1);
    });
  } else if (kind === 'stars') {
    for (let y = 0; y < H; y++) { ctx.fillStyle = mix([28, 38, 32], [53, 73, 54], y / H); ctx.fillRect(0, y, W, 1); }
    const r = rng(5);
    for (let i = 0; i < 140; i++) {
      ctx.fillStyle = r() > 0.85 ? '#E9C46A' : '#EDF1E5';
      const x = Math.floor(r() * W), y = Math.floor(r() * H);
      ctx.fillRect(x, y, 1, 1);
      if (r() > 0.92) { ctx.fillRect(x - 1, y, 3, 1); ctx.fillRect(x, y - 1, 1, 3); }
    }
  } else {
    ctx.fillStyle = cssVar('--c-desktop'); ctx.fillRect(0, 0, W, H);
  }
}

export function Wallpaper() {
  const { wallpaper, customWallpaper, theme } = useSettings((s) => s.settings);
  const highContrast = useSettings((s) => s.settings.a11y.highContrast);
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || wallpaper === 'custom') return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let id = 0;
    const draw = () => {
      cancelAnimationFrame(id);
      // wait a frame so theme CSS variables are applied
      id = requestAnimationFrame(() => {
        if (!fitPixelCanvas(canvas, ctx, W, H)) return;
        if (wallpaper === 'meadow') drawMeadow(ctx);
        else if (wallpaper === 'sky') drawSky(ctx);
        else drawPattern(ctx, wallpaper);
      });
    };
    draw();
    const unwatch = watchPixelCanvas(canvas, draw);
    return () => { cancelAnimationFrame(id); unwatch(); };
  }, [wallpaper, theme, highContrast]);

  if (wallpaper === 'custom' && customWallpaper) {
    return <div className="wallpaper" style={{ backgroundImage: `url(${customWallpaper})`, backgroundSize: 'cover', backgroundPosition: 'center' }} />;
  }
  return <canvas ref={ref} className="wallpaper" aria-hidden />;
}

export const WALLPAPERS: { id: string; name: string; item?: string }[] = [
  { id: 'meadow', name: 'Matcha meadow' },
  { id: 'sky', name: 'Halftone sky' },
  { id: 'plain', name: 'Plain' },
  { id: 'checker', name: 'Gingham', item: 'wp_checker' },
  { id: 'dots', name: 'Polka dots', item: 'wp_dots' },
  { id: 'stripes', name: 'Candy stripes', item: 'wp_stripes' },
  { id: 'hills', name: 'Tea hills', item: 'wp_hills' },
  { id: 'stars', name: 'Starry night', item: 'wp_stars' },
];
