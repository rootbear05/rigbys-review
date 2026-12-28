// Cozy room + cat store catalogue. Everything here is bought with coins earned by studying.
// Items marked price 0 are starters everyone owns. Sprites: features/room/roomSprites.ts or
// PixelArt SPRITES (latte, plant, books, mushroom, cassette) or the special 'napcat'.

export type RoomKind = 'decor' | 'cat';
/** floor = stands on the floor (room or outside), wall = hangs on the room wall, any = anywhere in the room */
export type RoomPlace = 'floor' | 'wall' | 'any';
/** what the pet does with it when it sits outside on the floor strip */
export type PetAction = 'climb' | 'bat' | 'sleep' | 'scratch';

export interface RoomCatalogItem {
  id: string;
  name: string;
  kind: RoomKind;
  price: number;
  description: string;
  sprite: string;
  /** palette overrides for colour variants */
  palette?: Record<string, string>;
  place: RoomPlace;
  petAction?: PetAction;
  /** spots the cat can sit on, as fractions of the sprite (x from left, y from top) */
  perches?: { x: number; y: number }[];
  levelRequired?: number;
}

const TREE_PERCHES = [{ x: 0.5, y: 0.03 }, { x: 0.34, y: 0.42 }, { x: 0.72, y: 0.66 }];

export const ROOM_CATALOG: RoomCatalogItem[] = [
  // starters
  { id: 'rug_round', name: 'Matcha rug', kind: 'decor', price: 0, description: 'A soft striped rug. Starter item.', sprite: 'rug_round', place: 'floor' },
  { id: 'cat_bed', name: 'Cushion bed', kind: 'cat', price: 0, description: 'A pink cushion she naps in. Starter item.', sprite: 'cat_bed', place: 'floor', petAction: 'sleep' },
  { id: 'cat_tree', name: 'Cat tree', kind: 'cat', price: 0, description: 'Three perches to climb and nap on. Starter item.', sprite: 'cat_tree', place: 'floor', petAction: 'climb', perches: TREE_PERCHES },
  { id: 'yarn', name: 'Yarn ball', kind: 'cat', price: 0, description: 'She bats it around and chases it. Starter item.', sprite: 'yarn', place: 'floor', petAction: 'bat' },
  // cat toys and furniture
  { id: 'toy_mouse', name: 'Toy mouse', kind: 'cat', price: 30, description: 'A squeaky grey mouse to pounce on.', sprite: 'toy_mouse', place: 'floor', petAction: 'bat' },
  { id: 'feather', name: 'Feather wand', kind: 'cat', price: 45, description: 'Lavender feathers on a stand. She swats at it.', sprite: 'feather', place: 'floor', petAction: 'bat' },
  { id: 'box', name: 'Cardboard box', kind: 'cat', price: 25, description: 'The best toy ever invented. She naps in it.', sprite: 'box', place: 'floor', petAction: 'sleep' },
  { id: 'scratcher', name: 'Scratching post', kind: 'cat', price: 60, description: 'A rope post for a good stretch.', sprite: 'scratcher', place: 'floor', petAction: 'scratch' },
  { id: 'cat_tree_lavender', name: 'Lavender cat tree', kind: 'cat', price: 180, description: 'The cat tree in dreamy lavender.', sprite: 'cat_tree', palette: { R: '#C3AEDD', P: '#A98BC4' }, place: 'floor', petAction: 'climb', perches: TREE_PERCHES, levelRequired: 2 },
  { id: 'cat_bed_matcha', name: 'Matcha cushion bed', kind: 'cat', price: 70, description: 'A green cushion bed.', sprite: 'cat_bed', palette: { R: '#A8C69A', c: '#E8F0DC' }, place: 'floor', petAction: 'sleep' },
  // room decor (decor_* ids are the old desktop decor, so earlier purchases carry over)
  { id: 'decor_plant', name: 'Potted plant', kind: 'decor', price: 45, description: 'A leafy friend in a terracotta pot.', sprite: 'plant', place: 'any' },
  { id: 'decor_tea', name: 'Matcha latte', kind: 'decor', price: 35, description: 'A steaming cup for the shelf.', sprite: 'latte', place: 'any' },
  { id: 'decor_cat', name: 'Sleepy cat plush', kind: 'decor', price: 110, description: 'A plush of your cat, napping.', sprite: 'napcat', place: 'any' },
  { id: 'books', name: 'Book stack', kind: 'decor', price: 30, description: 'A tidy pile of study books.', sprite: 'books', place: 'any' },
  { id: 'mushroom_lamp', name: 'Mushroom lamp', kind: 'decor', price: 40, description: 'A tiny red mushroom night light.', sprite: 'mushroom', place: 'any' },
  { id: 'cassette', name: 'Cassette deck', kind: 'decor', price: 50, description: 'Lo-fi beats, pixel edition.', sprite: 'cassette', place: 'any' },
  { id: 'window_box', name: 'Flower box', kind: 'decor', price: 40, description: 'Little flowers for the windowsill.', sprite: 'window_box', place: 'any' },
  { id: 'clock', name: 'Wall clock', kind: 'decor', price: 45, description: 'Tick, tock, study o\'clock.', sprite: 'clock', place: 'wall' },
  { id: 'frame', name: 'Landscape painting', kind: 'decor', price: 60, description: 'Sunny hills in a wooden frame.', sprite: 'frame', place: 'wall' },
  { id: 'floor_lamp', name: 'Floor lamp', kind: 'decor', price: 70, description: 'A warm reading lamp.', sprite: 'floor_lamp', place: 'floor' },
  { id: 'bookcase', name: 'Bookcase', kind: 'decor', price: 120, description: 'Shelves of colourful books.', sprite: 'bookcase', place: 'floor', levelRequired: 2 },
  { id: 'armchair', name: 'Matcha armchair', kind: 'decor', price: 150, description: 'A tufted green armchair. She may borrow it.', sprite: 'armchair', place: 'floor', petAction: 'sleep', perches: [{ x: 0.5, y: 0.46 }], levelRequired: 3 },
];

export const roomItemById = (id: string) => ROOM_CATALOG.find((i) => i.id === id);

/** One placed copy of an owned item. x is the centre (0..1); y is the bottom edge (0..1, room only). */
export interface PlacedItem { uid: string; id: string; where: 'room' | 'outside'; x: number; y: number; flip?: boolean }

export const DEFAULT_ROOM: PlacedItem[] = [
  { uid: 'start-rug', id: 'rug_round', where: 'room', x: 0.5, y: 0.93 },
  { uid: 'start-bed', id: 'cat_bed', where: 'room', x: 0.28, y: 0.9 },
  { uid: 'start-tree', id: 'cat_tree', where: 'outside', x: 0.04, y: 1 },
  { uid: 'start-yarn', id: 'yarn', where: 'outside', x: 0.2, y: 1 },
];

/** Coins given once when the store is first opened, so there is something to try. */
export const STORE_WELCOME_COINS = 100;
