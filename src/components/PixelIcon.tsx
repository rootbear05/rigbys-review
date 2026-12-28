// Original 16x16 pixel-art icons drawn as SVG. Colors come from theme CSS variables,
// so every icon follows the active theme. The pixel data lives in pixelIconData.ts.
import { memo } from 'react';
import { ICONS, ICON_PALETTE } from './pixelIconData';
import { useSettings } from '@/stores/settingsStore';

const RECTS: Record<string, { x: number; y: number; w: number; fill: string }[]> = {};
function rectsFor(name: string) {
  if (RECTS[name]) return RECTS[name];
  const rows = ICONS[name] ?? ICONS.folder;
  const out: { x: number; y: number; w: number; fill: string }[] = [];
  rows.forEach((row, y) => {
    let x = 0;
    while (x < 16) {
      const ch = row[x];
      if (ch === '.' || !ICON_PALETTE[ch]) { x++; continue; }
      let w = 1;
      while (x + w < 16 && row[x + w] === ch) w++;
      out.push({ x, y, w, fill: ICON_PALETTE[ch] });
      x += w;
    }
  });
  RECTS[name] = out;
  return out;
}

export const ICON_NAMES = Object.keys(ICONS);

/**
 * Snap a size so every icon pixel covers a whole number of screen pixels (16 × n device pixels),
 * taking the display scaling and the app's UI scale into account. Without this, sizes like 14 or 18
 * double some pixel rows and drop others, and the icons look broken.
 */
export function crispIconSize(size: number, uiScale = 1): number {
  const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
  const scale = dpr * (uiScale || 1);
  const device = Math.max(16, Math.round((size * scale) / 16) * 16);
  return device / scale;
}

export const PixelIcon = memo(function PixelIcon({ name, size = 32, title, className }: { name: string; size?: number; title?: string; className?: string }) {
  const rects = rectsFor(name);
  const uiScale = useSettings((s) => s.settings.uiScale);
  const px = crispIconSize(size, uiScale);
  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 16 16"
      shapeRendering="crispEdges"
      className={className}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      {rects.map((r, i) => (
        <rect key={i} x={r.x} y={r.y} width={r.w} height={1} fill={r.fill} />
      ))}
    </svg>
  );
});
