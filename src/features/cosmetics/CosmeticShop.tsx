// Store cards for everything that is not room decor: UI style, stickers, Rigby's skins and gear,
// and achievement exclusives. Shared by the Cozy Store and the Rewards app.
import { useState } from 'react';
import type { CSSProperties } from 'react';
import { toast, Swatch } from '@/components/ui';
import { PixelIcon } from '@/components/PixelIcon';
import { ACHIEVEMENTS, type ShopCategory, type ShopItem } from '@/config/rewards';
import { THEMES } from '@/config/themes';
import { RIGBY_SKINS, stickerArtId } from '@/config/cosmetics';
import { CompanionSprite } from '@/features/companion/CompanionSprite';
import { artFor, CURSOR_ART, pixelArt } from '@/config/cosmeticArt';
import { buyItem, equipItem, isEquipped } from '@/services/rewards';
import { useSettings } from '@/stores/settingsStore';
import { placeSticker, MAX_STICKERS } from './StickerLayer';
import { PinFrame } from '@/features/pins/PinFrame';
import { deskArt } from '@/config/deskArt';
import '@/features/pins/pins.css';
import './cosmetics.css';

export const CAT_LABEL: Record<ShopCategory, string> = {
  theme: 'Themes', wallpaper: 'Wallpapers', icons: 'Icon styles', outfit: 'Outfits', expression: 'Accessories',
  player_skin: 'Music player skins', cursor: 'Cursors', window: 'Widget frames', decor: 'Desktop decor', sound: 'Sound packs',
  room: 'Room decor', cat: 'Cat toys & furniture', effect: 'Screen effects', xpbar: 'XP bars', title: 'HUD titles',
  frame: 'Picture frames', desk_item: 'Desk things', desk_wall: 'Desk walls', desk_board: 'Pin-up boards',
  sticker: 'Stickers', rigby_skin: 'Rigby skins', rigby_hat: 'Hats', rigby_face: 'Face', rigby_neck: 'Neckwear', rigby_prop: 'Held tools',
};

export const STYLE_CATS: ShopCategory[] = ['theme', 'window', 'cursor', 'effect', 'xpbar', 'title', 'wallpaper', 'icons', 'player_skin', 'sound'];
export const RIGBY_CATS: ShopCategory[] = ['rigby_skin', 'rigby_hat', 'rigby_face', 'rigby_neck', 'rigby_prop'];
export const PINUP_CATS: ShopCategory[] = ['frame', 'desk_item', 'desk_wall', 'desk_board'];

export const achievementName = (id?: string) => ACHIEVEMENTS.find((a) => a.id === id)?.name ?? id ?? '';

function Pix({ src, w, h, max = 80 }: { src: string; w: number; h: number; max?: number }) {
  const scale = Math.max(1, Math.floor(Math.min(max / w, max / h)));
  return <img className="pix" src={src} alt="" width={w * scale} height={h * scale} draggable={false} />;
}

function MiniEffect({ effect }: { effect: string }) {
  const colors: Record<string, string[]> = {
    sakura: ['#F7B7CB', '#F29BB8'], snow: ['#FFFFFF'], leaves: ['#D9822B', '#E3B23C', '#C1502E'], rain: ['rgba(110,150,210,.8)'],
    fireflies: ['#F4E87C'], sparkles: ['#FFF4B0', '#F7C6E0'], confetti: ['#F29BB8', '#8FD3C7', '#F4D35E', '#9DB2D3'],
  };
  const c = colors[effect] ?? ['#fff'];
  const still = effect === 'fireflies' || effect === 'sparkles';
  return (
    <div className="cos-fx" style={{ background: effect === 'fireflies' || effect === 'snow' ? '#2E3A4A' : undefined }}>
      <div className={`fx-layer fx-${effect}`} style={{ '--fx-h': '140px' } as CSSProperties}>
        {Array.from({ length: 12 }, (_, i) => (
          <i key={i} style={{
            left: `${(i * 37) % 100}%`, top: still ? `${10 + ((i * 53) % 80)}%` : undefined,
            animationDuration: `${effect === 'rain' ? 0.7 + (i % 3) * 0.15 : still ? 2 + (i % 4) : 2.2 + (i % 5) * 0.4}s`,
            animationDelay: `${-(i * 0.37)}s`, '--fx-c': c[i % c.length], '--fx-s': '1', '--fx-drift': `${((i % 5) - 2) * 14}px`,
          } as CSSProperties} />
        ))}
      </div>
    </div>
  );
}

function addToDesk(id: string) {
  const s = useSettings.getState();
  if (s.settings.desk.items.some((d) => d.id === id)) return;
  s.update({ desk: { items: [...s.settings.desk.items, { id, x: 0.25 + Math.random() * 0.5 }] } });
}

export function CosmeticPreview({ item }: { item: ShopItem }) {
  const v = item.equip?.value ?? '';
  switch (item.category) {
    case 'rigby_skin':
      // the skin with its own accessories, so variants show their hats and tools before you buy them
      return RIGBY_SKINS[v] ? <span className="cos-rigby"><CompanionSprite expression="neutral" skinId={v} size={88} /></span> : null;
    case 'rigby_hat': case 'rigby_face': case 'rigby_neck': case 'rigby_prop': {
      const a = artFor(item.category.slice(6) as 'hat' | 'face' | 'neck' | 'prop', v);
      return a ? <Pix {...a} /> : <PixelIcon name="sparkle" size={40} />;
    }
    case 'sticker': {
      const a = artFor('sticker', stickerArtId(item.id));
      return a ? <span className="cos-sticker"><Pix {...a} max={72} /></span> : null;
    }
    case 'theme': {
      const t = THEMES.find((x) => x.id === v)?.tokens;
      if (!t) return <Swatch color={item.preview ?? '#ccc'} size={40} />;
      return <div className="cos-theme">{[t.desktop, t.primary, t.window, t.primaryDark].map((c, i) => <span key={i} style={{ background: c }} />)}</div>;
    }
    case 'cursor': {
      const sp = CURSOR_ART[v];
      if (sp) return <Pix {...pixelArt(sp)} max={52} />;
      return <PixelIcon name={v === 'leaf' ? 'study' : 'notes'} size={44} />;
    }
    case 'effect': return <MiniEffect effect={v} />;
    case 'xpbar': return <span className={`cos-xp v-${v}`}><span /></span>;
    case 'title': return <span className="row" style={{ gap: 6 }}><span className="hud" style={{ fontSize: '.8rem' }}>LVL 7</span><span className="hud-title" style={{ fontSize: '.7rem' }}>{v}</span></span>;
    case 'window': return (
      <div className={`cos-frame v-${v}`} data-frame={v}>
        <div className="widget-card"><div className="widget-tab"><span className="widget-title">Notes</span></div></div>
      </div>
    );
    case 'frame': return <span style={{ transform: 'scale(.9)' }}><PinFrame artId="scene:sakura" frame={item.id.replace(/^frame_/, '')} width={item.id === 'frame_cassette' ? 110 : 70} caption={item.id === 'frame_polaroid' ? 'hello!' : undefined} /></span>;
    case 'desk_item': {
      if (item.id === 'desk_lights') return <span className="desk-lights cos-lights" style={{ '--u': '3px' } as CSSProperties}>{Array.from({ length: 6 }, (_, i) => <i key={i} />)}</span>;
      const a = deskArt(item.id.replace(/^desk_/, ''));
      return a ? <Pix {...a} max={70} /> : null;
    }
    case 'desk_wall': return <span className={`cos-wallprev desk-scene wall-${v}`} style={{ minHeight: 0 }} />;
    case 'desk_board': return <span className={`cos-boardprev desk-board board-${v}`} style={{ '--u': '3px' } as CSSProperties}><span className="board-face" /></span>;
    case 'wallpaper': return <span className={`cos-wall w-${v}`} />;
    case 'sound': return <PixelIcon name="volume" size={44} />;
    case 'player_skin': return <span className={`cos-player p-${v}`}><PixelIcon name="music" size={22} /></span>;
    case 'icons': return <span className={`cos-icon i-${v}`}><PixelIcon name="notes" size={30} /></span>;
    default:
      return item.preview ? <Swatch color={item.preview} size={40} /> : <PixelIcon name="sparkle" size={40} />;
  }
}

function CosmeticCard({ item, owned, coins, level }: { item: ShopItem; owned: boolean; coins: number; level: number }) {
  useSettings((s) => s.settings); // re-render when something is equipped
  const placed = useSettings((s) => s.settings.pins.filter((x) => x.kind === 'sticker' && x.id === stickerArtId(item.id)).length);
  const onDesk = useSettings((s) => s.settings.desk.items.some((d) => d.id === item.id));
  const exclusive = !!item.achievement;
  const levelLocked = !!item.levelRequired && level < item.levelRequired;
  const buy = () => {
    const r = buyItem(item);
    if (!r.ok) { toast('Can’t buy yet', r.error, 'warning'); return; }
    if (item.category === 'sticker') { placeSticker(stickerArtId(item.id)); toast(`Bought ${item.name}`, 'It’s stuck on the board page behind the store. Use Pin up in the top bar to put stickers on any page.', 'reward'); }
    else if (item.category === 'desk_item') { addToDesk(item.id); toast(`Bought ${item.name}`, 'It’s on your desk on the Today page.', 'reward'); }
    else if (item.category === 'frame') toast(`Bought ${item.name}`, 'Pick it in the Pin up tray when you pin a picture.', 'reward');
    else if (item.equip) { equipItem(item, true); toast(`Bought ${item.name}`, 'Equipped!', 'reward'); }
  };
  const on = owned && isEquipped(item);
  return (
    <div className={`store-card ${owned ? 'owned' : ''} ${exclusive ? 'exclusive' : ''} ${!owned && exclusive ? 'locked' : ''}`}>
      <div className="cos-preview">
        <CosmeticPreview item={item} />
        {!owned && exclusive && <span className="cos-lock"><PixelIcon name="lock" size={28} /></span>}
      </div>
      <div className="row between" style={{ gap: 6 }}>
        <strong className="ellipsis">{item.name}</strong>
        {owned ? <span className="badge good">{on ? 'equipped' : 'owned'}</span>
          : exclusive ? <span className="badge gold">exclusive</span>
          : <span className="store-price"><PixelIcon name="coin" size={16} />{item.price}</span>}
      </div>
      <div className="small muted">{item.description}</div>
      <div className="store-actions">
        {!owned && exclusive && <span className="tiny"><PixelIcon name="star" size={12} /> Earn the <strong>{achievementName(item.achievement)}</strong> achievement</span>}
        {!owned && !exclusive && <>
          <button className="btn sm primary" disabled={levelLocked || coins < item.price} onClick={buy}>Buy</button>
          {levelLocked && <span className="badge warn">Lv {item.levelRequired}</span>}
          {!levelLocked && coins < item.price && <span className="tiny muted">{item.price - coins} more coins</span>}
        </>}
        {owned && item.category === 'sticker' && <>
          <button className="btn sm primary" onClick={() => { if (!placeSticker(stickerArtId(item.id))) toast('Too many stickers', `You can have up to ${MAX_STICKERS} on screen. Peel some off first.`, 'warning'); }}>Stick on screen</button>
          {placed > 0 && <span className="tiny muted">{placed} on screen</span>}
        </>}
        {owned && item.category === 'frame' && <span className="tiny muted">In your Pin up tray</span>}
        {owned && item.category === 'desk_item' && (onDesk ? <span className="tiny muted">On your desk</span> : <button className="btn sm primary" onClick={() => addToDesk(item.id)}>Put on desk</button>)}
        {owned && item.equip && <button className={`btn sm ${on ? '' : 'primary'}`} onClick={() => equipItem(item, !on)}>{on ? 'Unequip' : 'Equip'}</button>}
      </div>
    </div>
  );
}

/** A filterable grid of cosmetic cards. */
export function CosmeticGrid({ items, owned, coins, level, cats }: {
  items: ShopItem[]; owned: Set<string>; coins: number; level: number; cats?: ShopCategory[];
}) {
  const [cat, setCat] = useState<ShopCategory | 'all'>('all');
  const present = (cats ?? [...new Set(items.map((i) => i.category))]).filter((c) => items.some((i) => i.category === c));
  const shown = items.filter((i) => cat === 'all' || i.category === cat);
  return (
    <div className="col">
      {present.length > 1 && (
        <div className="row wrap">
          <button className="chip" aria-pressed={cat === 'all'} onClick={() => setCat('all')}>All</button>
          {present.map((c) => <button key={c} className="chip" aria-pressed={cat === c} onClick={() => setCat(c)}>{CAT_LABEL[c]}</button>)}
        </div>
      )}
      <div className="store-grid">
        {shown.map((i) => <CosmeticCard key={i.id} item={i} owned={owned.has(i.id)} coins={coins} level={level} />)}
      </div>
      {!shown.length && <p className="muted small">Nothing here yet.</p>}
    </div>
  );
}
