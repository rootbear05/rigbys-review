// Cosmetics catalogue: UI style (themes, widget frames, cursors, screen effects, XP bars, HUD titles),
// stickers you stick anywhere on the screen, and Rigby's skins and gear. Items with `achievement` are
// exclusives: they cannot be bought and are added to your collection when that achievement unlocks.
import type { ShopItem } from './rewards';
import { VARIANTS } from './rigbyVariants';

/** Rigby skins: a CSS filter over the photos, or the pixel-art redraw. */
export const RIGBY_SKINS: Record<string, { name: string; filter?: string; pixel?: boolean }> = {
  classic: { name: 'Classic Rigby' },
  pixel: { name: 'Pixel Rigby', pixel: true },
  mint: { name: 'Mint Rigby', filter: 'sepia(.85) saturate(2.6) hue-rotate(95deg)' },
  berry: { name: 'Berry Rigby', filter: 'sepia(.85) saturate(2.8) hue-rotate(295deg)' },
  sky: { name: 'Sky Rigby', filter: 'sepia(.85) saturate(2.6) hue-rotate(175deg)' },
  grape: { name: 'Grape Rigby', filter: 'sepia(.85) saturate(2.4) hue-rotate(230deg)' },
  lemon: { name: 'Lemon Rigby', filter: 'sepia(.9) saturate(3.2) hue-rotate(15deg)' },
  noir: { name: 'Noir Rigby', filter: 'grayscale(1) contrast(1.25) brightness(1.05)' },
  golden: { name: 'Golden Rigby', filter: 'sepia(1) saturate(4) hue-rotate(5deg) brightness(1.1) drop-shadow(0 0 6px rgba(255,214,90,.9))' },
  ghost: { name: 'Ghost Rigby', filter: 'grayscale(.6) brightness(1.35) opacity(.72) drop-shadow(0 0 8px rgba(160,200,255,.9))' },
  pocket: { name: 'Pocket Rigby', pixel: true, filter: 'grayscale(1) sepia(1) hue-rotate(45deg) saturate(1.6) contrast(1.1)' },
  // variants with their own accessories and personality (config/rigbyVariants.ts)
  chef: { name: 'Chef Rigby' },
  evil: { name: 'Evil Rigby', filter: 'sepia(.5) saturate(1.6) hue-rotate(225deg) brightness(.78) contrast(1.15)' },
  girl: { name: 'Girl Rigby' },
  pirate: { name: 'Pirate Rigby' },
  detective: { name: 'Detective Rigby', filter: 'sepia(.35) contrast(1.05)' },
  rockstar: { name: 'Rockstar Rigby' },
  sleepy: { name: 'Sleepy Rigby', filter: 'saturate(.75) brightness(1.06)' },
};

/** a skin's shop text: what it looks like, then who that Rigby is */
const about = (skin: string, look: string) => `${look} ${VARIANTS[skin]?.personality ?? ''}`.trim();

const it = (o: ShopItem) => o;

export const COSMETICS: ShopItem[] = [
  // ---------- Rigby skins
  it({ id: 'rigby_pixel', name: 'Pixel Rigby', category: 'rigby_skin', price: 220, description: about('pixel', 'Rigby redrawn as pixel art, everywhere he appears.'), equip: { key: 'rigbySkin', value: 'pixel' } }),
  it({ id: 'rigby_mint', name: 'Mint Rigby', category: 'rigby_skin', price: 120, description: about('mint', 'A minty-fresh recolour.'), equip: { key: 'rigbySkin', value: 'mint' } }),
  it({ id: 'rigby_berry', name: 'Berry Rigby', category: 'rigby_skin', price: 120, description: about('berry', 'A berry-pink recolour.'), equip: { key: 'rigbySkin', value: 'berry' } }),
  it({ id: 'rigby_sky', name: 'Sky Rigby', category: 'rigby_skin', price: 120, description: about('sky', 'A sky-blue recolour.'), equip: { key: 'rigbySkin', value: 'sky' } }),
  it({ id: 'rigby_grape', name: 'Grape Rigby', category: 'rigby_skin', price: 150, description: about('grape', 'A grape-purple recolour.'), equip: { key: 'rigbySkin', value: 'grape' } }),
  it({ id: 'rigby_lemon', name: 'Lemon Rigby', category: 'rigby_skin', price: 150, description: about('lemon', 'A sunny lemon recolour.'), equip: { key: 'rigbySkin', value: 'lemon' } }),
  it({ id: 'rigby_noir', name: 'Noir Rigby', category: 'rigby_skin', price: 180, description: about('noir', 'Black and white, very serious.'), equip: { key: 'rigbySkin', value: 'noir' }, levelRequired: 3 }),
  it({ id: 'rigby_golden', name: 'Golden Rigby', category: 'rigby_skin', price: 0, description: about('golden', 'Shining gold with a soft glow.'), equip: { key: 'rigbySkin', value: 'golden' }, achievement: 'topic_master' }),
  it({ id: 'rigby_ghost', name: 'Ghost Rigby', category: 'rigby_skin', price: 0, description: about('ghost', 'A see-through spooky Rigby.'), equip: { key: 'rigbySkin', value: 'ghost' }, achievement: 'library_10' }),
  it({ id: 'rigby_chef', name: 'Chef Rigby', category: 'rigby_skin', price: 200, description: about('chef', 'Chef hat, neckerchief and spatula.'), equip: { key: 'rigbySkin', value: 'chef' } }),
  it({ id: 'rigby_evil', name: 'Evil Rigby', category: 'rigby_skin', price: 240, description: about('evil', 'Evil eyebrows, a villain collar and a bubbling potion.'), equip: { key: 'rigbySkin', value: 'evil' } }),
  it({ id: 'rigby_girl', name: 'Girl Rigby', category: 'rigby_skin', price: 200, description: about('girl', 'A big hair bow, lashes, rosy cheeks and a heart locket.'), equip: { key: 'rigbySkin', value: 'girl' } }),
  it({ id: 'rigby_pirate', name: 'Pirate Rigby', category: 'rigby_skin', price: 220, description: about('pirate', 'Tricorn hat, eyepatch and cutlass.'), equip: { key: 'rigbySkin', value: 'pirate' } }),
  it({ id: 'rigby_detective', name: 'Detective Rigby', category: 'rigby_skin', price: 220, description: about('detective', 'Deerstalker cap, cape collar and magnifying glass.'), equip: { key: 'rigbySkin', value: 'detective' } }),
  it({ id: 'rigby_rockstar', name: 'Rockstar Rigby', category: 'rigby_skin', price: 260, description: about('rockstar', 'Shades, spiked collar and a red electric guitar.'), equip: { key: 'rigbySkin', value: 'rockstar' }, levelRequired: 3 }),
  it({ id: 'rigby_sleepy', name: 'Sleepy Rigby', category: 'rigby_skin', price: 180, description: about('sleepy', 'Nightcap and teddy bear.'), equip: { key: 'rigbySkin', value: 'sleepy' } }),
  it({ id: 'rigby_pocket', name: 'Pocket Rigby', category: 'rigby_skin', price: 0, description: about('pocket', 'Pixel Rigby on a green handheld screen.'), equip: { key: 'rigbySkin', value: 'pocket' }, achievement: 'perfect_10' }),

  // ---------- hats (old ids kept so earlier purchases still count)
  it({ id: 'hat_party', name: 'Party hat', category: 'rigby_hat', price: 60, description: 'A striped party cone.', equip: { key: 'rigbyHat', value: 'party' } }),
  it({ id: 'hat_beret', name: 'Artist beret', category: 'rigby_hat', price: 80, description: 'A red beret, slightly tilted.', equip: { key: 'rigbyHat', value: 'beret' } }),
  it({ id: 'hat_headphones', name: 'Study headphones', category: 'rigby_hat', price: 110, description: 'For lo-fi study sessions.', equip: { key: 'rigbyHat', value: 'headphones' } }),
  it({ id: 'hat_flowers', name: 'Flower crown', category: 'rigby_hat', price: 120, description: 'Little pink and yellow blossoms.', equip: { key: 'rigbyHat', value: 'flowers' } }),
  it({ id: 'hat_propeller', name: 'Propeller cap', category: 'rigby_hat', price: 90, description: 'Thinking cap, now with lift.', equip: { key: 'rigbyHat', value: 'propeller' } }),
  it({ id: 'hat_wizard', name: 'Wizard hat', category: 'rigby_hat', price: 140, description: 'For calculus sorcery.', equip: { key: 'rigbyHat', value: 'wizard' }, levelRequired: 3 }),
  it({ id: 'expr_bow', name: 'Ribbon bow', category: 'rigby_hat', price: 70, description: 'A pink ribbon bow.', equip: { key: 'rigbyHat', value: 'bow' } }),
  it({ id: 'expr_leaf', name: 'Tea leaf clip', category: 'rigby_hat', price: 50, description: 'A little tea leaf clip.', equip: { key: 'rigbyHat', value: 'leaf' } }),
  it({ id: 'hat_crown', name: 'Champion crown', category: 'rigby_hat', price: 0, description: 'For the winner of the Quiz Show.', equip: { key: 'rigbyHat', value: 'crown' }, achievement: 'quiz_show_win' }),
  it({ id: 'hat_gradcap', name: 'Graduation cap', category: 'rigby_hat', price: 0, description: 'Ten hours of study, earned.', equip: { key: 'rigbyHat', value: 'gradcap' }, achievement: 'study_10h' }),
  it({ id: 'hat_halo', name: 'Halo', category: 'rigby_hat', price: 0, description: 'Fifty problems solved on your own.', equip: { key: 'rigbyHat', value: 'halo' }, achievement: 'independent_50' }),

  // ---------- face
  it({ id: 'expr_glasses', name: 'Study glasses', category: 'rigby_face', price: 70, description: 'Round reading glasses.', equip: { key: 'rigbyFace', value: 'glasses' } }),
  it({ id: 'face_sunglasses', name: 'Cool shades', category: 'rigby_face', price: 100, description: 'Too cool for wrong answers.', equip: { key: 'rigbyFace', value: 'sunglasses' } }),
  it({ id: 'face_monocle', name: 'Monocle', category: 'rigby_face', price: 90, description: 'Quite distinguished.', equip: { key: 'rigbyFace', value: 'monocle' } }),
  it({ id: 'outfit_labcoat', name: 'Lab goggles', category: 'rigby_face', price: 150, description: 'Safety first on chemistry days.', equip: { key: 'rigbyFace', value: 'goggles' }, levelRequired: 3 }),
  it({ id: 'face_blush', name: 'Rosy cheeks', category: 'rigby_face', price: 40, description: 'A little blush.', equip: { key: 'rigbyFace', value: 'blush' } }),
  it({ id: 'face_starshades', name: 'Star shades', category: 'rigby_face', price: 0, description: 'Last one standing gets the star treatment.', equip: { key: 'rigbyFace', value: 'starshades' }, achievement: 'elimination_win' }),

  // ---------- neck
  it({ id: 'outfit_cardigan', name: 'Cozy knit scarf', category: 'rigby_neck', price: 100, description: 'A warm striped scarf.', equip: { key: 'rigbyNeck', value: 'scarf' } }),
  it({ id: 'outfit_hoodie', name: 'Strawberry bandana', category: 'rigby_neck', price: 120, description: 'A pink polka-dot bandana.', equip: { key: 'rigbyNeck', value: 'bandana' } }),
  it({ id: 'neck_bowtie', name: 'Bow tie', category: 'rigby_neck', price: 70, description: 'Dapper and red.', equip: { key: 'rigbyNeck', value: 'bowtie' } }),
  it({ id: 'neck_bell', name: 'Bell collar', category: 'rigby_neck', price: 60, description: 'Jingles (silently).', equip: { key: 'rigbyNeck', value: 'bell' } }),
  it({ id: 'neck_medal', name: 'Gold medal', category: 'rigby_neck', price: 0, description: 'Ten problems solved without hints.', equip: { key: 'rigbyNeck', value: 'medal' }, achievement: 'independent_10' }),

  // ---------- held tools
  it({ id: 'prop_pencil', name: 'Pencil', category: 'rigby_prop', price: 40, description: 'Show your work.', equip: { key: 'rigbyProp', value: 'pencil' } }),
  it({ id: 'prop_mug', name: 'Coffee mug', category: 'rigby_prop', price: 60, description: 'Late-night fuel.', equip: { key: 'rigbyProp', value: 'mug' } }),
  it({ id: 'prop_book', name: 'Textbook', category: 'rigby_prop', price: 70, description: 'A trusty blue textbook.', equip: { key: 'rigbyProp', value: 'book' } }),
  it({ id: 'prop_calculator', name: 'Calculator', category: 'rigby_prop', price: 80, description: 'For days full of numbers.', equip: { key: 'rigbyProp', value: 'calculator' } }),
  it({ id: 'prop_beaker', name: 'Beaker', category: 'rigby_prop', price: 90, description: 'For Chem days.', equip: { key: 'rigbyProp', value: 'beaker' } }),
  it({ id: 'prop_magnifier', name: 'Magnifying glass', category: 'rigby_prop', price: 90, description: 'For reading the fine print.', equip: { key: 'rigbyProp', value: 'magnifier' } }),
  it({ id: 'prop_hourglass', name: 'Hourglass', category: 'rigby_prop', price: 0, description: 'A focused hour in one day.', equip: { key: 'rigbyProp', value: 'hourglass' }, achievement: 'study_1h' }),
  it({ id: 'prop_trophy', name: 'Trophy', category: 'rigby_prop', price: 0, description: 'A hundred correct answers.', equip: { key: 'rigbyProp', value: 'trophy' }, achievement: 'answers_100' }),
  it({ id: 'prop_quill', name: 'Quill', category: 'rigby_prop', price: 0, description: 'For the note taker.', equip: { key: 'rigbyProp', value: 'quill' }, achievement: 'note_taker' }),

  // ---------- themes
  it({ id: 'theme_peach_soda', name: 'Peach Soda theme', category: 'theme', price: 150, description: 'Fizzy peach and cream.', equip: { key: 'theme', value: 'peach_soda' }, preview: '#F4B183' }),
  it({ id: 'theme_mint_choco', name: 'Mint Chocolate theme', category: 'theme', price: 180, description: 'Mint ice cream with cocoa chips.', equip: { key: 'theme', value: 'mint_choco' }, preview: '#8FD3C7' }),
  it({ id: 'theme_sakura_night', name: 'Sakura Night theme', category: 'theme', price: 250, description: 'Dark plum with cherry-blossom pink.', equip: { key: 'theme', value: 'sakura_night' }, preview: '#6B3F5E', levelRequired: 4 }),
  it({ id: 'theme_golden_hour', name: 'Golden Hour theme', category: 'theme', price: 0, description: 'Warm sunset gold.', equip: { key: 'theme', value: 'golden_hour' }, preview: '#E0A458', achievement: 'streak_7' }),
  it({ id: 'theme_pocket', name: 'Pocket Console theme', category: 'theme', price: 0, description: 'Four shades of handheld green.', equip: { key: 'theme', value: 'pocket_console' }, preview: '#8BAC0F', achievement: 'cube_solved' }),

  // ---------- widget frames
  it({ id: 'window_pixel', name: 'Pixel widget frames', category: 'window', price: 90, description: 'Checkered pixel tabs and chunky corners.', equip: { key: 'windowStyle', value: 'pixel' } }),
  it({ id: 'window_washi', name: 'Washi tape frames', category: 'window', price: 110, description: 'Widgets taped on with pastel washi tape.', equip: { key: 'windowStyle', value: 'washi' } }),
  it({ id: 'window_stitch', name: 'Stitched frames', category: 'window', price: 90, description: 'A sewn dashed border on every widget.', equip: { key: 'windowStyle', value: 'stitch' } }),
  it({ id: 'window_gold', name: 'Gold frames', category: 'window', price: 0, description: 'Gilded widget frames.', equip: { key: 'windowStyle', value: 'gold' }, achievement: 'level_10' }),

  // ---------- cursors
  it({ id: 'cursor_paw', name: 'Paw cursor', category: 'cursor', price: 60, description: 'A pink toe-bean pointer.', equip: { key: 'cursor', value: 'paw' } }),
  it({ id: 'cursor_heart', name: 'Heart cursor', category: 'cursor', price: 60, description: 'A little pixel heart.', equip: { key: 'cursor', value: 'heart' } }),
  it({ id: 'cursor_star', name: 'Star cursor', category: 'cursor', price: 70, description: 'A golden star pointer.', equip: { key: 'cursor', value: 'star' } }),
  it({ id: 'cursor_wand', name: 'Magic wand cursor', category: 'cursor', price: 0, description: 'Your first practice session, completed.', equip: { key: 'cursor', value: 'wand' }, achievement: 'first_practice' }),

  // ---------- screen effects
  it({ id: 'fx_sakura', name: 'Sakura petals', category: 'effect', price: 120, description: 'Pink petals drift across the screen.', equip: { key: 'effect', value: 'sakura' } }),
  it({ id: 'fx_snow', name: 'Snowfall', category: 'effect', price: 120, description: 'Soft pixel snow.', equip: { key: 'effect', value: 'snow' } }),
  it({ id: 'fx_leaves', name: 'Autumn leaves', category: 'effect', price: 100, description: 'Falling orange leaves.', equip: { key: 'effect', value: 'leaves' } }),
  it({ id: 'fx_rain', name: 'Cozy rain', category: 'effect', price: 100, description: 'Gentle rain streaks.', equip: { key: 'effect', value: 'rain' } }),
  it({ id: 'fx_fireflies', name: 'Fireflies', category: 'effect', price: 150, description: 'Glowing dots that float and blink.', equip: { key: 'effect', value: 'fireflies' } }),
  it({ id: 'fx_sparkles', name: 'Sparkles', category: 'effect', price: 0, description: 'Twinkles for a three-day streak.', equip: { key: 'effect', value: 'sparkles' }, achievement: 'streak_3' }),
  it({ id: 'fx_confetti', name: 'Confetti', category: 'effect', price: 0, description: 'A party for reaching level 10.', equip: { key: 'effect', value: 'confetti' }, achievement: 'level_10' }),

  // ---------- XP bars
  it({ id: 'xp_hearts', name: 'Heart XP bar', category: 'xpbar', price: 60, description: 'Your level bar fills with hearts.', equip: { key: 'xpBar', value: 'hearts' } }),
  it({ id: 'xp_candy', name: 'Candy XP bar', category: 'xpbar', price: 60, description: 'Candy-cane stripes.', equip: { key: 'xpBar', value: 'candy' } }),
  it({ id: 'xp_rainbow', name: 'Rainbow XP bar', category: 'xpbar', price: 90, description: 'Every colour at once.', equip: { key: 'xpBar', value: 'rainbow' } }),
  it({ id: 'xp_gold', name: 'Gold XP bar', category: 'xpbar', price: 0, description: 'A shimmering gold bar for level 5.', equip: { key: 'xpBar', value: 'gold' }, achievement: 'level_5' }),

  // ---------- HUD titles
  it({ id: 'title_night_owl', name: 'Title: Night Owl', category: 'title', price: 50, description: 'Shown next to your level.', equip: { key: 'title', value: 'Night Owl' } }),
  it({ id: 'title_matcha', name: 'Title: Matcha Enjoyer', category: 'title', price: 50, description: 'Shown next to your level.', equip: { key: 'title', value: 'Matcha Enjoyer' } }),
  it({ id: 'title_cat_person', name: 'Title: Cat Person', category: 'title', price: 50, description: 'Shown next to your level.', equip: { key: 'title', value: 'Cat Person' } }),
  it({ id: 'title_bookworm', name: 'Title: Bookworm', category: 'title', price: 0, description: 'Five lessons finished.', equip: { key: 'title', value: 'Bookworm' }, achievement: 'lessons_5' }),
  it({ id: 'title_champion', name: 'Title: Champion', category: 'title', price: 0, description: 'Won a Quiz Show.', equip: { key: 'title', value: 'Champion' }, achievement: 'quiz_show_win' }),
  it({ id: 'title_flawless', name: 'Title: Flawless', category: 'title', price: 0, description: 'A perfect practice session.', equip: { key: 'title', value: 'Flawless' }, achievement: 'perfect_10' }),
  it({ id: 'title_self_reliant', name: 'Title: Self-Reliant', category: 'title', price: 0, description: 'Fifty problems solved on your own.', equip: { key: 'title', value: 'Self-Reliant' }, achievement: 'independent_50' }),
  it({ id: 'title_archivist', name: 'Title: Archivist', category: 'title', price: 0, description: 'Ten documents in your library.', equip: { key: 'title', value: 'Archivist' }, achievement: 'library_10' }),
  it({ id: 'title_topic_master', name: 'Title: Topic Master', category: 'title', price: 0, description: '80% mastery on a topic.', equip: { key: 'title', value: 'Topic Master' }, achievement: 'topic_master' }),
  it({ id: 'title_speedcuber', name: 'Title: Speedcuber', category: 'title', price: 0, description: 'Solved the Rubik’s Cube.', equip: { key: 'title', value: 'Speedcuber' }, achievement: 'cube_solved' }),

  // ---------- art frames (polaroid, wooden frame and taped print are free)
  it({ id: 'frame_crt', name: 'CRT TV frame', category: 'frame', price: 120, description: 'Your art glowing inside a chunky old television, scanlines and all.' }),
  it({ id: 'frame_handheld', name: 'Handheld frame', category: 'frame', price: 110, description: 'Art on a green handheld console screen.' }),
  it({ id: 'frame_film', name: 'Film strip frame', category: 'frame', price: 70, description: 'A warm film negative with sprocket holes.' }),
  it({ id: 'frame_window', name: 'Retro window frame', category: 'frame', price: 80, description: 'Art in an old desktop window called art.bmp.' }),
  it({ id: 'frame_stamp', name: 'Postage stamp frame', category: 'frame', price: 60, description: 'Perforated edges and a little postmark.' }),
  it({ id: 'frame_phone', name: 'Pocket phone frame', category: 'frame', price: 90, description: 'Art as a phone wallpaper.' }),
  it({ id: 'frame_easel', name: 'Easel canvas frame', category: 'frame', price: 100, description: 'A canvas on a little wooden easel.' }),
  it({ id: 'frame_cassette', name: 'Cassette frame', category: 'frame', price: 80, description: 'Art on a mixtape label.' }),
  it({ id: 'frame_gold', name: 'Gilded frame', category: 'frame', price: 0, description: 'A museum-worthy gold frame.', achievement: 'topic_master' }),
  it({ id: 'frame_arcade', name: 'Arcade screen frame', category: 'frame', price: 0, description: 'Art on an arcade cabinet, marquee lit.', achievement: 'quiz_show_win' }),
  it({ id: 'frame_sticky', name: 'Sticky note frame', category: 'frame', price: 40, description: 'Art on a yellow sticky note with a strip of tape.' }),
  it({ id: 'frame_sketch', name: 'Sketchbook frame', category: 'frame', price: 60, description: 'A spiral sketchbook page with a pencil doodle border.' }),
  it({ id: 'frame_booth', name: 'Photo-booth frame', category: 'frame', price: 90, description: 'Three snaps in a photo-booth strip.' }),
  it({ id: 'frame_vinyl', name: 'Record sleeve frame', category: 'frame', price: 110, description: 'Album cover art with the record peeking out.' }),
  it({ id: 'frame_monitor', name: 'Pixel monitor frame', category: 'frame', price: 110, description: 'A chunky beige computer monitor with a blinking power light.' }),
  it({ id: 'frame_scroll', name: 'Hanging scroll frame', category: 'frame', price: 90, description: 'A silk hanging scroll with wooden rollers.' }),
  it({ id: 'frame_doily', name: 'Lace doily frame', category: 'frame', price: 80, description: 'A round picture on a scalloped lace doily.' }),
  it({ id: 'frame_plaque', name: 'Museum plaque frame', category: 'frame', price: 120, description: 'A dark gallery frame with a brass plaque for the title. Perfect for museum art.' }),
  it({ id: 'frame_card', name: 'Holo card frame', category: 'frame', price: 0, description: 'A shiny holographic trading card.', achievement: 'answers_100' }),
  it({ id: 'frame_locket', name: 'Heart locket frame', category: 'frame', price: 0, description: 'Your art inside a little golden heart locket.', achievement: 'memory_win' }),
  it({ id: 'frame_neon', name: 'Neon sign frame', category: 'frame', price: 0, description: 'A glowing pink neon border.', achievement: 'streak_7' }),

  // ---------- the desk widget: things on the desk, the wall and the pin-up board
  ...([
    ['laptop', 'Laptop', 120], ['pencils', 'Pencil cup', 40], ['globe', 'Desk globe', 80], ['clock', 'Alarm clock', 60], ['candle', 'Candle', 40],
    ['duck', 'Rubber duck', 35], ['radio', 'Radio', 90], ['books', 'Book stack', 50], ['photo', 'Photo frame', 50], ['catloaf', 'Cat loaf plush', 110],
    ['cactus', 'Desk cactus', 40], ['boba', 'Boba tea', 30], ['teapot', 'Teapot', 60], ['fishbowl', 'Fishbowl', 90], ['bonsai', 'Bonsai', 80],
    ['turntable', 'Record player', 120], ['piggy', 'Piggy bank', 50], ['console', 'Game console', 130], ['inkwell', 'Quill and ink', 45],
    ['calculator', 'Calculator', 40], ['beaker', 'Beaker', 45], ['magnifier', 'Magnifying glass', 40], ['hourglass', 'Hourglass', 55],
  ] as const).map(([id, name, price]) => it({ id: `desk_${id}`, name, category: 'desk_item', price, description: 'Stands on your desk. Drag it along the desk to place it.' })),
  it({ id: 'desk_snowglobe', name: 'Snow globe', category: 'desk_item', price: 0, description: 'A tiny wintery tree that shimmers.', achievement: 'streak_3' }),
  it({ id: 'desk_trophy', name: 'Trophy', category: 'desk_item', price: 0, description: 'For the last one standing.', achievement: 'elimination_win' }),
  it({ id: 'desk_lights', name: 'String lights', category: 'desk_item', price: 90, description: 'Warm fairy lights draped over the pin-up board.' }),
  it({ id: 'wall_stripes', name: 'Strawberry stripe wall', category: 'desk_wall', price: 60, description: 'Pink and cream stripes behind your desk.', equip: { key: 'deskWall', value: 'stripes' } }),
  it({ id: 'wall_gingham', name: 'Mint gingham wall', category: 'desk_wall', price: 60, description: 'Picnic gingham in mint.', equip: { key: 'deskWall', value: 'gingham' } }),
  it({ id: 'wall_brick', name: 'Brick wall', category: 'desk_wall', price: 80, description: 'A cosy loft brick wall.', equip: { key: 'deskWall', value: 'brick' } }),
  it({ id: 'wall_wood', name: 'Wood panel wall', category: 'desk_wall', price: 80, description: 'Warm wooden panels.', equip: { key: 'deskWall', value: 'wood' } }),
  it({ id: 'wall_dots', name: 'Lavender dot wall', category: 'desk_wall', price: 60, description: 'Soft lavender polka dots.', equip: { key: 'deskWall', value: 'dots' } }),
  it({ id: 'wall_night', name: 'Night sky wall', category: 'desk_wall', price: 0, description: 'Stars twinkle behind your desk.', equip: { key: 'deskWall', value: 'night' }, achievement: 'level_5' }),
  it({ id: 'wall_sakura', name: 'Sakura paper wall', category: 'desk_wall', price: 70, description: 'Cherry blossoms on soft pink paper.', equip: { key: 'deskWall', value: 'sakura' } }),
  it({ id: 'wall_checker', name: 'Pastel check wall', category: 'desk_wall', price: 60, description: 'Peach and cream checkerboard.', equip: { key: 'deskWall', value: 'checker' } }),
  it({ id: 'wall_clouds', name: 'Daydream cloud wall', category: 'desk_wall', price: 0, description: 'Puffy clouds on a blue sky.', equip: { key: 'deskWall', value: 'clouds' }, achievement: 'study_10h' }),
  it({ id: 'board_white', name: 'Whiteboard', category: 'desk_board', price: 70, description: 'A clean whiteboard with a marker tray.', equip: { key: 'deskBoard', value: 'white' } }),
  it({ id: 'board_quilt', name: 'Patchwork quilt board', category: 'desk_board', price: 90, description: 'A soft patchwork of pastel fabric squares.', equip: { key: 'deskBoard', value: 'quilt' } }),
  it({ id: 'board_peg', name: 'Pegboard', category: 'desk_board', price: 70, description: 'A pegboard with neat holes.', equip: { key: 'deskBoard', value: 'peg' } }),
  it({ id: 'board_chalk', name: 'Chalkboard', category: 'desk_board', price: 90, description: 'A green chalkboard with a doodle or two.', equip: { key: 'deskBoard', value: 'chalk' } }),
  it({ id: 'board_mesh', name: 'Wire grid board', category: 'desk_board', price: 80, description: 'A wire grid for clip-on pin-ups.', equip: { key: 'deskBoard', value: 'mesh' } }),
  it({ id: 'board_felt', name: 'Ribbon felt board', category: 'desk_board', price: 0, description: 'Pink felt crossed with ribbons.', equip: { key: 'deskBoard', value: 'felt' }, achievement: 'lessons_5' }),

  // ---------- stickers (no equip: placed on the screen from the store)
  ...([
    ['strawberry', 'Strawberry', 30], ['mushroom', 'Mushroom', 30], ['boba', 'Boba tea', 40], ['onigiri', 'Onigiri', 40], ['dango', 'Dango', 40],
    ['moon', 'Crescent moon', 35], ['cloud', 'Cloud', 30], ['catface', 'Cat face', 45], ['cactus', 'Cactus', 35], ['pinkstar', 'Pink star', 35],
    ['heart', 'Pixel heart', 25], ['sun', 'Sunshine', 30], ['cherry', 'Cherries', 30], ['sushi', 'Sushi', 40], ['pawprint', 'Paw print', 30],
    ['rainbow', 'Rainbow', 45], ['frog', 'Frog', 40], ['ghost', 'Little ghost', 35], ['donut', 'Donut', 30], ['tulip', 'Tulip', 30],
    ['note', 'Music note', 30], ['bunny', 'Bunny', 45], ['sparkle', 'Sparkle', 25],
  ] as const).map(([id, name, price]) => it({ id: `sticker_${id}`, name: `${name} sticker`, category: 'sticker', price, description: 'Stick it anywhere on your screen.' })),
  ...([
    ['rigby_wave', 'Rigby sticker', 'first_boot'], ['goldstar', 'Gold star sticker', 'first_lesson'], ['scroll', 'Scroll sticker', 'library_1'],
    ['coin_bag', 'Coin bag sticker', 'shopper'], ['pi', 'Pi sticker', 'solver_used'], ['diploma', 'Diploma sticker', 'lessons_5'],
    ['treasure', 'Treasure chest sticker', 'collector'], ['cards', 'Card pair sticker', 'memory_win'], ['ladybug', 'Ladybug sticker', 'chess_win'],
  ] as const).map(([id, name, ach]) => it({ id: `sticker_${id}`, name, category: 'sticker', price: 0, description: 'An exclusive sticker.', achievement: ach })),
];

/** sticker art id from a shop item id */
export const stickerArtId = (itemId: string) => itemId.replace(/^sticker_/, '');
