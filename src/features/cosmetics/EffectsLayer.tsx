// Ambient screen effects bought in the store (sakura petals, snow, fireflies...). Pure CSS particles,
// drawn over the board but never catching clicks; hidden when reduced motion is on.
import { useMemo } from 'react';
import type { CSSProperties } from 'react';
import { useSettings } from '@/stores/settingsStore';
import './cosmetics.css';

const COUNT: Record<string, number> = { sakura: 22, snow: 40, leaves: 16, rain: 60, fireflies: 22, sparkles: 26, confetti: 36 };
const COLORS: Record<string, string[]> = {
  sakura: ['#F7B7CB', '#F29BB8', '#FCD5E1'],
  snow: ['#FFFFFF', '#EAF3FF'],
  leaves: ['#D9822B', '#C1502E', '#E3B23C', '#9C6B30'],
  rain: ['rgba(150,180,220,.7)'],
  fireflies: ['#F4E87C', '#E7F59A'],
  sparkles: ['#FFF4B0', '#FFFFFF', '#F7C6E0'],
  confetti: ['#F29BB8', '#8FD3C7', '#F4D35E', '#9DB2D3', '#B9A8D3', '#F4B183'],
};

/** a stable pseudo-random sequence so particles don't jump around on re-render */
function rng(seed: number) { return () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }

export function EffectsLayer() {
  const effect = useSettings((s) => s.settings.effect);
  const reduced = useSettings((s) => s.settings.a11y.reducedMotion);
  const parts = useMemo(() => {
    if (effect === 'none') return [];
    const r = rng(effect.length * 7919 + 13);
    const colors = COLORS[effect] ?? ['#fff'];
    return Array.from({ length: COUNT[effect] ?? 20 }, (_, i) => ({
      i,
      style: {
        left: `${r() * 100}%`,
        top: effect === 'fireflies' || effect === 'sparkles' ? `${8 + r() * 84}%` : undefined,
        animationDuration: `${effect === 'rain' ? 0.6 + r() * 0.5 : effect === 'fireflies' ? 5 + r() * 6 : effect === 'sparkles' ? 1.8 + r() * 2.4 : 7 + r() * 9}s`,
        animationDelay: `${-r() * 14}s`,
        '--fx-c': colors[i % colors.length],
        '--fx-s': `${effect === 'rain' ? 1 : 0.7 + r() * 0.8}`,
        '--fx-drift': `${(r() - 0.5) * 160}px`,
      } as CSSProperties,
    }));
  }, [effect]);
  if (effect === 'none' || reduced) return null;
  return (
    <div className={`fx-layer fx-${effect}`} aria-hidden>
      {parts.map((p) => <i key={p.i} style={p.style} />)}
    </div>
  );
}
