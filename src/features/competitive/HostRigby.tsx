// The Quiz Arena host: Rigby in a red tie with a handheld mic. He stands on the stage beside the
// podiums and calls each question; a small portrait of him sits beside the question card.
// The tie and mic are original pixel art drawn into the same 40-pixel grid as the stage Rigbys.
import { useEffect, useRef } from 'react';
import { pixelate, GRID_W, crispWidth } from './PixelRigby';
import { useTypewriter } from '@/features/companion/useTypewriter';
import { useSettings } from '@/stores/settingsStore';

const PAL: Record<string, string> = {
  o: '#1b1022',                    // outline
  R: '#d7263d', r: '#9e1b2c',      // tie and its stripes
  G: '#e8ebf1', g: '#4a4f5c',      // mic grille (dark mesh, light glint)
  B: '#d7263d',                    // the mic's red band
  K: '#2b2233',                    // mic handle
  P: '#a08f7e', p: '#6e5f52',      // paw holding the mic
};
/** [art x, art y, rows] in the 40 × 51 grid of the neutral sprite: the tie sits on the white chest,
 *  the mic is held up beside the mouth */
const TIE: [number, number, string[]] = [17, 29, [
  '.ooooo.', '.oRRRo.', '.oRrRo.', '..oRo..', '.oRRRo.', '.oRRRo.', 'oRRrRRo',
  'oRRRRRo', 'oRRRrRo', 'oRRRRRo', 'oRrRRRo', 'oRRRRRo', '.oRRRo.', '..oRo..', '...o...',
]];
const MIC: [number, number, string[]] = [25, 16, [
  '.oooo.....', 'oGggggo...', 'ogGgggo...', 'oggggGo...', 'ogggggo...', '.oooooo...', '..oBBo....',
  '...oKKo...', '...oKKo...', '....oKKo..', '....oKKo..', '....oPPPo.', '...oPPPPPo', '...oPpPpPo', '....ooooo.',
]];

let hostCache: Promise<ImageData> | null = null;
/** the neutral pixel Rigby with the tie and mic drawn in */
function hostImage(): Promise<ImageData> {
  hostCache ??= pixelate('neutral').then((src) => {
    const d = new ImageData(new Uint8ClampedArray(src.data), src.width, src.height);
    for (const [x0, y0, rows] of [TIE, MIC]) {
      rows.forEach((row, dy) => [...row].forEach((ch, dx) => {
        const hex = PAL[ch];
        const x = x0 + dx, y = y0 + dy;
        if (!hex || x < 0 || y < 0 || x >= d.width || y >= d.height) return;
        const i = (y * d.width + x) * 4;
        d.data.set([parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16), 255], i);
      }));
    }
    return d;
  });
  return hostCache;
}

/** Draws the host. `crop` keeps only the head and mic (for the portrait beside the question). */
function HostCanvas({ size, crop = false, talking = false, className = '' }: { size: number; crop?: boolean; talking?: boolean; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let alive = true;
    hostImage().then((d) => {
      const c = ref.current;
      if (!alive || !c) return;
      const rows = crop ? 36 : d.height;
      c.width = d.width; c.height = rows;
      c.getContext('2d')!.putImageData(d, 0, 0, 0, 0, d.width, rows);
    }).catch(() => { /* sprite missing: leave blank */ });
    return () => { alive = false; };
  }, [crop]);
  const { width, unit } = crispWidth(size, GRID_W);
  return <canvas ref={ref} className={`pixel-rigby host-rigby ${talking ? 'talking' : ''} ${className}`} style={{ width, imageRendering: 'pixelated', ['--P' as string]: `${unit}px` }} aria-hidden />;
}

/** The host standing on the stage, with his speech bubble. */
export function StageHost({ line, size = 80 }: { line: string; size?: number }) {
  const voice = useSettings((s) => s.settings.dialogue.voice);
  const { shown, done } = useTypewriter(line, { voice, pitch: 0.9 });
  return (
    <div className="host-slot">
      <div className="host-contestant">
        {line && <div className="host-bubble" role="status">{shown}</div>}
        <HostCanvas size={size} talking={!!line && !done} />
      </div>
      <div className="host-plate">HOST</div>
    </div>
  );
}

/** Small portrait of the host for the side of the question card: he's the one asking. */
export function HostPortrait({ label = 'Host Rigby asks' }: { label?: string }) {
  return (
    <div className="host-portrait" title={label}>
      <HostCanvas size={80} crop />
      <span className="host-portrait-tag">HOST</span>
    </div>
  );
}
