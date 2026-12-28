// Things you put "outside" the room stand on a floor strip along the bottom of the screen,
// where the cat walks. Drag one sideways to move it; click it to bring it inside or store it.
// The pet reads the same geometry (floorItemRect) to climb trees, nap in beds and bat toys.
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { roomItemById, type PlacedItem } from '@/config/room';
import { useSettings, getSettings } from '@/stores/settingsStore';
import { play } from '@/services/sound';
import { RoomSprite, spriteSize, moveItem, storeAway } from './room';
import './room.css';

const isMobile = () => window.innerWidth <= 560;

/** Art-pixel scale of floor items, matched to the cat sprite's pixel size. */
export function floorScale() {
  return Math.max(2, Math.round((isMobile() ? 2.5 : 4) * getSettings().pet.size));
}

/** Height of the floor above the screen edge: on phones the dock spans the bottom, so the floor sits on top of it. */
export function floorBottom() {
  if (!isMobile()) return 0;
  return (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--taskbar-h')) || 72) + 4;
}

/** Screen rectangle of an outside item (px). */
export function floorItemRect(p: PlacedItem) {
  const c = roomItemById(p.id);
  if (!c) return null;
  const sc = floorScale();
  const s = spriteSize(c);
  const w = s.w * sc, h = s.h * sc;
  const left = Math.round(p.x * Math.max(0, window.innerWidth - w));
  return { left, top: window.innerHeight - floorBottom() - h, w, h, item: c };
}

/** Ask the floor layer to animate a toy the cat just batted. */
export function bumpToy(uid: string, dir: 1 | -1) {
  window.dispatchEvent(new CustomEvent('studyverse:toy-bump', { detail: { uid, dir } }));
}

export function FloorLayer() {
  const all = useSettings((s) => s.settings.room.items);
  useSettings((s) => s.settings.pet.size);
  const outside = all.filter((p) => p.where === 'outside');
  const [, force] = useState(0);
  const [sel, setSel] = useState<string | null>(null);
  const [live, setLive] = useState<Record<string, number>>({});
  const drag = useRef<{ uid: string; sx: number; x: number; w: number; moved: boolean } | null>(null);
  const els = useRef<Record<string, HTMLElement | null>>({});

  useEffect(() => {
    const r = () => force((n) => n + 1);
    window.addEventListener('resize', r);
    const bump = (e: Event) => {
      const { uid, dir } = (e as CustomEvent).detail as { uid: string; dir: 1 | -1 };
      const el = els.current[uid];
      if (!el) return;
      el.style.setProperty('--bump', String(dir));
      el.classList.remove('bumped'); void el.offsetWidth; el.classList.add('bumped');
    };
    window.addEventListener('studyverse:toy-bump', bump);
    return () => { window.removeEventListener('resize', r); window.removeEventListener('studyverse:toy-bump', bump); };
  }, []);

  useEffect(() => {
    if (!sel) return;
    const close = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest('.floor-item, .floor-pop')) setSel(null); };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [sel]);

  if (!outside.length) return null;
  const sc = floorScale();

  const down = (e: RPointerEvent, p: PlacedItem, w: number) => {
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { uid: p.uid, sx: e.clientX, x: p.x, w, moved: false };
  };
  const move = (e: RPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.sx;
    if (!d.moved && Math.abs(dx) < 4) return;
    d.moved = true;
    setLive({ [d.uid]: Math.min(1, Math.max(0, d.x + dx / Math.max(1, window.innerWidth - d.w))) });
  };
  const up = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.moved && live[d.uid] !== undefined) { moveItem(d.uid, { x: live[d.uid] }); play('click'); }
    else setSel((s) => (s === d.uid ? null : d.uid));
    setLive({});
  };

  return (
    <div className="floor-layer" aria-label="Floor strip" style={{ bottom: floorBottom() }}>
      {outside.map((p) => {
        const c = roomItemById(p.id);
        if (!c) return null;
        const s = spriteSize(c);
        const w = s.w * sc;
        const x = live[p.uid] ?? p.x;
        const left = Math.round(x * Math.max(0, window.innerWidth - w));
        return (
          <div key={p.uid} className="floor-slot" style={{ left, width: w }}>
            {sel === p.uid && (
              <div className="floor-pop" role="menu" aria-label={c.name}>
                <strong className="small">{c.name}</strong>
                <button className="btn sm" role="menuitem" onClick={() => { moveItem(p.uid, { where: 'room' }); setSel(null); play('click'); }}>Bring inside</button>
                <button className="btn sm" role="menuitem" onClick={() => moveItem(p.uid, { flip: !p.flip })}>Flip</button>
                <button className="btn sm ghost" role="menuitem" onClick={() => { storeAway(p.uid); setSel(null); }}>Store</button>
              </div>
            )}
            <button ref={(el) => { els.current[p.uid] = el; }} className={`floor-item ${sel === p.uid ? 'sel' : ''}`} aria-label={`${c.name} (outside): drag to move, click for options`}
              onPointerDown={(e) => down(e, p, w)} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; setLive({}); }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSel((v) => (v === p.uid ? null : p.uid)); }
                if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); moveItem(p.uid, { x: Math.min(1, Math.max(0, p.x + (e.key === 'ArrowLeft' ? -0.02 : 0.02))) }); }
              }}>
              <RoomSprite item={c} scale={sc} flip={p.flip} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
