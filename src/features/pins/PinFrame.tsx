// How a piece of art is displayed: a polaroid, a CRT television, a handheld console... All frames are
// drawn with CSS in the app's pixel style; the art sits in .pf-art.
import type { CSSProperties } from 'react';
import { useArtSrc, isPixelArt } from './artLibrary';
import { artFor } from '@/config/cosmeticArt';
import { letterArt } from '@/config/letterArt';
import { CrispPixelImg } from '@/components/CrispPixelImg';
import { crispWidth } from '@/features/competitive/PixelRigby';
import { pinSpriteSrc } from '@/config/pinArt';
import { pixelLocket } from './pixelLocket';

/** the art window's shape for each frame (width / height) */
export const FRAME_ASPECT: Record<string, number> = {
  polaroid: 1, wood: 0.8, tape: 1, crt: 4 / 3, handheld: 1, film: 4 / 3, window: 4 / 3, stamp: 0.82, phone: 0.56,
  easel: 1, cassette: 2.4, gold: 0.8, arcade: 0.8, neon: 1,
  sticky: 1, sketch: 0.85, booth: 4 / 3, vinyl: 1, monitor: 4 / 3, scroll: 0.62, doily: 1, plaque: 0.8, card: 0.78, locket: 1,
};

export function PinFrame({ artId, frame, caption, width }: { artId: string; frame: string; caption?: string; width: number }) {
  const src = useArtSrc(artId);
  const pixel = isPixelArt(artId);
  const aspect = FRAME_ASPECT[frame] ?? 1;
  const art = (
    <div className="pf-art" style={{ aspectRatio: String(aspect) }}>
      {src ? (pixel ? <CrispPixelImg src={src} /> : <img src={src} alt="" draggable={false} />) : <span className="pf-blank" />}
    </div>
  );
  const style = { '--pw': `${width}px` } as CSSProperties;
  switch (frame) {
    case 'crt': return (
      <div className="pf pf-crt" style={style}>
        <span className="crt-ant" aria-hidden />
        <div className="crt-screen">{art}<span className="crt-fx" aria-hidden /></div>
        <div className="crt-panel" aria-hidden><span className="crt-grill" /><span className="crt-knob" /><span className="crt-knob" /><span className="crt-led" /></div>
      </div>
    );
    case 'handheld': return (
      <div className="pf pf-handheld" style={style}>
        <div className="hh-bezel"><span className="hh-led" aria-hidden />{art}</div>
        <div className="hh-brand" aria-hidden>RIGBY BOY</div>
        <div className="hh-controls" aria-hidden><span className="hh-dpad" /><span className="hh-ab"><i /><i /></span></div>
      </div>
    );
    case 'window': return (
      <div className="pf pf-window" style={style}>
        <div className="win-bar"><span>{(caption || 'art').slice(0, 14).toLowerCase()}.bmp</span><i /><i /><i /></div>
        {art}
      </div>
    );
    case 'phone': return (
      <div className="pf pf-phone" style={style}><span className="ph-notch" aria-hidden />{art}<span className="ph-bar" aria-hidden /></div>
    );
    case 'easel': return (
      <div className="pf pf-easel" style={style}><span className="easel-legs" aria-hidden />{art}</div>
    );
    case 'cassette': return (
      <div className="pf pf-cassette" style={style}>
        <div className="cas-label">{art}<span className="cas-title">{caption || 'side A'}</span></div>
        <div className="cas-window" aria-hidden><span /><span /></div>
      </div>
    );
    case 'arcade': return (
      <div className="pf pf-arcade" style={style}>
        <div className="arc-marquee">{caption || 'PLAYER 1'}</div>
        <div className="arc-screen">{art}<span className="crt-fx" aria-hidden /></div>
        <div className="arc-panel" aria-hidden><span className="arc-stick" /><i /><i /><i /></div>
      </div>
    );
    case 'stamp': return (
      <div className="pf pf-stamp" style={style}><div className="stamp-in">{art}<span className="stamp-val">25</span></div><span className="stamp-mark" aria-hidden /></div>
    );
    case 'film': return (
      <div className="pf pf-film" style={style}>{art}<span className="film-no">{caption || '24A'}</span></div>
    );
    case 'polaroid': return (
      <div className="pf pf-polaroid" style={style}>{art}<span className="pol-cap">{caption ?? ''}</span></div>
    );
    case 'sticky': return (
      <div className="pf pf-sticky" style={style}><span className="sticky-tape" aria-hidden />{art}{caption && <span className="sticky-cap">{caption}</span>}</div>
    );
    case 'sketch': return (
      <div className="pf pf-sketch" style={style}><span className="sk-spiral" aria-hidden />{art}<span className="sk-cap">{caption || 'doodle no. 7'}</span></div>
    );
    case 'booth': return (
      <div className="pf pf-booth" style={style}>{art}{art}{art}<span className="booth-cap">{caption || '♥ besties ♥'}</span></div>
    );
    case 'vinyl': return (
      <div className="pf pf-vinyl" style={style}><span className="vinyl-disc" aria-hidden /><div className="vinyl-sleeve">{art}<span className="vinyl-cap">{caption || 'lo-fi beats'}</span></div></div>
    );
    case 'monitor': return (
      <div className="pf pf-monitor" style={style}>
        <div className="mon-screen">{art}<span className="mon-fx" aria-hidden /></div>
        <div className="mon-chin" aria-hidden><span className="mon-vent" /><span className="mon-led" /></div>
        <span className="mon-stand" aria-hidden />
      </div>
    );
    case 'scroll': return (
      <div className="pf pf-scroll" style={style}><span className="scroll-cord" aria-hidden /><span className="scroll-rod top" aria-hidden /><div className="scroll-silk">{art}</div><span className="scroll-rod bot" aria-hidden /></div>
    );
    case 'doily': return (
      <div className="pf pf-doily" style={style}><div className="doily-in">{art}</div></div>
    );
    case 'plaque': return (
      <div className="pf pf-plaque" style={style}><span className="plaque-light" aria-hidden /><div className="plaque-frame">{art}</div><span className="plaque-tag">{caption || 'Untitled'}</span></div>
    );
    case 'card': return (
      <div className="pf pf-card" style={style}>
        <div className="card-top"><span>{caption || 'Rigby'}</span><b>HP 90</b></div>
        <div className="card-win">{art}<span className="card-holo" aria-hidden /></div>
        <div className="card-txt" aria-hidden><i /><i /><i /></div>
      </div>
    );
    case 'locket': {
      // pixel-art locket, drawn at a whole number of screen pixels per art pixel so its steps stay even
      const L = pixelLocket();
      const { width: lw } = crispWidth(width, L.w);
      return (
        <div className="pf pf-locket" style={{ ...style, width: lw, aspectRatio: `${L.w} / ${L.h}` }}>
          <div className="locket-win" style={{ top: `${(L.top / L.h) * 100}%`, height: `${(L.heart / L.h) * 100}%`, WebkitMaskImage: L.mask, maskImage: L.mask }}>{art}</div>
          <img className="locket-frame" src={L.src} alt="" draggable={false} />
        </div>
      );
    }
    case 'tape': return (
      <div className="pf pf-tape" style={style}><span className="tape-a" aria-hidden /><span className="tape-b" aria-hidden />{art}</div>
    );
    default: return <div className={`pf pf-${frame}`} style={style}>{art}{frame === 'neon' && <span className="neon-glow" aria-hidden />}</div>;
  }
}

/** a pixel letter: no pin, it sits on the board like a magnet */
export function LetterArt({ ch, color, px }: { ch: string; color?: string; px: number }) {
  const a = letterArt(ch, color);
  if (!a) return null;
  return <img className="pin-sticker pin-letter" src={a.src} alt={ch} draggable={false} width={a.w * px} height={a.h * px} />;
}

export function StickerArt({ id, px }: { id: string; px: number }) {
  const a = artFor('sticker', id);
  if (!a) return null;
  return <img className="pin-sticker" src={a.src} alt="" draggable={false} width={a.w * px} height={a.h * px} />;
}

/** A pixel piece from the Pixel art shelf: no frame and no background, just the sprite, at a whole number
 *  of screen pixels per art pixel so it stays sharp. */
export function PixelPiece({ id, width }: { id: string; width: number }) {
  const a = pinSpriteSrc(id.replace(/^pix:/, ''));
  if (!a) return null;
  const { width: w } = crispWidth(width, a.w);
  return <img className="pixel-piece" src={a.src} alt="" draggable={false} style={{ width: w, height: (w * a.h) / a.w }} />;
}
