// Rewards: level & XP, achievements, cosmetic shop and inventory (equip/unequip).
import { useState } from 'react';
import type { AppProps } from '@/app/registry';
import { Tabs, Progress, Stat } from '@/components/ui';
import { PixelIcon } from '@/components/PixelIcon';
import { ACHIEVEMENTS, SHOP, XP_RULES, levelFromXp } from '@/config/rewards';
import { CosmeticGrid, STYLE_CATS, RIGBY_CATS, PINUP_CATS } from '@/features/cosmetics/CosmeticShop';
import { getProfile } from '@/database/repos/misc';
import { unlockedAchievements, ownedItems } from '@/services/rewards';
import { useDbQuery } from '@/hooks/useDb';
import { all } from '@/database/db';
import { openApp } from '@/stores/shellStore';


export default function RewardsApp(_: AppProps) {
  const [tab, setTab] = useState<'overview' | 'achievements' | 'shop' | 'inventory'>('overview');
  const profile = useDbQuery(() => getProfile(), []);
  const lvl = levelFromXp(profile.xp);
  return (
    <div className="col" style={{ height: '100%', gap: 0 }}>
      <div className="study-hero">
        <PixelIcon name="star" size={40} />
        <div className="grow">
          <h2>Level {lvl.level}</h2>
          <Progress value={lvl.progress} label="Level progress" />
          <div className="small muted">{lvl.into} / {lvl.needed} XP to level {lvl.level + 1}</div>
        </div>
        <div className="center"><PixelIcon name="coin" size={28} /><div className="lcd" style={{ fontSize: '1.8rem' }}>{profile.coins}</div><div className="tiny muted">coins</div></div>
      </div>
      <Tabs tabs={[{ id: 'overview', label: 'Overview' }, { id: 'achievements', label: 'Achievements' }, { id: 'shop', label: 'Shop' }, { id: 'inventory', label: 'Inventory' }]} value={tab} onChange={setTab} />
      <div className="study-scroll">
        {tab === 'overview' && <Overview />}
        {tab === 'achievements' && <Achievements />}
        {tab === 'shop' && <Shop coins={profile.coins} level={lvl.level} />}
        {tab === 'inventory' && <Inventory />}
      </div>
    </div>
  );
}

function Overview() {
  const log = useDbQuery(() => all<{ source: string; xp: number; coins: number; note: string; created_at: string }>("SELECT * FROM reward_log WHERE xp > 0 OR coins > 0 ORDER BY id DESC LIMIT 25"), []);
  const unlocked = useDbQuery(() => unlockedAchievements(), []);
  return (
    <div className="col">
      <div className="grid three">
        <Stat k="Achievements" v={`${unlocked.size}/${ACHIEVEMENTS.length}`} />
        <Stat k="Per active minute" v={`${XP_RULES.perActiveStudyMinute} XP`} sub={`up to ${XP_RULES.dailyStudyMinuteCap} min/day`} />
        <Stat k="Correct answer" v={`${XP_RULES.perCorrect.easy}–${XP_RULES.perCorrect.hard} XP`} sub={`×${XP_RULES.independentBonus} when solved without hints`} />
      </div>
      <div className="hint-bubble small">Fair-play rules: the same topic and mode pays full rewards for {XP_RULES.fullRewardRepeatsPerDay} sessions a day, then less. Idle time earns nothing. Rewards are cosmetic only — no learning content is ever locked.</div>
      <h3 className="pixel">Recent rewards</h3>
      <table className="table">
        <tbody>
          {log.map((r, i) => <tr key={i}><td className="small">{r.note || r.source}</td><td className="nowrap">+{r.xp} XP</td><td className="nowrap">+{r.coins} c</td><td className="tiny muted nowrap">{new Date(r.created_at).toLocaleString()}</td></tr>)}
          {!log.length && <tr><td className="muted">Study or practice to earn your first rewards!</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

const gifts = (id: string) => SHOP.filter((i) => i.achievement === id);

function Achievements() {
  const unlocked = useDbQuery(() => unlockedAchievements(), []);
  return (
    <div className="grid three">
      {ACHIEVEMENTS.map((a) => {
        const at = unlocked.get(a.id);
        return (
          <div key={a.id} className="card" style={{ opacity: at ? 1 : 0.6, filter: at ? undefined : 'grayscale(.6)' }}>
            <div className="row"><PixelIcon name={at ? 'star' : 'lock'} size={24} /><strong className="pixel grow">{a.name}</strong></div>
            <p className="small" style={{ margin: '6px 0' }}>{a.description}</p>
            <div className="row between tiny"><span className="muted">+{a.xp} XP · +{a.coins} c</span>{at && <span className="badge good">{new Date(at).toLocaleDateString()}</span>}</div>
            {gifts(a.id).length > 0 && (
              <div className="ach-gifts" title="Exclusive rewards">
                {gifts(a.id).map((g) => <span key={g.id} className="badge gold" title={g.description}>{g.name}</span>)}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Shop({ coins, level }: { coins: number; level: number }) {
  const owned = useDbQuery(() => ownedItems(), []);
  const forShop = SHOP.filter((i) => i.category !== 'room' && i.category !== 'cat');
  return (
    <div className="col">
      <div className="hint-bubble row" style={{ gap: 10 }}>
        <PixelIcon name="store" size={28} />
        <span className="small grow">Coins are the currency. Room decorations and toys for your cat are in the <strong>Cozy Store</strong>.</span>
        <button className="btn sm primary" onClick={() => openApp('store')}>Open store</button>
      </div>
      <CosmeticGrid items={forShop} owned={owned} coins={coins} level={level} cats={[...STYLE_CATS, 'sticker', ...PINUP_CATS, ...RIGBY_CATS]} />
    </div>
  );
}

function Inventory() {
  const owned = useDbQuery(() => ownedItems(), []);
  const profile = useDbQuery(() => getProfile(), []);
  const items = SHOP.filter((i) => owned.has(i.id) && i.category !== 'room' && i.category !== 'cat');
  if (!items.length) return <div className="muted">Nothing yet — visit the shop!</div>;
  return <CosmeticGrid items={items} owned={owned} coins={profile.coins} level={levelFromXp(profile.xp).level} />;
}
