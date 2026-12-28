// The desk: a wall with a pin-up board and a wooden desk in front of it. Pin pictures and stickers to
// the board; drag the things on the desk left and right. Drawn in the pixel style at any size.
import { useEffect, useRef, useState } from 'react';
import { useSettings } from '@/stores/settingsStore';
import { useShell } from '@/stores/shellStore';
import { deskArt } from '@/config/deskArt';
import { play } from '@/services/sound';
import { PinItem } from './PinItem';
import './pins.css';

export const STARTER_DESK = ['desk_lamp', 'desk_mug', 'desk_plant'];

/** pixel width of a picture at scale 1 on the desk board; a phone gets a minimum so pins stay readable */
export function deskPinBase(boardW: number, mobile: boolean) {
  return mobile ? Math.max(boardW * 0.24, Math.min(110, boardW * 0.36)) : boardW * 0.24;
}

function useWidth(ref: React.RefObject<HTMLElement | null>) {
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el); setW(el.clientWidth);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}

function DeskThing({ item, index, unit, desk, selected, onSelect }: {
  item: { id: string; x: number; flip?: boolean }; index: number; unit: number; desk: HTMLElement | null; selected: boolean; onSelect: (i: number | null) => void;
}) {
  const art = deskArt(item.id.replace(/^desk_/, ''));
  const [liveX, setLiveX] = useState<number | null>(null);
  const drag = useRef<{ dx: number; moved: boolean } | null>(null);
  if (!art) return null;
  const set = (patch: Partial<typeof item> | null) => {
    const s = useSettings.getState();
    const items = s.settings.desk.items;
    s.update({ desk: { items: patch ? items.map((it, i) => (i === index ? { ...it, ...patch } : it)) : items.filter((_, i) => i !== index) } });
  };
  const x = liveX ?? item.x;
  return (
    <div className={`desk-thing ${selected ? 'sel' : ''}`} style={{ left: `${x * 100}%`, width: art.w * unit, height: art.h * unit }}
      role="button" tabIndex={0} aria-label="Desk item: drag to move"
      onPointerDown={(e) => {
        e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId);
        const r = desk!.getBoundingClientRect();
        drag.current = { dx: e.clientX - (r.left + item.x * r.width), moved: false };
        onSelect(index);
      }}
      onPointerMove={(e) => {
        const d = drag.current; if (!d || !desk) return;
        const r = desk.getBoundingClientRect();
        d.moved = true;
        setLiveX(Math.min(0.97, Math.max(0.03, (e.clientX - d.dx - r.left) / r.width)));
      }}
      onPointerUp={() => { if (drag.current?.moved && liveX !== null) { set({ x: liveX }); play('sticker'); } drag.current = null; setLiveX(null); }}>
      <img src={art.src} alt="" draggable={false} style={{ transform: item.flip ? 'scaleX(-1)' : undefined }} />
      {item.id === 'desk_lamp' && <span className="lamp-glow" aria-hidden />}
      {item.id === 'desk_candle' && <span className="candle-glow" aria-hidden />}
      {selected && (
        <span className="pin-tools desk-tools" onPointerDown={(e) => e.stopPropagation()}>
          <button title="Flip" onClick={() => set({ flip: !item.flip })}>⇋</button>
          <button className="bad" title="Put away" onClick={() => { set(null); onSelect(null); play('trash'); }}>✕</button>
        </span>
      )}
    </div>
  );
}

export function DeskScene({ big = false }: { big?: boolean }) {
  const desk = useSettings((s) => s.settings.desk);
  const pins = useSettings((s) => s.settings.pins).filter((p) => p.where === 'desk');
  const scene = useRef<HTMLDivElement>(null);
  const board = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const w = useWidth(scene);
  const [sel, setSel] = useState<string | null>(null);
  const [thing, setThing] = useState<number | null>(null);
  // whole-pixel scale so the desk art stays crisp
  const unit = Math.max(1, Math.round(w / (big ? 130 : 120)));
  const boardW = board.current?.clientWidth ?? w * 0.7;
  const lights = desk.items.some((i) => i.id === 'desk_lights');
  const mobile = useShell((s) => s.mobile);

  useEffect(() => {
    if (sel === null && thing === null) return;
    const onDown = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest('.pin, .desk-thing')) { setSel(null); setThing(null); } };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [sel, thing]);

  return (
    <div ref={scene} className={`desk-scene wall-${desk.wall} ${big ? 'big' : ''}`} style={{ '--u': `${unit}px` } as React.CSSProperties}>
      <div ref={board} className={`desk-board board-${desk.board}`}>
        <div className="board-face" />
        {lights && <div className="desk-lights" aria-hidden>{Array.from({ length: 14 }, (_, i) => <i key={i} style={{ animationDelay: `${(i % 4) * 0.4}s` }} />)}</div>}
        {pins.map((p) => <PinItem key={p.uid} pin={p} area={board.current} base={deskPinBase(boardW, mobile)} selected={sel === p.uid} onSelect={setSel} pushpin />)}
        {!pins.length && <span className="desk-empty tiny"><span>Pin pictures and stickers here</span></span>}
      </div>
      <div ref={top} className="desk-top">
        <div className="desk-surface" />
        <div className="desk-front"><span className="drawer" /><span className="drawer" /></div>
        <div className="desk-things">
          {desk.items.filter((i) => i.id !== 'desk_lights').map((it) => {
            const index = desk.items.indexOf(it);
            return <DeskThing key={`${it.id}-${index}`} item={it} index={index} unit={unit} desk={top.current} selected={thing === index} onSelect={setThing} />;
          })}
        </div>
      </div>
    </div>
  );
}
