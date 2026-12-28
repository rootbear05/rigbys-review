// The in-game phone: lock-free home screen with an app grid (apps flagged `phone` in the registry),
// a study widget, now-playing, and a Messages screen showing your companion's recent lines.
import { useState } from 'react';
import type { AppProps } from '@/app/registry';
import { APPS } from '@/app/registry';
import { PixelIcon } from '@/components/PixelIcon';
import { openApp, minigameMinutesLeft } from '@/stores/shellStore';
import { useSettings } from '@/stores/settingsStore';
import { useDbQuery, useNow } from '@/hooks/useDb';
import { studySecondsOn } from '@/database/repos/progress';
import { companionHistory, unreadCount } from '@/database/repos/misc';
import { formatDuration, localDate } from '@/utils';
import { MINIGAMES } from '@/config/minigames';
import { NowPlayingMini } from '@/features/spotify/NowPlayingMini';
import { play } from '@/services/sound';
import { useCompanion } from '@/stores/companionStore';

const SKINS = ['matcha', 'cream', 'pink', 'midnight'] as const;
const WALLS: Record<string, string> = {
  matcha: 'linear-gradient(160deg, #cfdcc0, #8fa67f)',
  sunset: 'linear-gradient(160deg, #f6d6b8, #c98f8f)',
  sky: 'linear-gradient(160deg, #d7e8f2, #8fb3c9)',
  grid: 'repeating-linear-gradient(0deg, transparent 0 15px, rgba(0,0,0,.06) 15px 16px), repeating-linear-gradient(90deg, transparent 0 15px, rgba(0,0,0,.06) 15px 16px), #ece6d6',
};

type Screen = 'home' | 'messages' | 'style';

export default function PhoneApp(_: AppProps) {
  const [screen, setScreen] = useState<Screen>('home');
  const phone = useSettings((s) => s.settings.phone);
  const companionName = useSettings((s) => s.settings.companion.name);
  const goal = useSettings((s) => s.settings.study.dailyGoalMinutes);
  const update = useSettings((s) => s.update);
  const now = useNow(15000);
  const today = useDbQuery(() => studySecondsOn(localDate()), []) ?? 0;
  const line = useCompanion((s) => s.current?.id);
  const unread = useDbQuery(() => unreadCount(), []) ?? 0;
  const msgs = useDbQuery(() => (screen === 'messages' ? companionHistory(60) : []), [screen, line]) ?? [];
  const apps = APPS.filter((a) => a.phone && a.id !== 'phone');
  const pct = Math.min(1, today / 60 / Math.max(1, goal));

  const launch = (id: string) => { play('click'); openApp(id); };

  return (
    <div className={`phone phone-${phone.skin}`}>
      <div className="phone-screen" style={{ background: WALLS[phone.wallpaper] ?? WALLS.matcha }}>
        <div className="phone-status hud tiny">
          <span>{now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span>
          <span className="row" style={{ gap: 4 }} title={`Daily goal: ${Math.round(pct * 100)}%`}>
            {unread > 0 && <span>✉{unread}</span>}
            <span className="phone-batt" aria-label={`Daily goal ${Math.round(pct * 100)} percent`}><span style={{ width: `${pct * 100}%` }} /></span>
          </span>
        </div>

        {screen === 'home' && (
          <div className="phone-home">
            <div className="phone-widget">
              <div className="lcd" style={{ fontSize: '2.2rem', lineHeight: 1 }}>{now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</div>
              <div className="tiny">{now.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}</div>
              <div className="tiny mt">Studied today: <strong>{formatDuration(today)}</strong> / {goal}m</div>
            </div>
            <div className="phone-grid" role="list">
              {apps.map((a) => {
                const game = MINIGAMES.find((g) => g.appId === a.id);
                const locked = game ? minigameMinutesLeft(game.id) > 0 : false;
                return (
                  <button key={a.id} role="listitem" className="phone-app" onClick={() => launch(a.id)} title={a.description}>
                    <span className="phone-app-icon"><PixelIcon name={a.icon} size={30} />{locked && <span className="phone-lock" aria-label="locked">●</span>}</span>
                    <span className="phone-app-label">{a.title}</span>
                  </button>
                );
              })}
              <button role="listitem" className="phone-app" onClick={() => setScreen('messages')}>
                <span className="phone-app-icon"><PixelIcon name="heart" size={30} /></span><span className="phone-app-label">Messages</span>
              </button>
              <button role="listitem" className="phone-app" onClick={() => setScreen('style')}>
                <span className="phone-app-icon"><PixelIcon name="sparkle" size={30} /></span><span className="phone-app-label">Phone style</span>
              </button>
            </div>
            <div className="phone-dock"><NowPlayingMini /></div>
          </div>
        )}

        {screen === 'messages' && (
          <div className="phone-page">
            <div className="phone-page-head"><button className="btn sm" onClick={() => setScreen('home')}>‹ Home</button><strong>{companionName}</strong></div>
            <div className="phone-chat">
              {[...msgs].reverse().map((m) => (
                <div key={m.id} className="phone-bubble">
                  <div>{m.text}</div>
                  <div className="tiny muted">{new Date(m.created_at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</div>
                </div>
              ))}
              {!msgs.length && <div className="small muted" style={{ padding: 12 }}>No messages yet. {companionName} will chat as you study.</div>}
            </div>
          </div>
        )}

        {screen === 'style' && (
          <div className="phone-page">
            <div className="phone-page-head"><button className="btn sm" onClick={() => setScreen('home')}>‹ Home</button><strong>Phone style</strong></div>
            <div className="col" style={{ padding: 10, gap: 10 }}>
              <div className="small"><strong>Case</strong></div>
              <div className="row wrap">{SKINS.map((s) => <button key={s} className="chip" aria-pressed={phone.skin === s} onClick={() => update({ phone: { skin: s } })}>{s}</button>)}</div>
              <div className="small"><strong>Wallpaper</strong></div>
              <div className="row wrap">
                {Object.entries(WALLS).map(([k, bg]) => (
                  <button key={k} className="phone-wall-swatch" aria-pressed={phone.wallpaper === k} aria-label={k} style={{ background: bg }} onClick={() => update({ phone: { wallpaper: k } })} />
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
      <button className="phone-home-btn" aria-label="Home" onClick={() => setScreen('home')} />
    </div>
  );
}
