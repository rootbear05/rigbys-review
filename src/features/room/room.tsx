// Room + floor-strip helpers: which items you own, where each placed copy sits, and the sprite renderer.
import type { CSSProperties } from 'react';
import { ROOM_CATALOG, roomItemById, type PlacedItem, type RoomCatalogItem } from '@/config/room';
import { ownedItems } from '@/services/rewards';
import { useSettings } from '@/stores/settingsStore';
import { PixelGrid, SPRITES, NappingCat, type SpriteName } from '@/components/PixelArt';
import { ROOM_SPRITES, ROOM_PALETTE_EXTRA } from './roomSprites';

export function ownsRoomItem(id: string, owned: Set<string> = ownedItems()) {
  const c = roomItemById(id);
  return !!c && (c.price === 0 || owned.has(id));
}

export function ownedRoomCatalog(owned: Set<string> = ownedItems()): RoomCatalogItem[] {
  return ROOM_CATALOG.filter((c) => ownsRoomItem(c.id, owned));
}

const items = () => useSettings.getState().settings.room.items;
const save = (next: PlacedItem[]) => useSettings.getState().update({ room: { items: next } });

export const placedCopy = (id: string, list = items()) => list.find((p) => p.id === id);

/** Size of an item's sprite in art pixels. */
export function spriteSize(item: RoomCatalogItem): { w: number; h: number } {
  if (item.sprite === 'napcat') return { w: 22, h: 14 };
  const art = ROOM_SPRITES[item.sprite] ?? SPRITES[item.sprite as SpriteName]?.art ?? [''];
  return { w: Math.max(...art.map((r) => r.length)), h: art.length };
}

/** Items are drawn this many room pixels per art pixel, so furniture reads well in the small room. */
export const ROOM_ITEM_SCALE = 1.5;

/** Bottom-edge limits (0..1 of room height) for each kind of placement. */
export function yRange(item: RoomCatalogItem, roomH = 80 / ROOM_ITEM_SCALE, floor = 0.65): [number, number] {
  const h = spriteSize(item).h / roomH;
  const wallMax = Math.max(0.3, floor - 0.05);
  if (item.place === 'wall') return [Math.min(wallMax, h + 0.04), wallMax];
  if (item.place === 'floor') return [Math.min(0.97, floor + 0.05), 0.98];
  return [Math.min(0.98, h + 0.04), 0.98];
}

export function placeItem(id: string, where: 'room' | 'outside') {
  const c = roomItemById(id);
  if (!c || placedCopy(id)) return;
  if (where === 'outside' && c.place === 'wall') return;
  const [y0, y1] = yRange(c);
  const p: PlacedItem = {
    uid: `${id}-${Date.now().toString(36)}`, id, where,
    x: where === 'outside' ? 0.1 + Math.random() * 0.3 : 0.2 + Math.random() * 0.6,
    y: where === 'outside' ? 1 : c.place === 'wall' ? 0.42 : y0 + (y1 - y0) * 0.7,
  };
  save([...items(), p]);
}

export function moveItem(uid: string, patch: Partial<PlacedItem>) {
  save(items().map((p) => {
    if (p.uid !== uid) return p;
    const next = { ...p, ...patch };
    const c = roomItemById(p.id);
    if (c && patch.where === 'room' && p.where === 'outside') {
      const [y0, y1] = yRange(c);
      next.y = c.place === 'wall' ? 0.42 : y0 + (y1 - y0) * 0.7;
    }
    if (patch.where === 'outside') next.y = 1;
    return next;
  }));
}

export function storeAway(uid: string) {
  save(items().filter((p) => p.uid !== uid));
}

/** Draws a catalog item as pixel art at the given scale. */
export function RoomSprite({ item, scale, flip, className, style }: {
  item: RoomCatalogItem; scale: number; flip?: boolean; className?: string; style?: CSSProperties;
}) {
  const st: CSSProperties = { display: 'block', ...(flip ? { transform: 'scaleX(-1)' } : null), ...style };
  if (item.sprite === 'napcat') {
    const s = spriteSize(item);
    return (
      <span className={className} style={{ ...st, width: s.w * scale, height: s.h * scale, position: 'relative', overflow: 'hidden' }}>
        <span style={{ position: 'absolute', left: '50%', bottom: -scale * 2, transform: 'translateX(-50%)' }}><NappingCat size={s.w * scale * 1.5} /></span>
      </span>
    );
  }
  const art = ROOM_SPRITES[item.sprite] ?? SPRITES[item.sprite as SpriteName]?.art;
  if (!art) return null;
  return <PixelGrid art={art} scale={scale} palette={{ ...ROOM_PALETTE_EXTRA, ...item.palette }} className={className} style={st} />;
}
