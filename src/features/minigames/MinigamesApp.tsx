// Minigame hub: games unlock after studying a set number of minutes today.
// Each game is an arcade-cabinet card: a pixel "screen" with the game's icon, a chunky block progress bar
// while it is locked, and its personal best once it has been played.
import type { CSSProperties } from 'react';
import type { AppProps } from '@/app/registry';
import { MINIGAMES } from '@/config/minigames';
import { minigameMinutesLeft, openApp } from '@/stores/shellStore';
import { useSettings } from '@/stores/settingsStore';
import { useTimer } from '@/stores/timerStore';
import { useDbQuery } from '@/hooks/useDb';
import { bestRecord, memoryBests } from '@/database/repos/misc';
import { PixelIcon } from '@/components/PixelIcon';
import { formatMs } from '@/utils';
import './minigameHub.css';

const LOOK: Record<string, { icon: string; color: string; tag: string }> = {
  memory: { icon: 'star', color: '#e8afb8', tag: 'MEMORY' },
  chess: { icon: 'chess', color: '#a8d5a2', tag: 'STRATEGY' },
  rubiks: { icon: 'cube', color: '#9cc3e0', tag: 'PUZZLE' },
};
const BLOCKS = 10;

export default function MinigamesApp(_: AppProps) {
  const s = useSettings((x) => x.settings.minigames);
  useTimer((t) => Math.floor(t.activeSec / 30)); // refresh as study time accrues
  const bests = useDbQuery(() => {
    const chess = bestRecord('chess', 'moves'), cube = bestRecord('rubiks', 'time_ms');
    const memory = [...memoryBests()].sort((a, b) => b[0] - a[0])[0];
    return { memory: memory ? `${memory[0]} pairs in ${memory[1]} moves` : null, chess: chess ? `win in ${chess} moves` : null, rubiks: cube ? formatMs(cube) : null };
  }, []);
  return (
    <div className="mg-hub">
      <header className="mg-hub-head">
        <h2 className="pixel">Arcade</h2>
        <p className="muted small">{s.requireStudy ? 'Games unlock after you study for a while today, as a reward for focus.' : 'The study requirement is off (Settings › Study & games).'}</p>
      </header>
      <div className="mg-grid">
        {MINIGAMES.map((g) => {
          const left = minigameMinutesLeft(g.id);
          const need = s.unlockMinutes[g.id] ?? g.defaultUnlockMinutes;
          const best = (bests as Record<string, string | null>)[g.id] ?? null;
          const look = LOOK[g.id] ?? { icon: 'minigames', color: '#e5b47e', tag: 'GAME' };
          const filled = left > 0 ? Math.floor((1 - left / Math.max(1, need)) * BLOCKS) : BLOCKS;
          return (
            <article key={g.id} className={`mg-cab ${left > 0 ? 'locked' : 'open'}`} style={{ '--cab': look.color } as CSSProperties}>
              <div className="mg-screen">
                <span className="mg-tag">{look.tag}</span>
                <PixelIcon name={look.icon} size={64} />
                {left > 0 && <span className="mg-lock"><PixelIcon name="lock" size={32} /></span>}
              </div>
              <div className="mg-body">
                <h3 className="pixel">{g.name}</h3>
                <p className="small">{g.description}</p>
                {left > 0 ? (
                  <div className="mg-progress" role="progressbar" aria-valuemin={0} aria-valuemax={need} aria-valuenow={need - left} aria-label={`${need - left} of ${need} study minutes`}>
                    <div className="mg-blocks" aria-hidden>{Array.from({ length: BLOCKS }, (_, i) => <span key={i} className={i < filled ? 'on' : ''} />)}</div>
                    <span className="tiny muted">Study {left} more minute{left === 1 ? '' : 's'} today</span>
                  </div>
                ) : (
                  <div className="mg-ready"><span className="badge good">Unlocked</span>{best !== null && <span className="tiny muted">Best: {best}</span>}</div>
                )}
                <button className="btn primary mg-play" disabled={left > 0} onClick={() => openApp(g.appId)}>
                  <PixelIcon name={left > 0 ? 'lock' : 'play'} size={16} /> {left > 0 ? 'Locked' : 'Play'}
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
