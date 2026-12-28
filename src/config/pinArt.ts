// Original pixel art for pin-ups: hand-drawn sprites (in the cosmeticArt grid format) and small
// procedurally painted scenes (dithered skies, hills, a night city...). Scenes are drawn once on a
// canvas at 64x48 and cached as PNG data URLs.
import { pixelArt, type PixelSprite } from './cosmeticArt';

export const PIN_SPRITES: Record<string, { name: string; sprite: PixelSprite }> = {
  catloaf: { name: 'Cat loaf', sprite: { rows: [
    '....................', '..oo..........oo....', '.ogo.........ogo....', '.oggoooooooooggo....', 'oggggggggggggggo....',
    'oggwoggggggowggo....', 'oggoogggggggoogo....', 'ogggggpPpggggggo....', 'ogggggggggggggggoooo',
    'ogggglggggggglgggggo', 'oggggggggggggggggggo', 'ogglllgggggggglllggo', '.oooooooooooooooooo.', '....................'] } },
  matcha: { name: 'Matcha latte', sprite: { rows: [
    '....o..o..o.....', '...o..o..o......', '....o..o..o.....', '.oooooooooooo...', 'oGGGGGGGGGGGGo..',
    'oGGmmGGGGmmGGooo', 'oGGGmmmmmmGGGo.o', 'oGGGGGmmGGGGGo.o', '.oGGGGGGGGGGoooo', '.oGGGGGGGGGGo...',
    '..oGGGGGGGGo....', 'oonnnnnnnnnnoo..', '.oooooooooooo...'] } },
  lockedin: { name: 'Locked in', sprite: { rows: [
    '........................', '..oooooooo..............', '..ollllllo....oo...oo...', '..olbbbblo...ogo..ogo...',
    '..olbwbblo...oggoogggo..', '..olbbbblo..ogwoggwgo...', '..ollllllo..oggpPgggo...', '..oooooooo..oggggggo....',
    '....olo....oggggggggo...', '..oooooooo.oggggggggo...', '.ollllllllooggggggggo...', '.oooooooooooggggggggo...',
    'onnnnnnnnnnnnnnnnnnnnno.', 'oNNNNNNNNNNNNNNNNNNNNNo.', '.on..................no.', '.on..................no.',
    '.oo..................oo.'] } },
  mooncat: { name: 'Moon nap', sprite: { rows: [
    '....oooooo..........', '..ooyyyyyyo.........', '.oyyyyyoooo.........', '.oyyyyo.............', 'oyyyyo..............',
    'oyyyyo....oo...oo...', 'oyyyyo...omoo.omo...', 'oyyyyyo..ommmmmmmo..', '.oyyyyyoommwmmwmmo..', '.oyyyyyyommmpmmmmoo.',
    '..ooyyyyyommmmmmmmmo', '....ooyyyyommmmmmmmo', '......ooooooooooooo.'] } },
  thumbs: { name: 'Approved', sprite: { rows: [
    '......oo......oo....', '.....owo.....owo....', '.....owwoooooowwo...', '....owwwwwwwwwwwo...', '....owkwwwwwwkwwo...',
    '..oooowwwwpwwwwwwo..', '.oyyyowwwwwwwwwwwo..', '.oyyyowwwwwwwwwwwo..', 'oooyyyooowwwwwwwwo..', 'oyyyyyyyowwwwwwwo...',
    'oyyyyyyyowwwwwwwo...', 'oyyyyyyyowwwwwwwwo..', '.oooooooooooooooo...'] } },
};

/** A tiny seeded random so a scene is always painted the same way. */
function rng(seed: number) { return () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

type Ctx = CanvasRenderingContext2D;
const px = (g: Ctx, x: number, y: number, c: string, w = 1, h = 1) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
/** vertical dithered gradient through a list of colours */
function sky(g: Ctx, W: number, H: number, cols: string[]) {
  const bands = cols.length - 1;
  for (let y = 0; y < H; y++) {
    const t = (y / H) * bands, i = Math.min(bands - 1, Math.floor(t)), f = t - i;
    for (let x = 0; x < W; x++) px(g, x, y, f * 16 > BAYER[(y % 4) * 4 + (x % 4)] ? cols[i + 1] : cols[i]);
  }
}
function ridge(g: Ctx, W: number, H: number, base: number, amp: number, freq: number, phase: number, col: string, r: () => number) {
  for (let x = 0; x < W; x++) {
    const y = Math.round(base + Math.sin(x * freq + phase) * amp + Math.sin(x * freq * 2.7 + phase * 2) * amp * 0.35 + (r() < 0.15 ? 1 : 0));
    px(g, x, y, col, 1, H - y);
  }
}
function stars(g: Ctx, W: number, h: number, n: number, r: () => number, col = '#FFF6D8') {
  for (let i = 0; i < n; i++) px(g, Math.floor(r() * W), Math.floor(r() * h), r() < 0.2 ? '#F4E87C' : col);
}
function disc(g: Ctx, cx: number, cy: number, rad: number, col: string) {
  for (let y = -rad; y <= rad; y++) for (let x = -rad; x <= rad; x++) if (x * x + y * y <= rad * rad + rad * 0.6) px(g, cx + x, cy + y, col);
}

const SCENES: Record<string, { name: string; paint: (g: Ctx, W: number, H: number, r: () => number) => void }> = {
  sunset: { name: 'Tea hills sunset', paint: (g, W, H, r) => {
    sky(g, W, H * 0.7, ['#6B4F8A', '#C86B85', '#F4A97F', '#FCD9A0']);
    disc(g, 44, 26, 6, '#FFE9A8');
    ridge(g, W, H, 27, 3, 0.09, 1, '#8C6A9E', r);
    ridge(g, W, H, 31, 2.5, 0.13, 3, '#5E8C5A', r);
    ridge(g, W, H, 37, 2, 0.17, 0.5, '#43703F', r);
    for (let y = 38; y < H; y += 3) for (let x = (y % 2) * 2; x < W; x += 4) px(g, x, y, '#6FA05A', 2, 1);
  } },
  night_city: { name: 'Night city', paint: (g, W, H, r) => {
    sky(g, W, H, ['#14112A', '#2B2550', '#4A3C70', '#7A5A8C']);
    stars(g, W, 22, 30, r);
    disc(g, 50, 9, 4, '#FFF3C4'); disc(g, 52, 8, 3, '#2B2550');
    let x = 0;
    while (x < W) {
      const w = 5 + Math.floor(r() * 7), h = 12 + Math.floor(r() * 22);
      px(g, x, H - h, r() < 0.5 ? '#1D1A33' : '#25213F', w, h);
      for (let wy = H - h + 2; wy < H - 2; wy += 3) for (let wx = x + 1; wx < x + w - 1; wx += 2) if (r() < 0.35) px(g, wx, wy, r() < 0.8 ? '#F4D35E' : '#F29BB8');
      x += w + (r() < 0.3 ? 1 : 0);
    }
  } },
  sea: { name: 'Quiet sea', paint: (g, W, H, r) => {
    sky(g, W, H, ['#8FC7E8', '#6FA3CF', '#4F86B8', '#2E5A8A']);
    sky(g, W, Math.floor(H * 0.55), ['#8FC7E8', '#BFE3F2', '#FBE3E6']);
    for (const [cx, cy] of [[12, 8], [40, 5], [54, 14]]) { px(g, cx, cy, '#FFFFFF', 9, 2); px(g, cx + 2, cy - 1, '#FFFFFF', 5, 1); }
    for (let y = Math.floor(H * 0.55); y < H; y++) for (let x = 0; x < W; x++) if (r() < 0.05) px(g, x, y, '#DDEFF8', 2, 1);
    // little boat
    px(g, 22, 28, '#FFFFFF', 1, 6); px(g, 23, 29, '#F4F4F4', 3, 4); px(g, 18, 34, '#9A6B47', 9, 2); px(g, 19, 36, '#5E3D26', 7, 1);
  } },
  sakura: { name: 'Sakura hill', paint: (g, W, H, r) => {
    sky(g, W, H, ['#BFE3F2', '#E9F4F8', '#FBE3E6']);
    ridge(g, W, H, 36, 2, 0.08, 2, '#8DBA6E', r);
    px(g, 30, 22, '#5E3D26', 3, 15); px(g, 27, 26, '#5E3D26', 3, 1); px(g, 33, 24, '#5E3D26', 4, 1);
    for (let i = 0; i < 420; i++) {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 13;
      px(g, Math.round(31 + Math.cos(a) * d * 1.3), Math.round(17 + Math.sin(a) * d * 0.75), r() < 0.5 ? '#F29BB8' : r() < 0.6 ? '#F7B7CB' : '#FCD5E1');
    }
    for (let i = 0; i < 20; i++) px(g, Math.floor(r() * W), 26 + Math.floor(r() * 20), '#F7B7CB');
  } },
  rainy: { name: 'Rainy window', paint: (g, W, H, r) => {
    sky(g, W, H, ['#5E6E85', '#7D8CA3', '#9AA7B8']);
    for (let i = 0; i < 9; i++) { const x = Math.floor(r() * W); px(g, x, 20 + Math.floor(r() * 10), '#4A5568', 6, 30); }
    for (let i = 0; i < 26; i++) { const x = Math.floor(r() * W), y = Math.floor(r() * 34); px(g, x, y, '#F4D35E'); }
    for (let i = 0; i < 70; i++) { const x = Math.floor(r() * W), y = Math.floor(r() * H); px(g, x, y, 'rgba(220,235,255,.7)', 1, 3); }
    // window frame and a plant on the sill
    px(g, 0, 0, '#E8DCC4', W, 2); px(g, 0, 0, '#E8DCC4', 2, H); px(g, W - 2, 0, '#E8DCC4', 2, H); px(g, 31, 0, '#E8DCC4', 2, H); px(g, 0, 23, '#E8DCC4', W, 2);
    px(g, 0, H - 5, '#C9B48F', W, 5);
    px(g, 8, H - 10, '#C1502E', 6, 5); px(g, 9, H - 15, '#6AA84F', 1, 5); px(g, 11, H - 17, '#6AA84F', 1, 7); px(g, 12, H - 14, '#3F7A35', 2, 2); px(g, 7, H - 14, '#3F7A35', 2, 2);
  } },
  aurora: { name: 'Aurora peaks', paint: (g, W, H, r) => {
    sky(g, W, H, ['#0F1A2E', '#1E2E4A', '#3C3A6E', '#6B4F8A']);
    stars(g, W, 26, 34, r);
    for (let x = 0; x < W; x++) { const y = Math.round(10 + Math.sin(x * 0.12) * 4); for (let k = 0; k < 6; k++) if (r() < 0.7 - k * 0.1) px(g, x, y + k, k < 2 ? '#8FF0C0' : '#5ACBA0'); }
    for (const [cx, base, hgt, col] of [[14, 48, 26, '#3A4766'], [40, 48, 30, '#2C3754'], [60, 48, 20, '#3A4766']] as const) {
      for (let y = 0; y < hgt; y++) { const half = Math.round(y * 0.9); px(g, cx - half, base - hgt + y, y < 5 ? '#EEF3FA' : col, half * 2 + 1, 1); }
    }
  } },
};

const sceneCache = new Map<string, string>();
export const SCENE_IDS = Object.keys(SCENES);
export const sceneName = (id: string) => SCENES[id]?.name ?? id;

/** a painted scene as a PNG data URL (browser only) */
export function sceneSrc(id: string): string | null {
  const hit = sceneCache.get(id);
  if (hit) return hit;
  const s = SCENES[id];
  if (!s || typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = 64; c.height = 48;
  const g = c.getContext('2d')!;
  s.paint(g, 64, 48, rng(id.length * 9301 + id.charCodeAt(0) * 49297));
  const url = c.toDataURL('image/png');
  sceneCache.set(id, url);
  return url;
}

export function pinSpriteSrc(id: string) {
  const s = PIN_SPRITES[id];
  return s ? pixelArt(s.sprite) : null;
}
