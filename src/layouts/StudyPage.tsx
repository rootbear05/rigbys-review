// Essential study apps (Study, Practice, Solvers, Progress Board, My Files, Subjects, Progress) open as
// a full page instead of a small window: the app fills the left, and a side rail shows Rigby large with
// his dialogue, plus any board widgets you moved to this page. Tabs along the top jump between study pages.
import { Suspense, useEffect, useRef, useState } from 'react';
import { appById, type AppDef } from '@/app/registry';
import { useShell, openApp, type FocusedApp } from '@/stores/shellStore';
import { useSettings } from '@/stores/settingsStore';
import { useCompanion } from '@/stores/companionStore';
import { PixelIcon } from '@/components/PixelIcon';
import { CompanionSprite } from '@/features/companion/CompanionSprite';
import { DialogueBox, CompanionRailContext } from '@/features/companion/Companion';
import { STUDY_PAGE_APPS, STUDY_PAGE_LABEL, WIDGETS, orderedWidgets, widgetPage, type PageId } from '@/features/board/boardConfig';
import { WIDGET_BODIES, WidgetFrame } from '@/features/board/widgets';
import { play } from '@/services/sound';
import { useTabInView } from '@/hooks/useTabInView';
import type { WindowState } from '@/types';
import './studyPage.css';

function RigbyStage({ mobile }: { mobile: boolean }) {
  const { expression, talking, current, registerStage, react, openGuide } = useCompanion();
  const name = useSettings((s) => s.settings.companion.name);
  const show = useSettings((s) => s.settings.dialogue.showCompanion);
  const stageRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(mobile ? 84 : 240);
  // the rail shows the companion, so the floating corner companion steps aside
  useEffect(() => registerStage(), [registerStage]);
  useEffect(() => {
    const el = stageRef.current;
    if (!el || mobile) { setSize(84); return; }
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      // the sprite box is size wide and 1.1 * size tall
      setSize(Math.max(120, Math.floor(Math.min(r.width - 16, (r.height - 8) / 1.1))));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [mobile]);

  return (
    <section className="sp-stage-wrap" aria-label={`${name}, your study companion`}>
      {show && (
        <div ref={stageRef} className="sp-stage">
          <div className="vn-backdrop" aria-hidden />
          <button className="sp-sprite" onClick={() => { if (!current) react('greeting'); }} title={current ? name : `Say hi to ${name}`} aria-label={current ? name : `Say hi to ${name}`}>
            <CompanionSprite expression={expression} talking={talking} size={size} />
          </button>
        </div>
      )}
      <div className="sp-dialogue">
        {current ? <DialogueBox compact /> : (
          <div className="sp-idle">
            <span className="vn-name sp-idle-name">{name}</span>
            <span className="small muted">I’m right here while you study. Click me to chat, or ask me how anything works.</span>
            <button className="btn sm guide-open-btn sp-ask" onClick={() => openGuide()}>? Ask {name}</button>
          </div>
        )}
      </div>
    </section>
  );
}

function RailWidgets({ appId }: { appId: string }) {
  const board = useSettings((s) => s.settings.board);
  const update = useSettings((s) => s.update);
  const [editing, setEditing] = useState(false);
  const page = `app:${appId}` as PageId;
  const here = orderedWidgets(page, board.order, board.place).filter((w) => !board.hidden.includes(w.id));
  const others = WIDGETS.filter((w) => widgetPage(w, board.place) !== page && w.app !== appId);
  const place = (id: string, to: string) => { play('click'); update({ board: { place: { ...board.place, [id]: to }, hidden: board.hidden.filter((h) => h !== id) } }); };
  const move = (id: string, dir: -1 | 1) => {
    const ids = here.map((w) => w.id);
    const i = ids.indexOf(id), j = i + dir;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    update({ board: { order: { ...board.order, [page]: ids } } });
  };
  return (
    <section className={`sp-widgets ${editing ? 'editing' : ''}`} aria-label="Widgets on this page">
      <div className="sp-widgets-head">
        <span className="hud tiny">Widgets here</span>
        <span className="grow" />
        <button className="btn sm ghost" onClick={() => setEditing((v) => !v)} aria-pressed={editing}>{editing ? 'Done' : 'Edit'}</button>
      </div>
      {editing && (
        <select className="input sp-add" value="" onChange={(e) => { if (e.target.value) place(e.target.value, page); }} aria-label="Bring a widget to this page">
          <option value="">+ Bring a widget here…</option>
          {others.map((w) => <option key={w.id} value={w.id}>{w.title}</option>)}
        </select>
      )}
      {!here.length && !editing && <p className="tiny muted sp-empty">Use Edit to bring widgets here, like the timer, calculator or notes. You can also use Arrange on the board.</p>}
      <div className="sp-widget-list">
        {here.map((w, i) => {
          const Body = WIDGET_BODIES[w.id];
          return (
            <WidgetFrame key={w.id} def={w} editing={editing} first={i === 0} last={i === here.length - 1}
              onHide={() => place(w.id, '')} onMove={(d) => move(w.id, d)} hideLabel="Send back to the board">
              {Body ? <Body /> : null}
            </WidgetFrame>
          );
        })}
      </div>
    </section>
  );
}

/** A phone has no corner for him: hidden means that he keeps quiet too. */
function Quiet() {
  const { current, dismiss, registerStage } = useCompanion();
  useEffect(() => registerStage(), [registerStage]);
  useEffect(() => { if (current) dismiss(); }, [current, dismiss]);
  return null;
}

export function StudyPage({ focus, app }: { focus: FocusedApp; app: AppDef }) {
  const { closeApp, mobile } = useShell();
  const rail = useSettings((s) => s.settings.companion.rail);
  const setRail = (on: boolean) => useSettings.getState().update({ companion: { rail: on } });
  const ref = useRef<HTMLDivElement>(null);
  const tabs = useTabInView<HTMLElement>(focus.appId);
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.modal-backdrop')) closeApp(); };
    window.addEventListener('keydown', h);
    ref.current?.focus({ preventScroll: true });
    return () => window.removeEventListener('keydown', h);
  }, [focus.key, closeApp]);

  const win: WindowState = {
    id: `p-${focus.key}`, appId: focus.appId, title: focus.title ?? app.title, x: 0, y: 0, w: 1200, h: 800, z: 1,
    minimized: false, maximized: true, props: focus.props,
  };
  return (
    <div ref={ref} tabIndex={-1} className={`study-page ${rail ? '' : 'no-rail'}`} role="region" aria-label={win.title}>
      <header className="sp-head">
        <button className="focus-back" onClick={closeApp} aria-label="Back to board"><span aria-hidden>‹</span><span className="focus-back-label">Board</span></button>
        <nav ref={tabs} className="sp-tabs" aria-label="Study pages">
          {STUDY_PAGE_APPS.map((id) => {
            const a = appById(id);
            if (!a) return null;
            const on = id === focus.appId;
            return (
              <button key={id} className={`sp-tab ${on ? 'on' : ''}`} aria-current={on ? 'page' : undefined}
                onClick={() => { if (!on) openApp(id); }} title={a.description}>
                <PixelIcon name={a.icon} size={18} /><span className="sp-tab-label">{STUDY_PAGE_LABEL[id]}</span>
              </button>
            );
          })}
        </nav>
        <span className="grow" />
        <button className={`focus-recent ${rail ? 'on' : ''}`} onClick={() => setRail(!rail)} aria-pressed={rail} title={rail ? (mobile ? 'Hide Rigby for more room' : 'Hide the side rail') : mobile ? 'Bring Rigby back' : 'Show the side rail'}>
          <PixelIcon name="cat" size={16} />
        </button>
        <button className="focus-close" onClick={closeApp} aria-label="Close">✕</button>
      </header>
      <div className="sp-body">
        <main className="sp-main">
          <CompanionRailContext.Provider value={rail || mobile}>
            {mobile && !rail && <Quiet />}
            <Suspense fallback={<div className="empty"><div className="loader" aria-label="Loading" /></div>}>
              <app.component key={focus.key} win={win} />
            </Suspense>
          </CompanionRailContext.Provider>
        </main>
        {rail && (
          <aside className="sp-rail" aria-label="Companion and widgets">
            <RigbyStage mobile={mobile} />
            {!mobile && <RailWidgets appId={focus.appId} />}
          </aside>
        )}
      </div>
    </div>
  );
}
