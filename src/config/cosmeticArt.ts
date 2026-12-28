// Original pixel art for stickers and Rigby's gear. Each sprite is a grid of characters ('.' = clear);
// pixelArt() turns it into a crisp SVG data URL that is drawn at a whole-number scale.

export type Palette = Record<string, string>;

export const PAL: Palette = {
  o: '#2b2233', // outline
  w: '#ffffff', m: '#f6e7cb', e: '#fff3b0', s: '#ffd6a5', t: '#e5b47e',
  k: '#3b3b46', g: '#8a8a94', l: '#c9c9cf',
  r: '#d9534f', R: '#a33a36', p: '#f2a7b8', P: '#d16b86',
  y: '#f2c94c', Y: '#b8892a',
  G: '#6aa84f', D: '#3f7a35',
  b: '#6fa8dc', B: '#3d6fa3', u: '#a58cd6', U: '#6b4fa3',
  n: '#9a6b47', N: '#5e3d26', c: '#8fd3c7',
  q: 'rgba(200,230,255,0.5)', // glass
  h: 'rgba(242,120,150,0.55)', // blush
};

export interface PixelSprite { rows: string[]; pal?: Palette }

/** rows → SVG data URL; short rows are padded with clear pixels */
export function pixelArt(sp: PixelSprite): { src: string; w: number; h: number } {
  const pal = { ...PAL, ...sp.pal };
  const w = Math.max(...sp.rows.map((r) => r.length)), h = sp.rows.length;
  let rects = '';
  sp.rows.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const ch = row[x];
      if (ch === '.' || !pal[ch]) { x++; continue; }
      let run = 1;
      while (x + run < row.length && row[x + run] === ch) run++;
      rects += `<rect x="${x}" y="${y}" width="${run}" height="1" fill="${pal[ch]}"/>`;
      x += run;
    }
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges">${rects}</svg>`;
  return { src: `data:image/svg+xml,${encodeURIComponent(svg)}`, w, h };
}

// ---------------------------------------------------------------- stickers
export const STICKER_ART: Record<string, PixelSprite> = {
  strawberry: { rows: [
    '....D..D....', '...DGDDGD...', '..oDGGGGDo..', '.orrDGGDrro.', '.orwrrrrwro.', '.orrrrwrrro.',
    '.orwrrrrrro.', '..orrrwrro..', '..orwrrrro..', '...orrrro...', '....orro....', '.....oo.....'] },
  mushroom: { rows: [
    '...oooooo...', '..orrwwrro..', '.orwwrrrrro.', '.orrrrrwwro.', 'orrwrrrwwrro', 'orrrrrrrrrro',
    'oooooooooooo', '...ommmmo...', '...omwwmo...', '...ommmmo...', '...ommmmo...', '....oooo....'] },
  boba: { rows: [
    '......oo....', '.....oo.....', '..oooooooo..', '..oeeeeeeo..', '..oooooooo..', '..otttttto..',
    '..otttwtto..', '..otNttNto..', '..oNtNNtNo..', '..otNNtNto..', '...oNtNto...', '...oooooo...'] },
  onigiri: { rows: [
    '.....oo.....', '....owwo....', '...owwwwo...', '...owwwwo...', '..owwwwwwo..', '..owwwwwwo..',
    '.owwwwwwwwo.', '.owwkkkkwwo.', 'owwwkkkkwwwo', 'owwwkkkkwwwo', 'oooooooooooo'] },
  dango: { rows: [
    '....oooo....', '...oppppo...', '...oppwpo...', '...oppppo...', '....oooo....', '...owwwwo...',
    '...owwwwo...', '....oooo....', '...oGGGGo...', '...oGGwGo...', '....oooo....', '.....nn.....', '.....nn.....'] },
  moon: { rows: [
    '...oooo.....', '..oyyyo.....', '.oyyyo......', '.oyyo.......', 'oyyyo.......', 'oyyyo.......',
    'oyyyo.......', 'oyyyyo......', '.oyyyyo...o.', '.oyyyyyoooyo', '..oyyyyyyyo.', '...ooooooo..'] },
  cloud: { rows: [
    '....ooo.....', '...owwwo.oo.', '..owwwwwowwo', '.owwwwwwwwwo', 'owwwwwwwwwwo', 'owwlwwwwwlwo',
    'owllllllllwo', '.oooooooooo.'] },
  catface: { rows: [
    '.o........o.', 'omo......omo', 'ompo....opmo', 'ommmoooommmo', 'ommmmmmmmmmo', 'ommkmmmmkmmo',
    'ommkmmmmkmmo', 'ommmmppmmmmo', 'ohmmmkkmmmho', '.ommmmmmmmo.', '..oooooooo..'] },
  cactus: { rows: [
    '.....oo.....', '....oGGo....', '.oo.oGGo....', 'oGGooGDo.oo.', 'oGGoGGGooGGo', '.oGGGDGoGGGo',
    '..ooGGGGGGo.', '....oGDGoo..', '....oGGGo...', '..oooooooo..', '..onnnnnno..', '...onnnno...'] },
  pinkstar: { rows: [
    '.....oo.....', '....oppo....', '....oppo....', 'ooooppppoooo', 'oppppwpppppo', '.oppppppppo.',
    '..oppppppo..', '..opppPppo..', '.opppooPppo.', '.oppo..oPpo.', 'oppo....oPpo', 'ooo......ooo'] },
  // achievement exclusives
  rigby_wave: { rows: [
    '.o........o.', 'ogo......ogo', 'ogpo....opgo', 'ogggoooogggo', 'oggggggggggo', 'ogwkggggkwgo',
    'ogkkggggkkgo', 'oggggppggggo', 'owwwwwwwwwwo', '.owwwppwwwo.', '..oowppwoo..', '....oooo....'] },
  goldstar: { rows: [
    '.....oo.....', '....oeyo....', '....oeyo....', 'ooooeyyyoooo', 'oeeeeyyyyyyo', '.oeyyyyyyYo.',
    '..oyyyyyyo..', '..oyyyyyYo..', '.oyyyooyYYo.', '.oyyo..oYYo.', 'oyyo....oYYo', 'ooo......ooo'] },
  scroll: { rows: [
    '.oooooooooo.', 'otmmmmmmmmto', '.ommmmmmmmo.', '.omkkkkkkmo.', '.ommmmmmmmo.', '.omkkkkkmmo.',
    '.ommmmmmmmo.', '.omkkkkkkmo.', '.ommmmmmmmo.', 'otmmmmmmmmto', '.oooooooooo.'] },
  coin_bag: { rows: [
    '....oooo....', '.....oo.....', '....onno....', '...onnnno...', '..onnnnnno..', '.onnnyyynno.',
    '.onnyynnnno.', '.onnnyyynno.', '.onnnnnyyno.', '.onnyyyynno.', '..onnnnnno..', '...oooooo...'] },
  pi: { rows: [
    'oooooooooooo', 'ommmmmmmmmmo', 'omBBBBBBBBmo', 'ommmBmmBmmmo', 'ommmBmmBmmmo', 'ommmBmmBmmmo',
    'ommmBmmBmmmo', 'ommBBmmBmmmo', 'ommBmmmBBmmo', 'ommmmmmmmmmo', 'oooooooooooo'] },
  diploma: { rows: [
    '.oooooooooo.', 'ommmmrrmmmmo', 'omkkkrrkkkmo', 'ommmmrrmmmmo', 'omkkkrrkkmmo', 'ommmmrrmmmmo',
    '.oooorroooo.', '.....rr.....', '....r..r....', '...r....r...'] },
  treasure: { rows: [
    '..oooooooo..', '.onnnnnnnno.', 'onnnnnnnnnno', 'oyyyyyyyyyyo', 'onnnnyynnnno', 'onnnnYYnnnno',
    'onnnnnnnnnno', 'onnnnnnnnnno', 'oyyyyyyyyyyo', 'oooooooooooo'] },
  cards: { rows: [
    '.oooooo.....', '.orwwwo.....', '.owwwoooooo.', '.owwwowwwwro', '.owrwowwwwwo', '.owwwowrrrwo',
    '.owwwowwrwwo', '.oooooowwwwo', '......owwwro', '......oooooo'] },
  ladybug: { rows: [
    '....oooo....', '...okkkko...', '..ookkkkoo..', '.orrrkkrrro.', 'orkrrkkrrkro', 'orrrrkkrrrro',
    'orrkrkkrkrro', 'orrrrkkrrrro', '.orkrkkrkro.', '..orrkkrro..', '...oooooo...'] },
  // more stickers
  heart: { rows: ['.oo...oo.', 'orroorrro', 'orwrrrrro', 'orrrrrrro', '.orrrrro.', '..orrro..', '...oro...', '....o....'] },
  sun: { rows: ['....y....', '.y..y..y.', '..ooooo..', '.oyyyyyo.', 'yoyeyyyoy', '.oyyyyyo.', '..ooooo..', '.y..y..y.', '....y....'] },
  cherry: { rows: ['.......DD..', '......D....', '.....D.D...', '....D...D..', '.ooo...ooo.', 'orwro.orwro', 'orrro.orrro', '.ooo...ooo.'] },
  sushi: { rows: ['..oooooo..', '.orrwrrwo.', 'orrrrrrrro', 'owwwwwwwwo', 'owwwwwwwwo', '.oooooooo.'] },
  pawprint: { rows: ['.oo..oo..', 'oppooppo.', '.oo..oo..', 'oo.oo..oo', 'po.opo.op', 'oooooo.oo', '.oppppo..', '.oppppo..', '..oooo...'] },
  rainbow: { rows: ['...oooooo...', '..orrrrrro..', '.oryyyyyyro.', 'orybbbbbbyro', 'oryboooobyro', 'oryb....byro', 'oww......wwo', 'oww......wwo', '.oo......oo.'] },
  frog: { rows: ['.oo....oo.', 'owko..okwo', 'oGGooooGGo', 'oGGGGGGGGo', 'oGrGGGGrGo', 'oGGrrrrGGo', '.oGGGGGGo.', 'oGoooooGo.', 'oo.....oo.'] },
  donut: { rows: ['..ooooo..', '.opPpppo.', 'oppppwppo', 'opPo.oPpo', 'opto.otpo', 'ottttttto', '.ottttto.', '..ooooo..'] },
  tulip: { rows: ['.o.o.o.', 'orororo', 'orrrrro', 'orrrrro', '.orrro.', '..oGo..', 'oGoGo..', '.oGGo..', '..oGo..', '..ooo..'] },
  note: { rows: ['....oo...', '...oUUo..', '...oUoUo.', '...oUo.Uo', '...oUo..o', '...oUo...', '.oooUo...', 'oUUUUo...', 'oUUUUo...', '.oooo....'] },
  bunny: { rows: ['.oo...oo.', '.opo.opo.', '.opo.opo.', '..ooooo..', '.owwwwwo.', 'owkwwwkwo', 'owhwpwhwo', 'owwwwwwwo', '.ooooooo.'] },
  sparkle: { rows: ['....y....', '....y....', '...oyo...', '..oyeyo..', 'yyyeweyyy', '..oyeyo..', '...oyo...', '....y....', '....y....'] },
  ghost: { rows: ['..oooo..', '.owwwwo.', 'owkwwkwo', 'owwwwwwo', 'owwpwwwo', 'owwwwwwo', 'owowowow', 'o.o.o.o.'] },
};

// ---------------------------------------------------------------- Rigby gear
export const HAT_ART: Record<string, PixelSprite> = {
  party: { rows: [
    '.......oo.......', '......oyyo......', '......oppo......', '.....oppppo.....', '.....obbbbo.....', '....oppppppo....',
    '....obbbbbbo....', '...oppppppppo...', '...oppyppyppo...', '..oppppppppppo..', '..oyyyyyyyyyyo..', '..oooooooooooo..'] },
  beret: { rows: [
    '.......oo.......', '....oooRRooo....', '..oorrrrrrrroo..', '.orrrrrrrrrrrro.', 'orrrrrrrrrrrrrro', '.oRRRRRRRRRRRRo.', '..oooooooooooo..'] },
  wizard: { rows: [
    '..........oo....', '.........ouo....', '........ouuo....', '.......ouuo.....', '......ouuuo.....', '......ouyuo.....',
    '.....ouuuuuo....', '.....ouuuyuo....', '....ouuuuuuuo...', '....ouyuuuuuo...', '...ouuuuuuuuuo..', 'oooooooooooooooo',
    'oUUUUUUUUUUUUUUo', 'oooooooooooooooo'] },
  headphones: { rows: [
    '....oooooooo....', '..ookkkkkkkkoo..', '.okko......okko.', '.oko........oko.', 'oko..........oko', 'oko..........oko',
    'obbo........obbo', 'obbbo......obbbo', 'obbbo......obbbo', 'obbo........obbo', 'ooo..........ooo'] },
  flowers: { rows: [
    '.oo..oo..oo..oo.', 'oppooyyooppooyyo', 'oPpoyeyooPpoyeyo', 'GooGGooGGooGGooG', '.GG..GG..GG..GG.'] },
  propeller: { rows: [
    '.ooooo....ooooo.', 'orrrrroooobbbbbo', '.ooooooyyoooooo.', '.......oo.......', '.....oooooo.....', '...oorrbbyyoo...',
    '..orrrbbbyyyyo..', '.orrrrbbbbyyyyo.', 'oooooooooooooooo'] },
  bow: { rows: ['oo........oo', 'oppo....oppo', 'opppoooopppo', 'oppPoPPoPppo', 'opppoooopppo', 'oppo....oppo', 'oo........oo'] },
  leaf: { rows: ['.......oo.', '.....ooGGo', '...ooGGGGo', '..oGGDGGo.', '.oGGDGGo..', '.oGDGoo...', 'oDooo.....', 'o.........'] },
  crown: { rows: [
    '.o.....oo.....o.', 'oyo...oyyo...oyo', 'oyyo.oyyyyo.oyyo', 'oyyyoyyyyyyoyyyo', 'oyyyyyyyyyyyyyyo', 'oyyryyybbyyyryyo',
    'oyyyyyyyyyyyyyyo', 'oYYYYYYYYYYYYYYo', 'oooooooooooooooo'] },
  gradcap: { rows: [
    '.......oo.......', '.....ookkoo.....', '...ookkkkkkoo...', '.ookkkkkkkkkkoo.', 'okkkkkkkkkkkkkko', '.ookkkkkkkkkkooy',
    '...okkkkkkkko.oy', '...okkkkkkkko..y', '....oooooooo..yy'] },
  halo: { rows: ['...oooooooooo...', '.ooyyyyyyyyyyoo.', 'oyyo........oyyo', '.ooyyyyyyyyyyoo.', '...oooooooooo...'] },
};

export const FACE_ART: Record<string, PixelSprite> = {
  glasses: { rows: ['.oooo......oooo.', 'owqqqoooooowqqqo', 'oqqqqo....oqqqqo', 'oqqqqo....oqqqqo', '.oooo......oooo.'] },
  sunglasses: { rows: ['oooooo....oooooo', 'okkkwooooookkkwo', 'okwkko....okwkko', '.okko......okko.', '..oo........oo..'] },
  monocle: { rows: ['..........oooo..', '.........oqqqwo.', '.........oqqqqo.', '.........oqqqqo.', '..........oooo..', '...........y....', '............y...', '.............y..'] },
  goggles: { rows: ['..oooo....oooo..', 'nocccwoooocccwon', 'noccccooooccccon', 'noccccooooccccon', '..oooo....oooo..'], pal: { c: 'rgba(143,211,199,0.6)' } },
  blush: { rows: ['.hhh........hhh.', 'hhhhh......hhhhh', '.hhh........hhh.'] },
  starshades: { rows: ['..oo........oo..', 'ooPPoo....ooPPoo', 'oPPPPooooooPPPPo', '.oPPo......oPPo.', 'oPooPo....oPooPo', 'oo..oo....oo..oo'] },
};

export const NECK_ART: Record<string, PixelSprite> = {
  scarf: { rows: ['oooooooooooooooo', 'orrwrrwrrwrrwrro', 'orrrrrrrrrrrrrro', '.ooooorrwroooo..', '......orrrro....', '......orwrro....', '......orrrro....', '......oyoyoo....'] },
  bandana: { rows: ['oooooooooooooooo', 'oppwppppppppwppo', '.oppppwppwppppo.', '..oppppppppppo..', '...oppwppwppo...', '....oppppppo....', '.....oppppo.....', '......oooo......'] },
  bowtie: { rows: ['oo........oo', 'orrro..orrro', 'orrrroorrrro', 'orrro..orrro', 'oo........oo'] },
  bell: { rows: ['oooooooooooooooo', 'orrrrrrrrrrrrrro', 'oooooooyyooooooo', '.....oyyyyo.....', '.....oyYYyo.....', '......oooo......'] },
  medal: { rows: ['obbo....obbo', '.obbo..obbo.', '..obboobbo..', '...obbbbo...', '...oooooo...', '..oyyyyyyo..', '.oyyeyyyyyo.', '.oyyyYYyyyo.', '.oyyyyyyyyo.', '..oyyyyyyo..', '...oooooo...'] },
};

export const PROP_ART: Record<string, PixelSprite> = {
  pencil: { rows: ['.oooo.', 'oppppo', 'oppppo', 'ollllo', 'oyyyYo', 'oyyyYo', 'oyyyYo', 'oyyyYo', 'oyyyYo', 'oyyyYo', 'oyyyYo', 'otttto', '.otto.', '.okko.', '..oo..'] },
  mug: { rows: ['...o..o.....', '..o..o......', 'oooooooooo..', 'onNNNNNNno..', 'ommmmmmmmooo', 'ommpmmpmmo.o', 'ommmmmmmmo.o', 'ommmmmmmmooo', '.ommmmmmo...', '..oooooo....'] },
  book: { rows: ['oooooooooooo', 'obbbbbbbbbmo', 'obbyybbbbbmo', 'obbbbbbbbbmo', 'obbbbbbbbbmo', 'obbbbbbbbbmo', 'obbbbbbbbbmo', 'oBBBBBBBBBmo', 'oooooooooooo'] },
  calculator: { rows: ['oooooooooo', 'okkkkkkkko', 'okccccccko', 'okccccccko', 'okkkkkkkko', 'okwkwkwkro', 'okkkkkkkko', 'okwkwkwkwo', 'okkkkkkkko', 'okwkwkwkwo', 'okkkkkkkko', 'oooooooooo'] },
  beaker: { rows: ['..oooooooo..', '...owwwwo...', '...oqqqqo...', '...oqqqqo...', '...oqqqqo...', '..oqqqqqqo..', '.oqqqqqqqqo.', '.occcwcccco.', 'occcccwcccco', 'occwccccccco', 'occcccccccco', 'oooooooooooo'] },
  magnifier: { rows: ['..oooo......', '.oqqqwo.....', 'oqqqqqwo....', 'oqqqqqqo....', 'oqqqqqqo....', '.oqqqqo.....', '..ooooNo....', '......oNNo..', '.......oNNo.', '........oNNo', '.........ooo'] },
  hourglass: { rows: ['oooooooooo', 'onnnnnnnno', '.oqqqqqqo.', '.oyyyyyyo.', '..oyyyyo..', '...oyyo...', '....oo....', '...oqyo...', '..oqqyqo..', '.oqqqyqqo.', '.oqyyyyqo.', '.oyyyyyyo.', 'onnnnnnnno', 'oooooooooo'] },
  trophy: { rows: ['..oooooooo..', 'oooyeyyyyooo', 'oyoyeyyyyoyo', 'oyoyyyyyyoyo', '.ooyyyyyyoo.', '...oyyyyo...', '....oyyo....', '....oyyo....', '....oYYo....', '...oyyyyo...', '..onnnnnno..', '..oooooooo..'] },
  quill: { rows: ['..........oo', '.........owo', '........owwo', '.......owwo.', '......owwwo.', '.....owwwo..', '....owlwo...', '...owlwo....', '...olwo.....', '..olwo......', '..owo.......', '.oko........', 'oko.........', 'oo..........'] },
};

const cache = new Map<string, { src: string; w: number; h: number }>();
export function artFor(kind: 'sticker' | 'hat' | 'face' | 'neck' | 'prop', id: string) {
  const key = `${kind}:${id}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const table = { sticker: STICKER_ART, hat: HAT_ART, face: FACE_ART, neck: NECK_ART, prop: PROP_ART }[kind];
  const sp = table[id];
  if (!sp) return null;
  const a = pixelArt(sp);
  cache.set(key, a);
  return a;
}

// ---------------------------------------------------------------- cursors (hotspot at the top-left tip)
export const CURSOR_ART: Record<string, PixelSprite> = {
  paw: { rows: [
    'oo..........', 'owo.........', 'owwo........', 'owwwo.......', 'owwwwo......', 'owwwwwo.oo..', 'owwwwoo.opo.',
    'owwoo.oo.oo.', 'ooo..opo.oo.', '.....oo.oppo', '.......opppo', '........ooo.'] },
  heart: { rows: [
    'oo..........', 'oro.........', 'orro........', 'orrro.......', 'orrrro......', 'orrro.oo.oo.', 'oroo.oppopPo',
    'oo...opppppo', '.....oppppPo', '......opppo.', '.......opo..', '........o...'] },
  star: { rows: [
    'oo..........', 'oyo.........', 'oyyo........', 'oyyyo.......', 'oyyyyo......', 'oyyyoo..o...', 'oyoo....oyo.',
    'oo.....oyyyo', '......oyeyyo', '.....ooyyyoo', '.......oyo..', '......o...o.'] },
  wand: { rows: [
    '.....o......', '....oyo.....', '.oooyeyooo..', '..oyyyyyo...', '...oyyyo....', '..oyoooyo...', '..oo.oNo....',
    '.....oNo....', '......oNo...', '.......oNo..', '........oNo.', '.........oo.'] },
};
const HOTSPOT: Record<string, [number, number]> = { paw: [1, 1], heart: [1, 1], star: [1, 1], wand: [10, 10] };

/** a CSS cursor value for a pixel cursor, drawn at 2× */
export function pixelCursor(id: string): string | null {
  const sp = CURSOR_ART[id];
  if (!sp) return null;
  const a = pixelArt(sp);
  const svg = decodeURIComponent(a.src.slice('data:image/svg+xml,'.length))
    .replace(`width="${a.w}" height="${a.h}"`, `width="${a.w * 2}" height="${a.h * 2}"`);
  const [hx, hy] = HOTSPOT[id] ?? [1, 1];
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${hx * 2} ${hy * 2}, auto`;
}
