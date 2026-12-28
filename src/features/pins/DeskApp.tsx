// The desk, full size: the scene on the left; on the right the pin-up tray and what's on your desk.
import { useState } from 'react';
import type { AppProps } from '@/app/registry';
import { useSettings } from '@/stores/settingsStore';
import { useDbQuery } from '@/hooks/useDb';
import { ownedItems } from '@/services/rewards';
import { SHOP } from '@/config/rewards';
import { DESK_WALLS, DESK_BOARDS, deskArt } from '@/config/deskArt';
import { openApp } from '@/stores/shellStore';
import { play } from '@/services/sound';
import { DeskScene, STARTER_DESK } from './DeskScene';
import { PinTray } from './PinTray';
import './pins.css';

export function DeskDecorate() {
  const desk = useSettings((s) => s.settings.desk);
  const update = useSettings((s) => s.update);
  const owned = useDbQuery(() => ownedItems(), []);
  const things = [...STARTER_DESK, ...SHOP.filter((i) => i.category === 'desk_item' && owned.has(i.id)).map((i) => i.id)];
  const has = (id: string) => desk.items.some((i) => i.id === id);
  const toggle = (id: string) => {
    if (has(id)) update({ desk: { items: desk.items.filter((i) => i.id !== id) } });
    else update({ desk: { items: [...desk.items, { id, x: 0.2 + Math.random() * 0.6 }] } });
    play(has(id) ? 'unequip' : 'equip');
  };
  const wallOk = (id: string) => id === 'cream' || owned.has(`wall_${id}`);
  const boardOk = (id: string) => id === 'cork' || owned.has(`board_${id}`);
  const name = (id: string) => SHOP.find((i) => i.id === id)?.name ?? { desk_lamp: 'Desk lamp', desk_mug: 'Mug', desk_plant: 'Plant' }[id] ?? id;
  return (
    <div className="col" style={{ gap: 8 }}>
      <div className="tray-label tiny">On the desk</div>
      <div className="tray-grid desk">
        {things.map((id) => {
          const a = id === 'desk_lights' ? null : deskArt(id.replace(/^desk_/, ''));
          return (
            <button key={id} className="tray-art" aria-pressed={has(id)} title={name(id)} onClick={() => toggle(id)}>
              {a ? <img src={a.src} alt={name(id)} style={{ imageRendering: 'pixelated', width: a.w * 3, height: a.h * 3 }} /> : <span className="tray-lights" />}
            </button>
          );
        })}
      </div>
      <div className="tray-label tiny">Wall</div>
      <div className="row wrap" style={{ gap: 4 }}>
        {DESK_WALLS.filter((w) => wallOk(w.id)).map((w) => <button key={w.id} className="chip" aria-pressed={desk.wall === w.id} onClick={() => update({ desk: { wall: w.id } })}>{w.name}</button>)}
      </div>
      <div className="tray-label tiny">Pin-up board</div>
      <div className="row wrap" style={{ gap: 4 }}>
        {DESK_BOARDS.filter((b) => boardOk(b.id)).map((b) => <button key={b.id} className="chip" aria-pressed={desk.board === b.id} onClick={() => update({ desk: { board: b.id } })}>{b.name}</button>)}
      </div>
      <button className="btn sm ghost" onClick={() => openApp('store', { tab: 'pinups' })}>More desk things, walls and frames</button>
    </div>
  );
}

export default function DeskApp({ win }: AppProps) {
  const [side, setSide] = useState<'pin' | 'desk'>((win?.props?.side as 'pin' | 'desk') ?? 'pin');
  return (
    <div className="desk-app">
      <div className="desk-app-scene"><DeskScene big /></div>
      <aside className="desk-app-side">
        <div className="row" style={{ gap: 4 }}>
          <button className="chip" aria-pressed={side === 'pin'} onClick={() => setSide('pin')}>Pin up</button>
          <button className="chip" aria-pressed={side === 'desk'} onClick={() => setSide('desk')}>Decorate</button>
        </div>
        {side === 'pin' ? <PinTray target="desk" /> : <DeskDecorate />}
      </aside>
    </div>
  );
}
