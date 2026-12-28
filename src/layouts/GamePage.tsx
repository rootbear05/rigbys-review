// Games get their own full page (Quiz Arena, the minigames and the games hub), so nothing feels cramped.
// No side rail here: the game uses the whole page. Tabs along the top switch games; locked minigames
// show a lock and how many study minutes are left.
import { Suspense, useEffect, useRef } from 'react';
import type { AppDef } from '@/app/registry';
import { appById } from '@/app/registry';
import { useShell, openApp, minigameMinutesLeft, type FocusedApp } from '@/stores/shellStore';
import { PixelIcon } from '@/components/PixelIcon';
import { MINIGAMES } from '@/config/minigames';
import { GAME_PAGE_APPS, GAME_PAGE_LABEL } from '@/features/board/boardConfig';
import { useNow } from '@/hooks/useDb';
import type { WindowState } from '@/types';
import { useTabInView } from '@/hooks/useTabInView';
import './studyPage.css';

export function GamePage({ focus, app }: { focus: FocusedApp; app: AppDef }) {
  const closeApp = useShell((s) => s.closeApp);
  const ref = useRef<HTMLDivElement>(null);
  useNow(30000); // refresh the lock badges as study time adds up
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.modal-backdrop')) closeApp(); };
    window.addEventListener('keydown', h);
    ref.current?.focus({ preventScroll: true });
    return () => window.removeEventListener('keydown', h);
  }, [focus.key, closeApp]);

  const tabs = useTabInView<HTMLElement>(focus.appId);
  const win: WindowState = {
    id: `g-${focus.key}`, appId: focus.appId, title: focus.title ?? app.title, x: 0, y: 0, w: 1200, h: 800, z: 1,
    minimized: false, maximized: true, props: focus.props,
  };
  return (
    <div ref={ref} tabIndex={-1} className="study-page game-page no-rail" role="region" aria-label={win.title}>
      <header className="sp-head">
        <button className="focus-back" onClick={closeApp} aria-label="Back to board"><span aria-hidden>‹</span><span className="focus-back-label">Board</span></button>
        <nav ref={tabs} className="sp-tabs" aria-label="Games">
          {GAME_PAGE_APPS.map((id) => {
            const a = appById(id);
            if (!a) return null;
            const on = id === focus.appId;
            const game = MINIGAMES.find((g) => g.appId === id);
            const left = game ? minigameMinutesLeft(game.id) : 0;
            return (
              <button key={id} className={`sp-tab ${on ? 'on' : ''} ${left > 0 ? 'locked' : ''}`} aria-current={on ? 'page' : undefined}
                onClick={() => { if (!on) openApp(id); }} title={left > 0 ? `Study ${left} more min to unlock` : a.description}>
                <PixelIcon name={a.icon} size={16} /><span className="sp-tab-label">{GAME_PAGE_LABEL[id]}</span>
                {left > 0 && <span className="sp-lock" aria-label={`locked, ${left} minutes left`}>🔒 {left}m</span>}
              </button>
            );
          })}
        </nav>
        <span className="grow" />
        <button className="focus-close" onClick={closeApp} aria-label="Close">✕</button>
      </header>
      <div className="sp-body">
        <main className="sp-main game-main">
          <Suspense fallback={<div className="empty"><div className="loader" aria-label="Loading" /></div>}>
            <app.component key={focus.key} win={win} />
          </Suspense>
        </main>
      </div>
    </div>
  );
}
