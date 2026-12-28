// Makes a photo of a page look like a clean sheet: even light, black letters on white paper.
const BIG = 2600;

export function canvasOf(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) throw new Error('This device ran out of memory for pictures.');
  return [c, g];
}

/** Evens out shadows, turns light-on-dark text around, and removes colour: much better results on photos. */
export function prepare(src: CanvasImageSource, sw: number, sh: number, turn = 0): HTMLCanvasElement {
  const scale = Math.max(sw, sh) > BIG ? BIG / Math.max(sw, sh) : Math.max(sw, sh) < 1300 ? Math.min(2.5, 1700 / Math.max(sw, sh)) : 1;
  const w = Math.round(sw * scale), h = Math.round(sh * scale);
  const flip = turn % 180 !== 0;
  const [c, g] = canvasOf(flip ? h : w, flip ? w : h);
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.imageSmoothingQuality = 'high';
  g.translate(c.width / 2, c.height / 2);
  g.rotate((turn * Math.PI) / 180);
  g.drawImage(src, -w / 2, -h / 2, w, h);
  g.setTransform(1, 0, 0, 1, 0, 0);
  const W = c.width, H = c.height;
  const img = g.getImageData(0, 0, W, H);
  const d = img.data;
  const gray = new Uint8ClampedArray(W * H);
  let sum = 0;
  for (let i = 0, j = 0; i < d.length; i += 4, j++) { gray[j] = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114; sum += gray[j]; }
  if (sum / gray.length < 105) for (let j = 0; j < gray.length; j++) gray[j] = 255 - gray[j];
  // brightness of the paper around each pixel, from a table of running sums
  const table = new Float64Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) { let row = 0; for (let x = 0; x < W; x++) { row += gray[y * W + x]; table[(y + 1) * (W + 1) + x + 1] = table[y * (W + 1) + x + 1] + row; } }
  const around = (x: number, y: number, r: number) => {
    const y0 = Math.max(0, y - r), y1 = Math.min(H, y + r + 1), x0 = Math.max(0, x - r), x1 = Math.min(W, x + r + 1);
    return (table[y1 * (W + 1) + x1] - table[y0 * (W + 1) + x1] - table[y1 * (W + 1) + x0] + table[y0 * (W + 1) + x0]) / ((x1 - x0) * (y1 - y0));
  };
  const r = Math.max(12, Math.round(Math.min(W, H) / 24));
  // the paper colour of each small tile is its most common shade: coloured title bars with light text are dark there
  const T = Math.max(8, Math.round(r / 2)), cols = Math.ceil(W / T), rows = Math.ceil(H / T);
  const bins = new Uint32Array(cols * rows * 32);
  for (let y = 0; y < H; y++) { const ty = Math.floor(y / T) * cols; for (let x = 0; x < W; x++) bins[(ty + Math.floor(x / T)) * 32 + (gray[y * W + x] >> 3)]++; }
  const paper = new Uint8Array(cols * rows);
  for (let ty = 0; ty < rows; ty++) for (let tx = 0; tx < cols; tx++) {
    let most = 0, at = 31;
    for (let b = 0; b < 32; b++) {
      let n = 0;
      for (let q = Math.max(0, ty - 1); q <= Math.min(rows - 1, ty + 1); q++) for (let k = Math.max(0, tx - 1); k <= Math.min(cols - 1, tx + 1); k++) n += bins[(q * cols + k) * 32 + b];
      if (n > most) { most = n; at = b; }
    }
    paper[ty * cols + tx] = at * 8 + 4;
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = gray[y * W + x];
      const dark = paper[Math.floor(y / T) * cols + Math.floor(x / T)];
      const v = dark < 125 ? Math.min(255, Math.max(0, 255 - ((p - dark) / Math.max(40, 235 - dark)) * 255)) : Math.min(255, Math.max(0, (p / Math.max(40, around(x, y, r))) * 235));
      const i = (y * W + x) * 4;
      d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}
