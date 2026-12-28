// Reward engine: XP, coins, levels, achievements, shop purchases.
// Anti-farming: repeated grants from the same source on the same day decay.
import { all, get, run, scalar, tx } from '@/database/db';
import { getProfile, addNotification } from '@/database/repos/misc';
import { ACHIEVEMENTS, SHOP, XP_RULES, levelFromXp, type ShopItem } from '@/config/rewards';
import { emit } from './events';
import { play } from './sound';
import { localDate, nowIso } from '@/utils';
import { studySecondsBetween, studySecondsOn, studyStreak } from '@/database/repos/progress';
import { useSettings } from '@/stores/settingsStore';

export interface GrantResult { xp: number; coins: number; factor: number; leveledUp: boolean; level: number }

/** How much of a reward this source still pays today (1 = full). */
export function repeatFactor(source: string): number {
  const n = scalar<number>('SELECT COUNT(*) FROM reward_log WHERE source = ? AND local_date = ?', [source, localDate()]) ?? 0;
  if (n < XP_RULES.fullRewardRepeatsPerDay) return 1;
  const extra = n - XP_RULES.fullRewardRepeatsPerDay + 1;
  return Math.max(XP_RULES.minimumFactor, Math.pow(XP_RULES.decayFactor, extra));
}

export function grant(source: string, xp: number, coins: number, note = '', opts: { applyDecay?: boolean; silent?: boolean } = {}): GrantResult {
  const factor = opts.applyDecay === false ? 1 : repeatFactor(source);
  const gx = Math.max(0, Math.round(xp * factor));
  const gc = Math.max(0, Math.round(coins * factor));
  const before = levelFromXp(getProfile().xp).level;
  tx(() => {
    run('UPDATE profile SET xp = xp + ?, coins = coins + ? WHERE id = 1', [gx, gc]);
    run('INSERT INTO reward_log(source, xp, coins, note, local_date, created_at) VALUES(?, ?, ?, ?, ?, ?)', [
      source, gx, gc, note, localDate(), nowIso(),
    ]);
  });
  const after = levelFromXp(getProfile().xp).level;
  const leveledUp = after > before;
  if (leveledUp) {
    addNotification(`Level up! You reached level ${after}`, 'New shop items may be available.', 'reward');
    emit('levelup', { level: after });
    emit('companion', { event: 'levelup', context: { level: after } });
    play('levelup');
    if (after >= 5) unlockAchievement('level_5');
    if (after >= 10) unlockAchievement('level_10');
  } else if (!opts.silent && (gx > 0 || gc > 0)) {
    play('coin');
  }
  return { xp: gx, coins: gc, factor, leveledUp, level: after };
}

/** A one-time gift: granted only if this source has never paid out before (safe to call twice). */
export function grantOnce(source: string, xp: number, coins: number, note: string): boolean {
  if (scalar<number>('SELECT COUNT(*) FROM reward_log WHERE source = ?', [source])) return false;
  grant(source, xp, coins, note, { applyDecay: false });
  return true;
}

/** Has this source ever paid out? (questions, lessons and achievements pay only the first time) */
export function everPaid(source: string): boolean {
  return !!scalar<number>('SELECT COUNT(*) FROM reward_log WHERE source = ? AND (xp > 0 OR coins > 0)', [source]);
}

export function isUnlocked(id: string) {
  return !!get('SELECT id FROM achievements WHERE id = ?', [id]);
}

export function unlockAchievement(id: string): boolean {
  const def = ACHIEVEMENTS.find((a) => a.id === id);
  if (!def || isUnlocked(id)) return false;
  run('INSERT INTO achievements(id, unlocked_at) VALUES(?, ?)', [id, nowIso()]);
  addNotification(`Achievement: ${def.name}`, def.description, 'achievement');
  const gifts = grantExclusives(id);
  const giftLine = gifts.length ? `  Unlocked: ${gifts.map((g) => g.name).join(', ')}` : '';
  emit('toast', { title: `Achievement unlocked: ${def.name}`, body: `${def.description}  +${def.xp} XP, +${def.coins} coins${giftLine}`, kind: 'achievement' });
  emit('companion', { event: 'achievement', context: { name: def.name } });
  play('achievement');
  if ((def.xp || def.coins) && !everPaid(`achievement:${id}`)) grant(`achievement:${id}`, def.xp, def.coins, def.name, { applyDecay: false, silent: true });
  return true;
}

/** Add the exclusive items tied to an achievement to the inventory. Returns the newly added ones. */
export function grantExclusives(achievementId: string): ShopItem[] {
  const owned = ownedItems();
  const add = SHOP.filter((i) => i.achievement === achievementId && !owned.has(i.id));
  if (!add.length) return [];
  tx(() => { for (const i of add) run('INSERT INTO inventory(item_id, acquired_at) VALUES(?, ?)', [i.id, nowIso()]); });
  addNotification(`New exclusive${add.length > 1 ? 's' : ''}: ${add.map((i) => i.name).join(', ')}`, 'Find them in the Cozy Store under My stuff.', 'reward');
  return add;
}

/** Hand out exclusives for achievements unlocked before exclusives existed (run at startup). */
export function syncExclusives() {
  for (const id of unlockedAchievements().keys()) grantExclusives(id);
}

export function unlockedAchievements(): Map<string, string> {
  return new Map(all<{ id: string; unlocked_at: string }>('SELECT * FROM achievements').map((r) => [r.id, r.unlocked_at]));
}

/** Evaluate data-driven achievements. Cheap enough to call after any activity. */
export function checkAchievements() {
  const indep = scalar<number>("SELECT COUNT(*) FROM attempts WHERE independent = 1 AND correct = 1") ?? 0;
  if (indep >= 10) unlockAchievement('independent_10');
  if (indep >= 50) unlockAchievement('independent_50');
  if (studySecondsOn(localDate()) >= 3600) unlockAchievement('study_1h');
  if (studySecondsBetween('0000-01-01', '9999-12-31') >= 36000) unlockAchievement('study_10h');
  const streak = studyStreak().current;
  if (streak >= 3) unlockAchievement('streak_3');
  if (streak >= 7) unlockAchievement('streak_7');
  // not the files of the old ready-made course, for those who kept it
  const docs = scalar<number>("SELECT COUNT(*) FROM documents WHERE status = 'indexed' AND path NOT LIKE 'bundled/%'") ?? 0;
  if (docs >= 1) unlockAchievement('library_1');
  if (docs >= 10) unlockAchievement('library_10');
  const mastered = scalar<number>('SELECT COUNT(*) FROM topic_progress WHERE mastery >= 0.8') ?? 0;
  if (mastered >= 1) unlockAchievement('topic_master');
  if (scalar<number>('SELECT COUNT(*) FROM practice_sessions WHERE ended_at IS NOT NULL AND total > 0') ?? 0) unlockAchievement('first_practice');
  if (scalar<number>('SELECT COUNT(*) FROM practice_sessions WHERE total >= 10 AND correct = total') ?? 0) unlockAchievement('perfect_10');
  const lessons = scalar<number>('SELECT COUNT(*) FROM topic_progress WHERE lessons_completed > 0') ?? 0;
  if (lessons >= 1) unlockAchievement('first_lesson');
  if (lessons >= 5) unlockAchievement('lessons_5');
  if ((scalar<number>('SELECT COUNT(*) FROM attempts WHERE correct = 1') ?? 0) >= 100) unlockAchievement('answers_100');
  const games = new Set(all<{ game: string; metric: string }>('SELECT DISTINCT game, metric FROM minigame_records').map((r) => `${r.game}:${r.metric}`));
  if (games.has('rubiks:time_ms')) unlockAchievement('cube_solved');
  if (games.has('memory:moves')) unlockAchievement('memory_win');
  if (games.has('chess:win')) unlockAchievement('chess_win');
  if ((scalar<number>("SELECT COUNT(*) FROM notes WHERE length(trim(body)) > 0 OR length(ink) > 0") ?? 0) > 0) unlockAchievement('note_taker');
  const level = levelFromXp(getProfile().xp).level;
  if (level >= 5) unlockAchievement('level_5');
  if (level >= 10) unlockAchievement('level_10');
  const cosmetic = new Set(SHOP.filter((i) => i.category !== 'room' && i.category !== 'cat').map((i) => i.id));
  if ([...ownedItems()].filter((id) => cosmetic.has(id)).length >= 10) unlockAchievement('collector');
}

/** Daily streak bonus, granted once per day the first time study is recorded. */
export function maybeGrantStreakBonus() {
  const streak = studyStreak().current;
  if (streak < 2) return;
  const source = `streak:${localDate()}`;
  if (scalar<number>('SELECT COUNT(*) FROM reward_log WHERE source = ?', [source])) return;
  grant(source, XP_RULES.streakDaily.xp * Math.min(streak, 7), XP_RULES.streakDaily.coins * Math.min(streak, 7), `${streak}-day streak`, { applyDecay: false });
  emit('companion', { event: 'streak', context: { days: streak } });
}

/** Reward active study minutes, capped per day. */
export function grantStudyMinutes(minutes: number) {
  if (minutes <= 0) return;
  const today = localDate();
  const already = scalar<number>(
    "SELECT COALESCE(SUM(xp),0) FROM reward_log WHERE source = 'study:minutes' AND local_date = ?", [today],
  ) ?? 0;
  const alreadyMinutes = already / XP_RULES.perActiveStudyMinute;
  const allowed = Math.max(0, Math.min(minutes, XP_RULES.dailyStudyMinuteCap - alreadyMinutes));
  if (allowed <= 0) return;
  grant('study:minutes', allowed * XP_RULES.perActiveStudyMinute, allowed * XP_RULES.perActiveStudyMinuteCoins, `${Math.round(allowed)} active minutes`, { applyDecay: false, silent: true });
}

// ---------- shop ----------
export function ownedItems(): Set<string> {
  return new Set(all<{ item_id: string }>('SELECT item_id FROM inventory').map((r) => r.item_id));
}

export function buyItem(item: ShopItem): { ok: boolean; error?: string } {
  const p = getProfile();
  if (ownedItems().has(item.id)) return { ok: false, error: 'You already own this.' };
  if (item.achievement) return { ok: false, error: 'This is an achievement exclusive.' };
  if (item.levelRequired && levelFromXp(p.xp).level < item.levelRequired) return { ok: false, error: `Requires level ${item.levelRequired}.` };
  if (p.coins < item.price) return { ok: false, error: `You need ${item.price - p.coins} more coins.` };
  tx(() => {
    run('UPDATE profile SET coins = coins - ? WHERE id = 1', [item.price]);
    run('INSERT INTO inventory(item_id, acquired_at) VALUES(?, ?)', [item.id, nowIso()]);
  });
  addNotification(`Purchased: ${item.name}`, item.category === 'sticker' ? 'Place it from the Cozy Store.' : 'Equip it from the Cozy Store or the Rewards app.', 'reward');
  play('buy');
  unlockAchievement('shopper');
  try { checkAchievements(); } catch { /* */ }
  return { ok: true };
}

/** Apply a shop item's cosmetic effect to settings. */
export function equipItem(item: ShopItem, on = true) {
  if (!item.equip) return;
  const { key, value } = item.equip;
  const upd = useSettings.getState().update;
  const s = useSettings.getState().settings;
  if (key.startsWith('decor:')) {
    upd({ decor: { ...s.decor, [key.slice(6)]: on } });
    return;
  }
  const defaults: Record<string, string> = {
    theme: 'matcha_y2k', wallpaper: 'meadow', iconStyle: 'plain', cursor: 'default', windowStyle: 'classic',
    companionOutfit: 'default', companionAccessory: 'none', playerSkin: 'default', soundPack: 'soft',
    rigbySkin: 'classic', rigbyHat: '', rigbyFace: '', rigbyNeck: '', rigbyProp: '', effect: 'none', xpBar: 'default', title: '', deskWall: 'cream', deskBoard: 'cork',
  };
  play(on ? 'equip' : 'unequip');
  const v = on ? value : defaults[key];
  switch (key) {
    case 'theme': upd({ theme: v }); break;
    case 'wallpaper': upd({ wallpaper: v }); break;
    case 'iconStyle': upd({ iconStyle: v as any }); break;
    case 'cursor': upd({ cursor: v as any }); break;
    case 'windowStyle': upd({ windowStyle: v as any }); break;
    case 'companionOutfit': upd({ companion: { outfit: v as any } }); break;
    case 'companionAccessory': upd({ companion: { accessory: v as any } }); break;
    case 'playerSkin': upd({ playerSkin: v as any }); break;
    case 'soundPack': upd({ audio: { soundPack: v as any } }); break;
    case 'rigbySkin': upd({ rigby: { ...s.rigby, skin: v } }); break;
    case 'rigbyHat': upd({ rigby: { ...s.rigby, hat: v } }); break;
    case 'rigbyFace': upd({ rigby: { ...s.rigby, face: v } }); break;
    case 'rigbyNeck': upd({ rigby: { ...s.rigby, neck: v } }); break;
    case 'rigbyProp': upd({ rigby: { ...s.rigby, prop: v } }); break;
    case 'effect': upd({ effect: v as any }); break;
    case 'xpBar': upd({ xpBar: v as any }); break;
    case 'title': upd({ title: v }); break;
    case 'deskWall': upd({ desk: { wall: v } }); break;
    case 'deskBoard': upd({ desk: { board: v } }); break;
  }
}

export function isEquipped(item: ShopItem): boolean {
  if (!item.equip) return false;
  const s = useSettings.getState().settings;
  const { key, value } = item.equip;
  if (key.startsWith('decor:')) return !!s.decor[key.slice(6)];
  const map: Record<string, string> = {
    theme: s.theme, wallpaper: s.wallpaper, iconStyle: s.iconStyle, cursor: s.cursor, windowStyle: s.windowStyle,
    companionOutfit: s.companion.outfit, companionAccessory: s.companion.accessory, playerSkin: s.playerSkin, soundPack: s.audio.soundPack,
    rigbySkin: s.rigby.skin, rigbyHat: s.rigby.hat, rigbyFace: s.rigby.face, rigbyNeck: s.rigby.neck, rigbyProp: s.rigby.prop,
    effect: s.effect, xpBar: s.xpBar, title: s.title, deskWall: s.desk.wall, deskBoard: s.desk.board,
  };
  return map[key] === value;
}

/** Items that are free (no unlock needed) are always considered owned. */
export function canUseTheme(themeId: string): boolean {
  const item = SHOP.find((i) => i.equip?.key === 'theme' && i.equip.value === themeId);
  return !item || ownedItems().has(item.id);
}
