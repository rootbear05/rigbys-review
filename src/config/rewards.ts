// Reward economy, shop catalogue and achievements.
// All rewards are cosmetic: nothing educational is ever locked behind coins.
import { ROOM_CATALOG } from './room';
import { COSMETICS } from './cosmetics';

export const XP_RULES = {
  perActiveStudyMinute: 2,
  perActiveStudyMinuteCoins: 1,
  dailyStudyMinuteCap: 240,         // minutes per day that earn rewards
  lessonComplete: { xp: 25, coins: 10 },
  topicMastered: { xp: 100, coins: 50 },
  /** practice: base per correct answer by difficulty; scaled by independence */
  perCorrect: { easy: 4, medium: 7, hard: 11 },
  coinsPerCorrect: { easy: 1, medium: 2, hard: 3 },
  independentBonus: 1.25,
  /** extra for beating your previous best accuracy on the same topic+mode */
  improvementBonus: { xp: 20, coins: 10 },
  perfectBonus: { xp: 15, coins: 8 },
  streakDaily: { xp: 10, coins: 5 },
  /** Anti-farming: the same source (topic+mode) pays full rewards this many times per day, then decays */
  fullRewardRepeatsPerDay: 3,
  decayFactor: 0.4,
  minimumFactor: 0.1,
};

/** XP needed to reach `level` (level 1 = 0 xp). Gentle quadratic curve. */
export function xpForLevel(level: number) {
  return Math.round(50 * (level - 1) * (level - 1) + 50 * (level - 1));
}

export function levelFromXp(xp: number) {
  let lvl = 1;
  while (xpForLevel(lvl + 1) <= xp) lvl++;
  const cur = xpForLevel(lvl);
  const next = xpForLevel(lvl + 1);
  return { level: lvl, into: xp - cur, needed: next - cur, progress: (xp - cur) / (next - cur) };
}

export type ShopCategory =
  | 'theme' | 'wallpaper' | 'icons' | 'outfit' | 'expression' | 'player_skin' | 'cursor' | 'window' | 'decor' | 'sound' | 'room' | 'cat'
  | 'effect' | 'xpbar' | 'title' | 'sticker' | 'rigby_skin' | 'rigby_hat' | 'rigby_face' | 'rigby_neck' | 'rigby_prop'
  | 'frame' | 'desk_item' | 'desk_wall' | 'desk_board';

export interface ShopItem {
  id: string;
  name: string;
  category: ShopCategory;
  price: number;
  description: string;
  /** what equipping it sets (settings key -> value) */
  equip?: { key: string; value: string };
  levelRequired?: number;
  preview?: string; // css color / emoji-free short token used by the UI swatch
  /** exclusive: not for sale, added to your collection when this achievement unlocks */
  achievement?: string;
}

export const SHOP: ShopItem[] = [
  // themes
  { id: 'theme_strawberry_milk', name: 'Strawberry Milk theme', category: 'theme', price: 120, description: 'Soft pink desktop theme.', equip: { key: 'theme', value: 'strawberry_milk' }, preview: '#E8AFB8' },
  { id: 'theme_blueberry_dream', name: 'Blueberry Dream theme', category: 'theme', price: 120, description: 'Dusty blue desktop theme.', equip: { key: 'theme', value: 'blueberry_dream' }, preview: '#9DB2D3' },
  { id: 'theme_lavender_haze', name: 'Lavender Haze theme', category: 'theme', price: 150, description: 'Calm purple theme.', equip: { key: 'theme', value: 'lavender_haze' }, preview: '#B9A8D3' },
  { id: 'theme_vanilla_cream', name: 'Vanilla Cream theme', category: 'theme', price: 150, description: 'Warm vanilla theme.', equip: { key: 'theme', value: 'vanilla_cream' }, preview: '#D9C99A' },
  { id: 'theme_chocolate_mocha', name: 'Chocolate Mocha theme', category: 'theme', price: 200, description: 'Cocoa and latte theme.', equip: { key: 'theme', value: 'chocolate_mocha' }, preview: '#A68A73', levelRequired: 3 },
  { id: 'theme_midnight_forest', name: 'Midnight Forest theme', category: 'theme', price: 250, description: 'Dark green night-study theme.', equip: { key: 'theme', value: 'midnight_forest' }, preview: '#4F6B4A', levelRequired: 4 },
  { id: 'theme_classic_98', name: 'Classic 98 theme', category: 'theme', price: 300, description: 'Teal desktop and grey windows.', equip: { key: 'theme', value: 'classic_98' }, preview: '#008080', levelRequired: 5 },
  // wallpapers (procedural patterns)
  { id: 'wp_checker', name: 'Gingham wallpaper', category: 'wallpaper', price: 40, description: 'Picnic gingham pattern.', equip: { key: 'wallpaper', value: 'checker' } },
  { id: 'wp_dots', name: 'Polka dots wallpaper', category: 'wallpaper', price: 40, description: 'Soft polka dots.', equip: { key: 'wallpaper', value: 'dots' } },
  { id: 'wp_stripes', name: 'Candy stripes wallpaper', category: 'wallpaper', price: 50, description: 'Diagonal stripes.', equip: { key: 'wallpaper', value: 'stripes' } },
  { id: 'wp_hills', name: 'Tea hills wallpaper', category: 'wallpaper', price: 90, description: 'Pixel tea plantation hills at dusk.', equip: { key: 'wallpaper', value: 'hills' } },
  { id: 'wp_stars', name: 'Starry night wallpaper', category: 'wallpaper', price: 90, description: 'Pixel stars over a quiet sky.', equip: { key: 'wallpaper', value: 'stars' } },
  // icon packs
  { id: 'icons_round', name: 'Bubble icon frames', category: 'icons', price: 60, description: 'Round frames behind widget icon tiles.', equip: { key: 'iconStyle', value: 'round' } },
  { id: 'icons_sticker', name: 'Sticker icon frames', category: 'icons', price: 80, description: 'White sticker outlines around icons.', equip: { key: 'iconStyle', value: 'sticker' } },
  // Rigby's outfits and accessories live in cosmetics.ts (old ids kept there)
  // music player skins
  { id: 'skin_cassette', name: 'Cassette skin', category: 'player_skin', price: 80, description: 'Music player looks like a cassette deck.', equip: { key: 'playerSkin', value: 'cassette' } },
  { id: 'skin_lcd', name: 'Green LCD skin', category: 'player_skin', price: 80, description: 'Old MP3 player LCD screen.', equip: { key: 'playerSkin', value: 'lcd' } },
  // cursors
  { id: 'cursor_leaf', name: 'Leaf cursor', category: 'cursor', price: 60, description: 'Pixel leaf mouse cursor.', equip: { key: 'cursor', value: 'leaf' } },
  { id: 'cursor_pencil', name: 'Pencil cursor', category: 'cursor', price: 60, description: 'Pixel pencil mouse cursor.', equip: { key: 'cursor', value: 'pencil' } },
  // window decorations
  { id: 'window_lace', name: 'Lace widget tabs', category: 'window', price: 90, description: 'Scalloped lace pattern on widget tabs.', equip: { key: 'windowStyle', value: 'lace' } },
  { id: 'window_glossy', name: 'Glossy widget tabs', category: 'window', price: 90, description: 'Y2K glossy gradient widget tabs.', equip: { key: 'windowStyle', value: 'glossy' } },
  // UI sounds
  { id: 'sound_chime', name: 'Chime sound pack', category: 'sound', price: 50, description: 'Soft bell UI sounds.', equip: { key: 'soundPack', value: 'chime' } },
  { id: 'sound_8bit', name: '8-bit sound pack', category: 'sound', price: 50, description: 'Chiptune UI sounds.', equip: { key: 'soundPack', value: 'chip' } },
  // skins, gear, UI cosmetics, stickers and achievement exclusives
  ...COSMETICS,
  // room decor and cat items (placed from the Cozy Store and the Room widget; no equip)
  ...ROOM_CATALOG.filter((i) => i.price > 0).map((i): ShopItem => ({
    id: i.id, name: i.name, category: i.kind === 'cat' ? 'cat' : 'room', price: i.price, description: i.description, levelRequired: i.levelRequired,
  })),
];

export interface AchievementDef {
  id: string;
  name: string;
  description: string;
  xp: number;
  coins: number;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first_boot', name: 'Hello, Rigby', description: 'Start Rigby’s Review for the first time.', xp: 10, coins: 20 },
  { id: 'first_lesson', name: 'First Lesson', description: 'Complete a Teach Me lesson.', xp: 20, coins: 10 },
  { id: 'first_practice', name: 'Warm-up', description: 'Finish a practice session.', xp: 20, coins: 10 },
  { id: 'perfect_10', name: 'Flawless', description: 'Score 100% on a practice session of 10+ questions.', xp: 50, coins: 30 },
  { id: 'independent_10', name: 'On My Own', description: 'Solve 10 problems without hints.', xp: 40, coins: 20 },
  { id: 'independent_50', name: 'Self-Reliant', description: 'Solve 50 problems without hints.', xp: 100, coins: 60 },
  { id: 'study_1h', name: 'Focused Hour', description: 'Study 60 active minutes in one day.', xp: 40, coins: 25 },
  { id: 'study_10h', name: 'Ten Hours In', description: 'Study 10 active hours in total.', xp: 120, coins: 80 },
  { id: 'streak_3', name: 'Three-Day Streak', description: 'Study 3 days in a row.', xp: 40, coins: 25 },
  { id: 'streak_7', name: 'Week of Matcha', description: 'Study 7 days in a row.', xp: 100, coins: 70 },
  { id: 'library_1', name: 'Librarian', description: 'Make a reviewer from your first file.', xp: 20, coins: 15 },
  { id: 'library_10', name: 'Archivist', description: 'Make reviewers from 10 files.', xp: 60, coins: 40 },
  { id: 'topic_master', name: 'Topic Master', description: 'Reach 80% mastery on a topic.', xp: 60, coins: 40 },
  { id: 'cube_solved', name: 'Cube Cracked', description: 'Solve the Rubik\'s Cube.', xp: 50, coins: 30 },
  { id: 'quiz_show_win', name: 'Champion', description: 'Win a Quiz Show.', xp: 40, coins: 25 },
  { id: 'elimination_win', name: 'Last One Standing', description: 'Win Elimination Mode.', xp: 60, coins: 40 },
  { id: 'shopper', name: 'Treat Yourself', description: 'Buy something from the reward shop.', xp: 10, coins: 0 },
  { id: 'level_5', name: 'Level 5', description: 'Reach level 5.', xp: 0, coins: 50 },
  { id: 'solver_used', name: 'Show Your Work', description: 'Use a step-by-step solver.', xp: 10, coins: 5 },
  { id: 'note_taker', name: 'Note Taker', description: 'Write a note.', xp: 10, coins: 5 },
  { id: 'lessons_5', name: 'Bookworm', description: 'Finish lessons on 5 different topics.', xp: 50, coins: 30 },
  { id: 'answers_100', name: 'Century', description: 'Answer 100 questions correctly.', xp: 80, coins: 50 },
  { id: 'level_10', name: 'Level 10', description: 'Reach level 10.', xp: 0, coins: 120 },
  { id: 'collector', name: 'Collector', description: 'Own 10 cosmetics.', xp: 30, coins: 20 },
  { id: 'memory_win', name: 'Sharp Memory', description: 'Find every pair in Flashcard Memory.', xp: 20, coins: 10 },
  { id: 'chess_win', name: 'Échec et Mat', description: 'Checkmate Le Rigby at chess.', xp: 30, coins: 15 },
];
