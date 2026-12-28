// Original pixel art for things that stand on the desk widget, plus the catalogue of frames, walls and
// pin-up boards. Sprites use the cosmeticArt grid format ('.' = clear; letters = PAL colours).
import { pixelArt, STICKER_ART, PROP_ART, type PixelSprite } from './cosmeticArt';
import { PIN_SPRITES } from './pinArt';

export const DESK_ART: Record<string, PixelSprite> = {
  lamp: { rows: [
    '...oooooo...', '..oyyyyyyo..', '.oyeeeeeyyo.', 'oyyyyyyyyyyo', 'oooooooooooo', '.....oko....', '....oko.....', '...oko......',
    '...oko......', '....oko.....', '.....oko....', '.....oko....', '.....oko....', '...okkkko...', '..okkkkkko..', '..oooooooo..'] },
  mug: { rows: ['...o..o....', '..o..o.....', '.ooooooo...', '.obbbbbooo.', '.obwbbbo.o.', '.obbbbbo.o.', '.obbbbbooo.', '.obbbbbo...', '..ooooo....'] },
  plant: { rows: [
    '....oo....', '...oGGo...', '.oo.oGo.oo', 'oGGooGooGo', 'oDGGoGoGDo', '.oDGGGGDo.', '..ooGGoo..', '.oooooooo.', '.orrrrrro.',
    '..orrrro..', '..orRRro..', '..oooooo..'], pal: { r: '#C8643C', R: '#9A4A2C' } },
  laptop: { rows: [
    '..oooooooooooo..', '..okkkkkkkkkko..', '..okbbbbbbbbko..', '..okbwwbbbbbko..', '..okbbbbbwbbko..', '..okbbbbbbbbko..',
    '..okkkkkkkkkko..', '.oooooooooooooo.', 'ollllllllllllllo', 'oggggggggggggggo', '.oooooooooooooo.'] },
  pencils: { rows: ['..r.....', '.ory.b..', '.oryobo.', '.oryobo.', 'oooooooo', 'opppppPo', 'opwpppPo', 'opppppPo', 'opppppPo', 'oPPPPPPo', 'oooooooo'] },
  globe: { rows: [
    '...oooo...', '..obbbbo..', '.obGGbbbo.', 'obGGGbbGbo', 'obbGbbGGbo', 'obbbbbGGbo', '.obbGbbbo.', '..obbbbo..', '...oooo...',
    '....on....', '....on....', '..oNNNNo..', '.oooooooo.'] },
  clock: { rows: ['.oo....oo.', 'oyyo..oyyo', '.oooooooo.', 'orwwwwwwro', 'orwwkwwwro', 'orwwkwwwro', 'orwwkkkwro', 'orwwwwwwro', '.orrrrrro.', '.oo....oo.'] },
  candle: { rows: ['..y...', '.yey..', '.yey..', '..o...', '.oooo.', '.owwpo', '.owwpo', '.owwpo', '.owwpo', 'oooooo', 'onnnno', 'oooooo'] },
  duck: { rows: ['...ooo....', '..oyyyo...', '..oykyoo..', '..oyyyrro.', 'o..oyyoo..', 'oyooyyyyo.', 'oyyyyyyyyo', '.oyyyyyyo.', '..oooooo..'] },
  snowglobe: { rows: ['...oooo...', '..oqqwqo..', '.oqwqqqwo.', 'oqqqGqqqqo', 'oqwqGGqwqo', 'oqqGGGGqqo', '.oqqnnqqo.', '..oooooo..', '.orrrrrro.', '.oRRRRRRo.', '.oooooooo.'] },
  radio: { rows: ['..........o...', '.........o....', '.oooooooooooo.', 'onnnnnnnnnnnno', 'onkokokonyyyno', 'onokokoknyyyno', 'onkokokonnnnno', 'onokokoknkonno', 'onnnnnnnnnnnno', '.oooooooooooo.'] },
  books: { rows: ['..oooooooo..', '..orrrrrrro.', '..oooooooooo', '.oGGGGGGGGo.', '.oGyGGGGGGo.', '.oooooooooo.', 'oooooooooooo', 'obbbbbbbbbbo', 'obybbbbbbbbo', 'oooooooooooo'] },
  photo: { rows: ['oooooooooo', 'onnnnnnnno', 'onbbbbbbno', 'onbbyybbno', 'onGGbbbbno', 'onGGGGbGno', 'onnnnnnnno', 'oooooooooo', '...onno...', '..oooooo..'] },
  teapot: { rows: [
    '.......oo.......', '......oPPo......', '....oooooooo....', '...oppppppppo...', 'o.oppwpppppppooo', 'oooppppppppppo.o',
    '.oopPppPppPppo.o', '..opppppppppoo.o', '..oppppppppppooo', '...oppppppppo...', '....oooooooo....'] },
  fishbowl: { rows: [
    '..oooooooo..', '.oqqqqqqqwo.', 'oqqqqqqqqqqo', 'obbbbbbbbbbo', 'obbbfbbbbbbo', 'obbfffkbbGbo', 'obbbfbbbbGbo', 'obbbbbbbGGbo',
    '.obnnnnnnbo.', '..oooooooo..'], pal: { f: '#F08A3C' } },
  bonsai: { rows: [
    '...oooo.....', '..oGGGGoooo.', '.oGDGGGGGGGo', '..ooooGDGoo.', '.oGGo.oNo...', 'oGDGGooNo...', '.oooNNNo....', '....oNo.....',
    '.oooooooooo.', '.obbbbbbbbo.', '..oBBBBBBo..', '..oooooooo..'] },
  turntable: { rows: [
    '..oooooooooo....', '.okkkkkkkkkko.o.', 'okkgkkkrkkkkkoko', '.okkkkkkkkkko.o.', 'oooooooooooooooo', 'onnnnnnnnnnnnnno',
    'onNnnnnnnnnngyno', 'onnnnnnnnnnnnnno', 'oooooooooooooooo'] },
  piggy: { rows: [
    '....oooo....', '....oyyo....', '..oooooooo..', '.oppppppppo.', 'opkppppppppo', 'oppppppppPPo', 'oppppppppPko', '.oppppppppo.',
    '..oPo..oPo..', '..oo....oo..'] },
  console: { rows: [
    'oooooooooooooo', 'ouuuuuuuuuuuuo', 'ouUUUUUUUUUUuo', 'ouukkkkkkkkuuo', 'ouuuuuuuuuurgo', 'oooooooooooooo', '......o.......', '.......o......',
    '..oooooooooo..', '.okkkkkkkkkko.', 'okwkkkkkkrbkko', '.okkkkkkkkkko.', '..oo......oo..'] },
  inkwell: { rows: [
    '.......oo', '......owo', '.....owwo', '....owlo.', '...owlo..', '..oolo...', '.okkoko..', 'okkkkkko.', 'okbkkkko.', 'okkkkkko.', '.oooooo..'] },
  calculator: PROP_ART.calculator,
  beaker: PROP_ART.beaker,
  magnifier: PROP_ART.magnifier,
  hourglass: PROP_ART.hourglass,
  trophy: PROP_ART.trophy,
  catloaf: PIN_SPRITES.catloaf.sprite,
  cactus: STICKER_ART.cactus,
  boba: STICKER_ART.boba,
};

const cache = new Map<string, { src: string; w: number; h: number }>();
export function deskArt(id: string) {
  const hit = cache.get(id);
  if (hit) return hit;
  const sp = DESK_ART[id];
  if (!sp) return null;
  const a = pixelArt(sp);
  cache.set(id, a);
  return a;
}

/** Ways to display a piece of art. Free ones are always available; the rest come from the store or achievements. */
export const FRAMES: { id: string; name: string; free?: boolean }[] = [
  { id: 'polaroid', name: 'Polaroid', free: true },
  { id: 'wood', name: 'Wooden frame', free: true },
  { id: 'tape', name: 'Taped print', free: true },
  { id: 'crt', name: 'CRT television' },
  { id: 'handheld', name: 'Handheld console' },
  { id: 'film', name: 'Film strip' },
  { id: 'window', name: 'Retro window' },
  { id: 'stamp', name: 'Postage stamp' },
  { id: 'phone', name: 'Pocket phone' },
  { id: 'easel', name: 'Easel canvas' },
  { id: 'cassette', name: 'Cassette label' },
  { id: 'gold', name: 'Gilded frame' },
  { id: 'arcade', name: 'Arcade screen' },
  { id: 'neon', name: 'Neon sign' },
  { id: 'sticky', name: 'Sticky note' },
  { id: 'sketch', name: 'Sketchbook page' },
  { id: 'booth', name: 'Photo-booth strip' },
  { id: 'vinyl', name: 'Record sleeve' },
  { id: 'monitor', name: 'Pixel monitor' },
  { id: 'scroll', name: 'Hanging scroll' },
  { id: 'doily', name: 'Lace doily' },
  { id: 'plaque', name: 'Museum plaque' },
  { id: 'card', name: 'Holo trading card' },
  { id: 'locket', name: 'Heart locket' },
];

export const DESK_WALLS: { id: string; name: string }[] = [
  { id: 'cream', name: 'Cream plaster' }, { id: 'stripes', name: 'Strawberry stripes' }, { id: 'gingham', name: 'Mint gingham' },
  { id: 'brick', name: 'Brick' }, { id: 'wood', name: 'Wood panels' }, { id: 'dots', name: 'Lavender dots' }, { id: 'night', name: 'Night sky' },
  { id: 'sakura', name: 'Sakura paper' }, { id: 'checker', name: 'Pastel checks' }, { id: 'clouds', name: 'Daydream clouds' },
];
export const DESK_BOARDS: { id: string; name: string }[] = [
  { id: 'cork', name: 'Corkboard' }, { id: 'peg', name: 'Pegboard' }, { id: 'chalk', name: 'Chalkboard' }, { id: 'mesh', name: 'Wire grid' }, { id: 'felt', name: 'Ribbon felt board' },
  { id: 'white', name: 'Whiteboard' }, { id: 'quilt', name: 'Patchwork quilt' },
];
