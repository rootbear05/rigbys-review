// Cozy Store: spend study coins on room decorations, toys for your cat, UI style, stickers and
// Rigby's skins and gear. Achievement exclusives are shown locked until you earn them.
// Bought cat items go outside on the floor strip (where she plays); decor goes into the room.
import { useEffect, useState } from 'react';
import type { AppProps } from '@/app/registry';
import { Tabs, toast } from '@/components/ui';
import { PixelIcon } from '@/components/PixelIcon';
import { ROOM_CATALOG, STORE_WELCOME_COINS, type RoomCatalogItem } from '@/config/room';
import { SHOP, levelFromXp, XP_RULES } from '@/config/rewards';
import { getProfile } from '@/database/repos/misc';
import { buyItem, ownedItems, grantOnce } from '@/services/rewards';
import { useDbQuery } from '@/hooks/useDb';
import { useSettings } from '@/stores/settingsStore';
import { RoomSprite, spriteSize, ownsRoomItem, placeItem, placedCopy, storeAway } from './room';
import { CosmeticGrid, STYLE_CATS, RIGBY_CATS, PINUP_CATS } from '@/features/cosmetics/CosmeticShop';
import './room.css';

type Tab = 'cat' | 'decor' | 'style' | 'stickers' | 'pinups' | 'rigby' | 'exclusive' | 'mine';
const COSMETIC = SHOP.filter((i) => i.category !== 'room' && i.category !== 'cat');

function fitScale(item: RoomCatalogItem) {
  const s = spriteSize(item);
  return Math.max(1, Math.min(4, Math.floor(Math.min(92 / s.h, 150 / s.w))));
}

function Card({ item, coins, level, owned }: { item: RoomCatalogItem; coins: number; level: number; owned: Set<string> }) {
  const placed = useSettings((s) => placedCopy(item.id, s.settings.room.items));
  const has = ownsRoomItem(item.id, owned);
  const locked = !!item.levelRequired && level < item.levelRequired;
  const buy = () => {
    const shopItem = SHOP.find((s) => s.id === item.id);
    if (!shopItem) return;
    const r = buyItem(shopItem);
    if (!r.ok) { toast('Can’t buy yet', r.error, 'warning'); return; }
    const where = item.kind === 'cat' && item.place !== 'wall' ? 'outside' : 'room';
    placeItem(item.id, where);
    toast(`Bought ${item.name}`, where === 'outside' ? 'It’s on the floor strip at the bottom of the screen.' : 'It’s in your room. Drag it where you like.', 'reward');
  };
  return (
    <div className={`store-card ${has ? 'owned' : ''}`}>
      <div className="store-preview"><RoomSprite item={item} scale={fitScale(item)} /></div>
      <div className="row between" style={{ gap: 6 }}>
        <strong className="ellipsis">{item.name}</strong>
        {has ? <span className="badge good">{item.price === 0 ? 'starter' : 'owned'}</span>
          : <span className="store-price"><PixelIcon name="coin" size={16} />{item.price}</span>}
      </div>
      <div className="small muted">{item.description}</div>
      {item.petAction && <div className="tiny muted">She will {{ climb: 'climb and perch on it', bat: 'play with it', sleep: 'nap in it', scratch: 'scratch and stretch on it' }[item.petAction]} when it’s outside.</div>}
      <div className="store-actions">
        {!has && <>
          <button className="btn sm primary" disabled={locked || coins < item.price} onClick={buy}>Buy</button>
          {locked && <span className="badge warn">Lv {item.levelRequired}</span>}
          {!locked && coins < item.price && <span className="tiny muted">{item.price - coins} more coins</span>}
        </>}
        {has && !placed && <>
          <button className="btn sm primary" onClick={() => placeItem(item.id, 'room')}>Place in room</button>
          {item.place !== 'wall' && <button className="btn sm" onClick={() => placeItem(item.id, 'outside')}>Put outside</button>}
        </>}
        {has && placed && <>
          <span className="badge">{placed.where === 'room' ? 'in your room' : 'outside'}</span>
          <button className="btn sm ghost" onClick={() => storeAway(placed.uid)}>Store away</button>
        </>}
      </div>
    </div>
  );
}

export default function StoreApp({ win }: AppProps) {
  const [tab, setTab] = useState<Tab>((win?.props?.tab as Tab) ?? 'cat');
  const profile = useDbQuery(() => getProfile(), []);
  const owned = useDbQuery(() => ownedItems(), []);
  const gifted = useSettings((s) => s.settings.room.welcomeGift);
  const lvl = levelFromXp(profile.xp);

  useEffect(() => {
    if (gifted) return;
    useSettings.getState().update({ room: { welcomeGift: true } });
    if (grantOnce('gift:store-welcome', 0, STORE_WELCOME_COINS, 'Cozy Store welcome gift')) {
      toast('Welcome to the Cozy Store!', `Here are ${STORE_WELCOME_COINS} coins to start decorating.`, 'reward');
    }
  }, [gifted]);

  const roomTab = tab === 'cat' || tab === 'decor' || tab === 'mine';
  const list = tab === 'mine'
    ? ROOM_CATALOG.filter((i) => ownsRoomItem(i.id, owned))
    : roomTab ? ROOM_CATALOG.filter((i) => i.kind === tab).sort((a, b) => a.price - b.price) : [];
  const byCat = (cats: string[]) => (a: { category: string; price: number }, b: { category: string; price: number }) => cats.indexOf(a.category) - cats.indexOf(b.category) || a.price - b.price;
  const cosmetics = tab === 'style' ? COSMETIC.filter((i) => STYLE_CATS.includes(i.category) && !i.achievement).sort(byCat(STYLE_CATS))
    : tab === 'stickers' ? COSMETIC.filter((i) => i.category === 'sticker').sort((a, b) => Number(!!a.achievement) - Number(!!b.achievement) || a.price - b.price)
    : tab === 'pinups' ? COSMETIC.filter((i) => PINUP_CATS.includes(i.category) && !i.achievement).sort(byCat(PINUP_CATS))
    : tab === 'rigby' ? COSMETIC.filter((i) => RIGBY_CATS.includes(i.category) && !i.achievement).sort(byCat(RIGBY_CATS))
    : tab === 'exclusive' ? COSMETIC.filter((i) => i.achievement).sort(byCat([...RIGBY_CATS, ...STYLE_CATS, ...PINUP_CATS, 'sticker']))
    : tab === 'mine' ? COSMETIC.filter((i) => owned.has(i.id)) : [];

  return (
    <div className="col" style={{ height: '100%', gap: 0 }}>
      <div className="store-head">
        <PixelIcon name="store" size={40} />
        <div className="grow">
          <h2 style={{ margin: 0 }}>Cozy Store</h2>
          <div className="small muted">Earn coins by studying: {XP_RULES.perActiveStudyMinuteCoins} per active minute, plus lessons, correct answers and streaks.</div>
        </div>
        <span className="store-coins" title="Your coins"><PixelIcon name="coin" size={24} /><span className="lcd">{profile.coins}</span></span>
      </div>
      <Tabs tabs={[{ id: 'cat', label: 'Cat stuff' }, { id: 'decor', label: 'Room decor' }, { id: 'style', label: 'UI style' }, { id: 'stickers', label: 'Stickers' }, { id: 'pinups', label: 'Pin-ups & desk' }, { id: 'rigby', label: 'Rigby' }, { id: 'exclusive', label: 'Exclusives' }, { id: 'mine', label: 'My stuff' }]} value={tab} onChange={setTab} />
      <div className="study-scroll">
        {tab === 'style' && <p className="small muted" style={{ marginTop: 0 }}>Change how the whole app looks: themes, widget frames, cursors, screen effects, your XP bar and a title next to your level.</p>}
        {tab === 'stickers' && <p className="small muted" style={{ marginTop: 0 }}>Stickers go anywhere on your screen. Drag them around; click one and press Delete to peel it off. The gold-edged ones come from achievements.</p>}
        {tab === 'pinups' && <p className="small muted" style={{ marginTop: 0 }}>Frames for your pictures (a CRT TV, a handheld, film, stamps...), things for your desk, and new walls and pin-up boards for the Desk widget on the Today page.</p>}
        {tab === 'rigby' && <p className="small muted" style={{ marginTop: 0 }}>Dress Rigby up. One item per slot: a skin, a hat, something for the face, something for the neck and a tool to hold.</p>}
        {tab === 'exclusive' && <p className="small muted" style={{ marginTop: 0 }}>These can’t be bought. Each one is yours the moment you earn its achievement.</p>}
        {tab === 'mine' && <p className="small muted" style={{ marginTop: 0 }}>Items in your room can be dragged around in the Cozy room widget. Things outside sit on the floor strip at the bottom of the screen, where your cat walks.</p>}
        {list.length > 0 && <div className="store-grid">
          {list.map((i) => <Card key={i.id} item={i} coins={profile.coins} level={lvl.level} owned={owned} />)}
        </div>}
        {tab === 'mine' && cosmetics.length > 0 && <h3 className="pixel" style={{ margin: '18px 0 8px' }}>Cosmetics</h3>}
        {cosmetics.length > 0 && <CosmeticGrid key={tab} items={cosmetics} owned={owned} coins={profile.coins} level={lvl.level} />}
      </div>
    </div>
  );
}
