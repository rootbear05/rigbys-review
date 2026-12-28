// The cozy room widget: a pixel room (wall, window, floorboards) where you drag your decorations.
// Select an item to flip it, move it outside onto the floor strip, or store it away.
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { roomItemById } from '@/config/room';
import { useSettings } from '@/stores/settingsStore';
import { NappingCat, dayPhase } from '@/components/PixelArt';
import { useNow } from '@/hooks/useDb';
import { openApp } from '@/stores/shellStore';
import { play } from '@/services/sound';
import { RoomSprite, spriteSize, yRange, moveItem, storeAway, ROOM_ITEM_SCALE as K } from './room';
import './room.css';

// The room is drawn in virtual pixels and stretched to fill its widget exactly: it is always 80 px tall
// (more on very narrow widgets), as wide as the widget allows, with a 28 px deep floor.
const RH_MIN = 80, FLOOR_DEPTH = 28, RW_MIN = 72;

const SKY: Record<string, [string, string]> = {
  dawn: ['#F2C7B5', '#F6E3C1'], day: ['#9CC7E0', '#D6ECF2'], dusk: ['#C9A0C8', '#F1C9A5'], night: ['#2E3A5C', '#4B5A80'],
};

function RoomBackdrop({ phase, RW, RH }: { phase: string; RW: number; RH: number }) {
  const FLOOR = RH - FLOOR_DEPTH;
  const wy = Math.max(0, Math.round((FLOOR - 45) / 2)); // window sits centred on the wall
  const [top, bottom] = SKY[phase] ?? SKY.day;
  const stripes = Array.from({ length: Math.ceil(RW / 8) }, (_, i) => <rect key={i} x={i * 8} y={0} width={4} height={FLOOR} fill="#EEF2DF" />);
  const planks = Array.from({ length: 7 }, (_, r) => (
    <g key={r}>
      <rect x={0} y={FLOOR + 3 + r * 4} width={RW} height={1} fill="#B48C64" />
      {Array.from({ length: Math.ceil(RW / 26) }, (_, i) => <rect key={i} x={((i * 29 + r * 13) % RW)} y={FLOOR + 4 + r * 4} width={1} height={3} fill="#B48C64" />)}
    </g>
  ));
  return (
    <svg className="room-bg" viewBox={`0 0 ${RW} ${RH}`} preserveAspectRatio="none" shapeRendering="crispEdges" aria-hidden>
      <rect width={RW} height={FLOOR} fill="#F7F1DF" />
      {stripes}
      <g transform={`translate(0 ${wy})`}>
      {/* window */}
      <rect x={13} y={7} width={34} height={30} fill="#7E5C3D" />
      <defs><linearGradient id="room-sky" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={top} /><stop offset="1" stopColor={bottom} /></linearGradient></defs>
      <rect x={15} y={9} width={30} height={26} fill="url(#room-sky)" />
      {phase === 'night'
        ? <><rect x={36} y={12} width={4} height={4} fill="#F4EDC9" /><rect x={20} y={14} width={1} height={1} fill="#fff" /><rect x={27} y={11} width={1} height={1} fill="#fff" /><rect x={41} y={24} width={1} height={1} fill="#fff" /></>
        : <><rect x={36} y={12} width={5} height={5} fill={phase === 'day' ? '#F2D35B' : '#F2B38B'} /><rect x={18} y={16} width={9} height={2} fill="#fff" opacity=".8" /><rect x={20} y={15} width={5} height={1} fill="#fff" opacity=".8" /></>}
      <rect x={15} y={28} width={30} height={7} fill={phase === 'night' ? '#3E5A45' : '#8FB06A'} />
      <rect x={29} y={9} width={2} height={26} fill="#7E5C3D" />
      <rect x={15} y={21} width={30} height={2} fill="#7E5C3D" />
      <rect x={11} y={36} width={38} height={3} fill="#9A7150" />
      {/* curtains */}
      <rect x={9} y={5} width={42} height={2} fill="#9A7150" />
      <rect x={10} y={7} width={5} height={26} fill="#E39A8E" /><rect x={11} y={7} width={1} height={26} fill="#EDB9BC" />
      <rect x={45} y={7} width={5} height={26} fill="#E39A8E" /><rect x={48} y={7} width={1} height={26} fill="#EDB9BC" />
      </g>
      {/* floor */}
      <rect x={0} y={FLOOR} width={RW} height={RH - FLOOR} fill="#D2AE82" />
      {planks}
      <rect x={0} y={FLOOR} width={RW} height={2} fill="#9A7150" />
      <rect x={0} y={FLOOR - 1} width={RW} height={1} fill="#E6D8B8" />
    </svg>
  );
}

export function RoomView() {
  const items = useSettings((s) => s.settings.room.items).filter((p) => p.where === 'room');
  const petRoaming = useSettings((s) => s.settings.pet.enabled);
  const update = useSettings((s) => s.update);
  const now = useNow(60000);
  const wrap = useRef<HTMLDivElement>(null);
  const [dim, setDim] = useState({ px: 2, RW: 128, RH: RH_MIN });
  const { px, RW, RH } = dim;
  const floorFrac = (RH - FLOOR_DEPTH) / RH;
  const yr = (c: Parameters<typeof yRange>[0]) => yRange(c, RH / K, floorFrac);
  const [sel, setSel] = useState<string | null>(null);
  const [live, setLive] = useState<Record<string, { x: number; y: number }>>({});
  const drag = useRef<{ uid: string; sx: number; sy: number; x: number; y: number; moved: boolean } | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      if (r.width < 8 || r.height < 8) return;
      const px = Math.max(0.75, Math.min(r.height / RH_MIN, r.width / RW_MIN));
      setDim({ px, RW: r.width / px, RH: r.height / px });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const selected = items.find((p) => p.uid === sel);
  const selCat = selected ? roomItemById(selected.id) : undefined;

  // arrow keys nudge the selected item (also used by the controller's D-pad)
  useEffect(() => {
    if (!selected || !selCat) return;
    const h = (e: KeyboardEvent) => {
      if (!document.activeElement?.closest('.room-view')) return;
      const d = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, -0.02], ArrowDown: [0, 0.02] }[e.key];
      if (!d) return;
      e.preventDefault(); e.stopPropagation();
      const [y0, y1] = yr(selCat);
      moveItem(selected.uid, { x: Math.min(0.98, Math.max(0.02, selected.x + d[0])), y: Math.min(y1, Math.max(y0, selected.y + d[1])) });
    };
    window.addEventListener('keydown', h, true);
    return () => window.removeEventListener('keydown', h, true);
  }, [selected, selCat, RH]);

  const down = (e: RPointerEvent, uid: string, x: number, y: number) => {
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { uid, sx: e.clientX, sy: e.clientY, x, y, moved: false };
  };
  const move = (e: RPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.sx, dy = e.clientY - d.sy;
    if (!d.moved && Math.hypot(dx, dy) < 4) return;
    d.moved = true;
    const c = roomItemById(items.find((p) => p.uid === d.uid)!.id)!;
    const [y0, y1] = yr(c);
    setLive({ [d.uid]: { x: Math.min(0.98, Math.max(0.02, d.x + dx / (RW * px))), y: Math.min(y1, Math.max(y0, d.y + dy / (RH * px))) } });
  };
  const up = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.moved && live[d.uid]) { moveItem(d.uid, live[d.uid]); play('click'); }
    else setSel((s) => (s === d.uid ? null : d.uid));
    setLive({});
  };

  // where the cat naps when she is not roaming: on a bed in the room, else on the rug
  const napSpot = items.find((p) => roomItemById(p.id)?.petAction === 'sleep') ?? items.find((p) => p.id === 'rug_round');

  return (
    <div className="room-view">
      <div className="room-stage" ref={wrap}>
        <div className="room" style={{ width: RW * px, height: RH * px }} onClick={(e) => { if (e.target === e.currentTarget) setSel(null); }}>
          <RoomBackdrop phase={dayPhase(now)} RW={RW} RH={RH} />
          {items.map((p) => {
            const c = roomItemById(p.id);
            if (!c) return null;
            const pos = live[p.uid] ?? p;
            const a = spriteSize(c);
            const s = { w: a.w * K, h: a.h * K };
            return (
              <button key={p.uid} className={`room-item ${sel === p.uid ? 'sel' : ''}`} aria-label={`${c.name}: drag to move, click for options`} aria-pressed={sel === p.uid}
                style={{ left: (pos.x * RW - s.w / 2) * px, top: (pos.y * RH - s.h) * px, zIndex: c.place === 'wall' ? 1 : Math.round(pos.y * 100) }}
                onPointerDown={(e) => down(e, p.uid, pos.x, pos.y)} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; setLive({}); }}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSel((x) => (x === p.uid ? null : p.uid)); } }}>
                <RoomSprite item={c} scale={px * K} flip={p.flip} />
              </button>
            );
          })}
          {!petRoaming && napSpot && (
            <span className="room-cat" style={{ left: (napSpot.x * RW - 19) * px, top: (napSpot.y * RH - 34) * px, zIndex: Math.round(napSpot.y * 100) + 1 }}>
              <NappingCat size={38 * px} />
              <span className="room-zzz pixel">z z</span>
            </span>
          )}
        </div>
      </div>
      <div className="room-bar">
        {selected && selCat ? (
          <>
            <span className="small ellipsis grow"><strong>{selCat.name}</strong></span>
            <button className="btn sm" onClick={() => moveItem(selected.uid, { flip: !selected.flip })}>Flip</button>
            {selCat.place !== 'wall' && <button className="btn sm" onClick={() => { moveItem(selected.uid, { where: 'outside', x: 0.15 + Math.random() * 0.25 }); setSel(null); play('click'); }}>Put outside</button>}
            <button className="btn sm ghost" onClick={() => { storeAway(selected.uid); setSel(null); }}>Store</button>
          </>
        ) : (
          <>
            <span className="tiny muted grow ellipsis">Drag to arrange · click an item for options</span>
            <button className="btn sm" onClick={() => { update({ pet: { enabled: !petRoaming } }); play('meow'); }}>{petRoaming ? 'Call her in' : 'Let her roam'}</button>
            <button className="btn sm primary" onClick={() => openApp('store')}>Store</button>
          </>
        )}
      </div>
    </div>
  );
}
