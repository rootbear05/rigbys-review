// Crisp pixel-art canvases. Instead of drawing at a tiny size and letting CSS stretch the canvas (which
// squashes pixels out of square and makes some wider than others), the canvas is sized to the screen's real
// device pixels and the art is drawn through a whole-number scale that covers the box, centred. Every art
// pixel is then the same size and perfectly sharp on any screen density.

/** Fit `cv` to its box and set up `ctx` so drawing in art coordinates (0..w, 0..h) fills it crisply.
 *  Returns false if the canvas has no size yet. */
export function fitPixelCanvas(cv: HTMLCanvasElement, ctx: CanvasRenderingContext2D, w: number, h: number): boolean {
  const dpr = window.devicePixelRatio || 1;
  const r = cv.getBoundingClientRect();
  const dw = Math.max(1, Math.round(r.width * dpr)), dh = Math.max(1, Math.round(r.height * dpr));
  if (r.width < 1 || r.height < 1) return false;
  if (cv.width !== dw || cv.height !== dh) { cv.width = dw; cv.height = dh; }
  const s = Math.max(1, Math.ceil(Math.max(dw / w, dh / h)));
  ctx.setTransform(s, 0, 0, s, Math.floor((dw - w * s) / 2), Math.floor((dh - h * s) / 2));
  ctx.imageSmoothingEnabled = false;
  return true;
}

/** Calls `redraw` whenever the canvas changes size (including screen density changes). */
export function watchPixelCanvas(cv: HTMLCanvasElement, redraw: () => void): () => void {
  const ro = new ResizeObserver(() => redraw());
  ro.observe(cv);
  const mq = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
  mq.addEventListener?.('change', redraw);
  return () => { ro.disconnect(); mq.removeEventListener?.('change', redraw); };
}
