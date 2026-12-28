// One pinned sticker or framed picture. Drag to move; select it to rotate (the round handle, the
// buttons, or Q / E), resize (− / +), change the frame (F), edit the caption, or peel it off (Delete).
import { useEffect, useRef, useState } from 'react';
import { useSettings, type Pin } from '@/stores/settingsStore';
import { play } from '@/services/sound';
import { PinFrame, StickerArt, LetterArt, PixelPiece } from './PinFrame';
import { LETTER_COLORS } from '@/config/letterArt';
import { availableFrames } from './pins';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** letters draw a little bigger than stickers per art pixel */
export const LETTER_SCALE = 1.3;

export function updatePin(uid: string, patch: Partial<Pin>) {
  const s = useSettings.getState();
  s.update({ pins: s.settings.pins.map((p) => (p.uid === uid ? { ...p, ...patch } : p)) });
}
export function removePin(uid: string) {
  const s = useSettings.getState();
  s.update({ pins: s.settings.pins.filter((p) => p.uid !== uid) });
  play('trash');
}
function bringToFront(uid: string) {
  const s = useSettings.getState();
  const pins = s.settings.pins;
  const i = pins.findIndex((p) => p.uid === uid);
  if (i < 0 || i === pins.length - 1) return;
  s.update({ pins: [...pins.slice(0, i), ...pins.slice(i + 1), pins[i]] });
}

/**
 * @param area   the element the pin's x/y fractions refer to (window when null)
 * @param base   pixel width of a picture at scale 1
 * @param pushpin draw a pushpin on top (corkboard)
 */
export function PinItem({ pin, area, base, selected, onSelect, pushpin }: {
  pin: Pin; area: HTMLElement | null; base: number; selected: boolean; onSelect: (uid: string | null) => void; pushpin?: boolean;
}) {
  const [live, setLive] = useState<Partial<Pin> | null>(null);
  const drag = useRef<{ mode: 'move' | 'rotate'; dx: number; dy: number; moved: boolean; start: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const p = { ...pin, ...live };

  const rect = () => area?.getBoundingClientRect() ?? new DOMRect(0, 0, window.innerWidth, window.innerHeight);

  useEffect(() => {
    if (!selected) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, [contenteditable="true"]')) return;
      const step = e.shiftKey ? 5 : 15;
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removePin(pin.uid); onSelect(null); }
      else if (e.key === 'Escape') onSelect(null);
      else if (e.key === 'q' || e.key === 'Q') updatePin(pin.uid, { rot: (pin.rot - step) % 360 });
      else if (e.key === 'e' || e.key === 'E') updatePin(pin.uid, { rot: (pin.rot + step) % 360 });
      else if (e.key === '-' || e.key === '_') updatePin(pin.uid, { scale: clamp(+(pin.scale - 0.1).toFixed(2), 0.4, 3) });
      else if (e.key === '=' || e.key === '+') updatePin(pin.uid, { scale: clamp(+(pin.scale + 0.1).toFixed(2), 0.4, 3) });
      else if ((e.key === 'f' || e.key === 'F') && pin.kind === 'art' && !pin.id.startsWith('pix:')) cycleFrame(1);
      else if ((e.key === 'f' || e.key === 'F') && pin.kind === 'letter') cycleColor();
      else if (e.key.startsWith('Arrow')) {
        e.preventDefault();
        const d = e.shiftKey ? 0.02 : 0.005;
        updatePin(pin.uid, { x: clamp(pin.x + (e.key === 'ArrowRight' ? d : e.key === 'ArrowLeft' ? -d : 0), 0, 1), y: clamp(pin.y + (e.key === 'ArrowDown' ? d : e.key === 'ArrowUp' ? -d : 0), 0, 1) });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }); // re-bind every render so the latest pin values are used

  const cycleFrame = (dir: 1 | -1) => {
    const frames = availableFrames();
    const i = frames.indexOf(pin.frame ?? 'polaroid');
    updatePin(pin.uid, { frame: frames[(i + dir + frames.length) % frames.length] });
    play('flip');
  };

  const cycleColor = () => {
    const i = LETTER_COLORS.findIndex((c) => c.id === (pin.color ?? 'pink'));
    updatePin(pin.uid, { color: LETTER_COLORS[(i + 1) % LETTER_COLORS.length].id });
    play('flip');
  };

  const onDown = (e: React.PointerEvent, mode: 'move' | 'rotate') => {
    if (e.button !== 0) return;
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const r = rect();
    const cx = r.left + pin.x * r.width, cy = r.top + pin.y * r.height;
    drag.current = { mode, dx: e.clientX - cx, dy: e.clientY - cy, moved: false, start: Math.atan2(e.clientY - cy, e.clientX - cx) * 180 / Math.PI - pin.rot };
    onSelect(pin.uid);
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const r = rect();
    if (d.mode === 'move') {
      const x = clamp((e.clientX - d.dx - r.left) / r.width, 0, 1), y = clamp((e.clientY - d.dy - r.top) / r.height, 0, 1);
      if (!d.moved && Math.hypot(x - pin.x, y - pin.y) < 0.003) return;
      d.moved = true;
      setLive({ x, y });
    } else {
      const cx = r.left + pin.x * r.width, cy = r.top + pin.y * r.height;
      let rot = Math.atan2(e.clientY - cy, e.clientX - cx) * 180 / Math.PI - d.start;
      if (e.shiftKey) rot = Math.round(rot / 15) * 15;
      d.moved = true;
      setLive({ rot: Math.round(rot) });
    }
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.moved && live) { updatePin(pin.uid, live); play('sticker'); bringToFront(pin.uid); }
    setLive(null);
  };

  const isArt = p.kind === 'art';
  const width = isArt ? base * p.scale : 0;
  const stickerPx = Math.max(1, (base / 50) * p.scale);
  const isLetter = p.kind === 'letter';
  // pieces from the Pixel art shelf are shown on their own, without a frame
  const isPiece = isArt && p.id.startsWith('pix:');
  return (
    <div ref={ref} className={`pin ${selected ? 'sel' : ''} ${isPiece ? 'is-pixel' : isArt ? 'is-art' : isLetter ? 'is-sticker is-letter' : 'is-sticker'}`}
      style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}>
      <div className="pin-body" style={{ transform: `rotate(${p.rot}deg)` }}
        role="button" tabIndex={0} aria-label={`${isArt ? 'Picture' : isLetter ? `Letter ${p.id}` : 'Sticker'}: drag to move, Q and E rotate, Delete removes`}
        onPointerDown={(e) => onDown(e, 'move')} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
        onFocus={() => onSelect(pin.uid)}>
        {isPiece ? <PixelPiece id={p.id} width={width * 0.75} />
          : isArt ? <PinFrame artId={p.id} frame={p.frame ?? 'polaroid'} caption={p.caption} width={width} />
          : isLetter ? <LetterArt ch={p.id} color={p.color} px={stickerPx * LETTER_SCALE} />
          : <StickerArt id={p.id} px={stickerPx} />}
        {pushpin && isArt && !isPiece && <span className={`pushpin c${(pin.uid.charCodeAt(pin.uid.length - 1) % 4)}`} aria-hidden />}
        {selected && <span className="pin-rot" title="Drag to rotate (Shift snaps)" onPointerDown={(e) => onDown(e, 'rotate')} onPointerMove={onMove} onPointerUp={onUp} />}
      </div>
      {selected && (
        <div className={`pin-tools ${p.y > 0.62 ? "up" : ""}`} onPointerDown={(e) => e.stopPropagation()}>
          <button title="Rotate left (Q)" onClick={() => updatePin(pin.uid, { rot: pin.rot - 15 })}>⟲</button>
          <button title="Rotate right (E)" onClick={() => updatePin(pin.uid, { rot: pin.rot + 15 })}>⟳</button>
          <button title="Smaller (−)" onClick={() => updatePin(pin.uid, { scale: clamp(+(pin.scale - 0.1).toFixed(2), 0.4, 3) })}>−</button>
          <button title="Bigger (+)" onClick={() => updatePin(pin.uid, { scale: clamp(+(pin.scale + 0.1).toFixed(2), 0.4, 3) })}>+</button>
          {isArt && !isPiece && <button title="Next frame (F)" onClick={() => cycleFrame(1)}>▣</button>}
          {isLetter && <button title="Next colour (F)" onClick={cycleColor}>◐</button>}
          {isArt && <button title="Caption" onClick={() => { const c = window.prompt('Caption', pin.caption ?? ''); if (c !== null) updatePin(pin.uid, { caption: c.slice(0, 30) }); }}>Aa</button>}
          <button title="Straighten" onClick={() => updatePin(pin.uid, { rot: 0, scale: 1 })}>↺</button>
          <button className="bad" title="Peel off (Delete)" onClick={() => { removePin(pin.uid); onSelect(null); }}>✕</button>
        </div>
      )}
    </div>
  );
}
