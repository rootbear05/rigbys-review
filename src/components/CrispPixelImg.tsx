// Pixel art inside a box of any size, kept sharp and even. Fills its parent like object-fit: cover, but it
// always keeps hard pixel edges and uses a whole number of screen pixels per art pixel, centred, so every
// art pixel is the same size. Edges may be trimmed a little, or a thin border left, to make that fit.
import { useEffect, useRef, useState, type CSSProperties } from 'react';

export function CrispPixelImg({ src, alt = '', className, style }: { src: string; alt?: string; className?: string; style?: CSSProperties }) {
  const ref = useRef<HTMLImageElement>(null);
  const [fit, setFit] = useState<CSSProperties | null>(null);
  useEffect(() => {
    const img = ref.current;
    const box = img?.parentElement;
    if (!img || !box) return;
    const measure = () => {
      const nw = img.naturalWidth, nh = img.naturalHeight;
      const r = box.getBoundingClientRect();
      if (!nw || !nh || r.width < 1 || r.height < 1) return;
      const dpr = window.devicePixelRatio || 1;
      const need = Math.max((r.width * dpr) / nw, (r.height * dpr) / nh);
      // cover the box with a whole-number scale; if that would crop too much, use the next size down
      const up = Math.ceil(need - 0.02);
      const s = Math.max(1, up / need <= 1.4 ? up : Math.floor(need));
      const w = (nw * s) / dpr, h = (nh * s) / dpr;
      setFit({
        imageRendering: 'pixelated', position: 'absolute', maxWidth: 'none', objectFit: 'fill',
        width: w, height: h, left: Math.round(((r.width - w) / 2) * dpr) / dpr, top: Math.round(((r.height - h) / 2) * dpr) / dpr,
      });
    };
    const ro = new ResizeObserver(measure);
    ro.observe(box);
    if (img.complete) measure(); else img.addEventListener('load', measure);
    return () => { ro.disconnect(); img.removeEventListener('load', measure); };
  }, [src]);
  return <img ref={ref} src={src} alt={alt} draggable={false} className={className} style={{ imageRendering: 'pixelated', ...style, ...fit }} />;
}
