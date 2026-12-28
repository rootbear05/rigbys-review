// The widget board: a pixel HUD on top, one page of live widgets per section, a page dock at the
// bottom, and apps on top: study apps as full pages (StudyPage), the rest in a focus panel. Works on desktop and mobile.
import { Suspense, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { appById } from '@/app/registry';
import { useShell, openApp } from '@/stores/shellStore';
import { useSettings } from '@/stores/settingsStore';
import { useTimer } from '@/stores/timerStore';
import { PixelIcon } from '@/components/PixelIcon';
import { PixelSprite } from '@/components/PixelArt';
import { Wallpaper } from './Wallpaper';
import { CompanionDock } from '@/features/companion/Companion';
import { useCompanion } from '@/stores/companionStore';
import { useDbQuery, useNow } from '@/hooks/useDb';
import { getProfile, unreadCount } from '@/database/repos/misc';
import { levelFromXp } from '@/config/rewards';
import { formatClock } from '@/utils';
import { play } from '@/services/sound';
import { NowPlayingMini } from '@/features/spotify/NowPlayingMini';
import { FloatingPlayer } from '@/features/spotify/FloatingPlayer';
import { SECTIONS, WIDGETS, PAGE_OPTIONS, freshBoard, orderedWidgets, widgetPage, isStudyPage, isGamePage, type SectionId, type PageId } from '@/features/board/boardConfig';
import { emit } from '@/services/events';
import { StudyPage } from './StudyPage';
import { GamePage } from './GamePage';
import { WIDGET_BODIES, WidgetFrame } from '@/features/board/widgets';
import { openFind } from '@/features/search/QuickFind';
import { BUSY, ENDED, openImport, useImport } from '@/features/importer/importStore';
import type { WindowState } from '@/types';
import { EffectsLayer } from '@/features/cosmetics/EffectsLayer';
import { PinLayer } from '@/features/pins/PinLayer';
import { PinTray } from '@/features/pins/PinTray';
import './board.css';

/** "Add files". While the rest of a long book is read in the background it shows how far that is. */
function AddFiles() {
  const read = useImport((s) => { const left = s.jobs.filter((j) => !ENDED.includes(j.stage)); return left.length === 1 && left[0].part && BUSY.includes(left[0].stage) ? Math.round(left[0].progress * 100) : null; });
  return (
    <button className="hud-btn add" onClick={() => { play('click'); openImport(); }} title={read === null ? 'Turn your files into lessons, questions and flashcards' : 'The rest of your book is being read. Press to see more.'} aria-label={read === null ? 'Add files' : `Add files. The rest of a book is being read: ${read}%`}>
      <PixelIcon name="add" size={18} /><span className="hud-btn-label">{read === null ? 'Add files' : `Reading ${read}%`}</span>
      {read !== null && <span className="hud-read" aria-hidden><span style={{ width: `${read}%` }} /></span>}
    </button>
  );
}

function Hud({ editing, setEditing }: { editing: boolean; setEditing: (v: boolean) => void }) {
  const profile = useDbQuery(() => getProfile(), []);
  const unread = useDbQuery(() => unreadCount(), []) ?? 0;
  const timer = useTimer();
  const now = useNow(15000);
  const playerHidden = useSettings((s) => !s.settings.floatPlayer.show);
  const update = useSettings((s) => s.update);
  const lvl = levelFromXp(profile?.xp ?? 0);
  const title = useSettings((s) => s.settings.title);
  const [pinTray, setPinTray] = useState(false);
  // Escape closes the pin tray, unless it only lets go of a selected pin
  useEffect(() => {
    if (!pinTray) return;
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.modal-backdrop, .pin.sel')) setPinTray(false); };
    window.addEventListener('keydown', h, true);
    return () => window.removeEventListener('keydown', h, true);
  }, [pinTray]);
  return (
    <header className="hud-bar" aria-label="Status">
      <div className="hud-brand"><img className="hud-face" src="icons/icon-192.png" alt="" /><span className="hud-logo">RIGBY’S REVIEW</span></div>
      <div className="hud-stats">
        <span className="hud-chip coin" title={`${profile?.coins ?? 0} coins`}><PixelIcon name="coin" size={16} /><span className="lcd">{profile?.coins ?? 0}</span></span>
        <button className="hud-chip lvl" onClick={() => openApp('rewards')} title={`Level ${lvl.level}: ${lvl.into}/${lvl.needed} XP`}>
          <span className="hud">LVL {lvl.level}</span>{title && <span className="hud-title">{title}</span>}<span className="hud-xp"><span style={{ width: `${lvl.progress * 100}%` }} /></span>
        </button>
        {timer.running && (
          <button className={`hud-chip timer ${timer.idle ? 'idle' : ''} ${timer.phase === 'break' ? 'brk' : ''}`} onClick={() => openApp('timer')}
            title={timer.idle ? 'Paused: no activity detected' : 'Active study time'}>
            <PixelIcon name="timer" size={14} /><span className="lcd">{timer.phase === 'break' ? `BRK ${formatClock(timer.breakSec)}` : formatClock(timer.activeSec)}</span>
          </button>
        )}
      </div>
      <span className="grow" />
      <div className="hud-right">
        <AddFiles />
        <button className="hud-btn" onClick={openFind} title="Find anything (Ctrl + K)" aria-label="Find anything"><PixelIcon name="search" size={18} /></button>
        {playerHidden
          ? <button className="hud-btn" onClick={() => { play('click'); update({ floatPlayer: { show: true } }); }} title="Show the floating music player"><PixelIcon name="music" size={18} /><span className="hud-btn-label">Player</span></button>
          : null}
        <NowPlayingMini />
        <button className={`hud-btn ${pinTray ? 'on' : ''}`} onClick={() => { play('click'); setPinTray(!pinTray); }} aria-pressed={pinTray} title="Pin stickers and pictures on this page">
          <PixelIcon name="star" size={18} /><span className="hud-btn-label">Pin up</span>
        </button>
        {pinTray && createPortal(<div className="hud-pin-pop"><PinTray onClose={() => setPinTray(false)} /></div>, document.body)}
        <button className={`hud-btn ${editing ? 'on' : ''}`} onClick={() => { play('click'); setEditing(!editing); }} aria-pressed={editing} title="Arrange widgets">
          <PixelIcon name="sparkle" size={18} /><span className="hud-btn-label">{editing ? 'Done' : 'Arrange'}</span>
        </button>
        <button className="hud-btn" onClick={() => openApp('notifications')} aria-label={`Notifications, ${unread} unread`}>
          <PixelIcon name="bell" size={18} />{unread > 0 && <span className="hud-dot">{unread > 9 ? '9+' : unread}</span>}
        </button>
        <button className="hud-btn" onClick={() => openApp('settings')} aria-label="Settings"><PixelIcon name="settings" size={18} /></button>
        <span className="hud-clock lcd">{now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span>
      </div>
    </header>
  );
}

function Board({ editing }: { editing: boolean }) {
  const board = useSettings((s) => s.settings.board);
  const update = useSettings((s) => s.update);
  const page = useShell((s) => s.page);
  const hidden = new Set(board.hidden);
  const ref = useRef<HTMLElement>(null);
  // every section is its own page: start each one at the top
  useEffect(() => { ref.current?.scrollTo({ top: 0 }); }, [page]);

  const move = (id: string, dir: -1 | 1) => {
    const ids = orderedWidgets(page, board.order, board.place).map((w) => w.id);
    const i = ids.indexOf(id), j = i + dir;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    update({ board: { order: { ...board.order, [page]: ids } } });
  };
  const hide = (id: string) => update({ board: { hidden: [...board.hidden, id] } });
  const show = (id: string) => update({ board: { hidden: board.hidden.filter((h) => h !== id) } });
  const placeWidget = (id: string, to: PageId) => {
    play('click');
    const def = WIDGETS.find((w) => w.id === id);
    update({ board: { place: { ...board.place, [id]: def && def.section === to ? '' : to } } });
    const opt = PAGE_OPTIONS.find((o) => o.id === to);
    if (opt) emit('toast', { title: `Moved ${def?.title ?? 'widget'}`, body: to.startsWith('app:') ? `It now sits in the side rail ${opt.label.toLowerCase()}.` : `It's on the ${opt.label} page now.`, kind: 'info' });
  };

  const sec = SECTIONS.find((x) => x.id === page) ?? SECTIONS[0];
  const all = orderedWidgets(sec.id, board.order, board.place);
  const visible = all.filter((w) => !hidden.has(w.id));
  const hiddenHere = all.filter((w) => hidden.has(w.id));
  const onRails = WIDGETS.filter((w) => widgetPage(w, board.place).startsWith('app:'));

  return (
    <main ref={ref} className={`board ${board.compact ? 'compact' : ''} ${editing ? 'editing' : ''}`} id="board">
      {editing && (
        <div className="board-edit-bar">
          <span className="pixel">Arrange your board</span>
          <span className="small muted">◀ ▶ reorder · ✕ hide · “Move to” sends a widget to another page or beside a study page.</span>
          <span className="grow" />
          <label className="row small" style={{ gap: 6 }}><input type="checkbox" checked={board.compact} onChange={(e) => update({ board: { compact: e.target.checked } })} /> Compact</label>
          <button className="btn sm ghost" onClick={() => update({ board: freshBoard(board) })}>Reset layout</button>
        </div>
      )}
      <section key={sec.id} id={`sec-${sec.id}`} className={`board-section board-page tone-${sec.id}`} aria-labelledby={`sec-h-${sec.id}`}>
        <div className="section-banner">
          <span className="section-sprite"><PixelSprite name={sec.sprite} scale={3} /></span>
          <h2 id={`sec-h-${sec.id}`} className="section-title">{sec.label}</h2>
          <span className="section-blurb">{sec.blurb}</span>
          <span className="section-rule" aria-hidden />
        </div>
        {!visible.length && <p className="board-empty small">Nothing on this page yet. Use <strong>Arrange</strong> to bring widgets here.</p>}
        <div className="widget-grid">
          {visible.map((w, i) => {
            const Body = WIDGET_BODIES[w.id];
            return (
              <WidgetFrame key={w.id} def={w} editing={editing} first={i === 0} last={i === visible.length - 1}
                onHide={() => hide(w.id)} onMove={(d) => move(w.id, d)} page={sec.id} onPlace={(to) => placeWidget(w.id, to)}>
                {Body ? <Body /> : null}
              </WidgetFrame>
            );
          })}
        </div>
        {editing && hiddenHere.length > 0 && (
          <div className="hidden-widgets">
            <span className="tiny muted">Hidden:</span>
            {hiddenHere.map((w) => <button key={w.id} className="chip" onClick={() => show(w.id)}>+ {w.title}</button>)}
          </div>
        )}
        {editing && onRails.length > 0 && (
          <div className="hidden-widgets">
            <span className="tiny muted">Beside study pages:</span>
            {onRails.map((w) => <button key={w.id} className="chip" onClick={() => placeWidget(w.id, sec.id)} title={`Bring ${w.title} to this page`}>+ {w.title} <span className="tiny muted">({PAGE_OPTIONS.find((o) => o.id === widgetPage(w, board.place))?.label.replace('Beside ', '')})</span></button>)}
          </div>
        )}
      </section>
      <div className="board-foot" aria-hidden />
    </main>
  );
}

function SectionDock() {
  const page = useShell((s) => s.page);
  const setPage = useShell((s) => s.setPage);
  const focus = useShell((s) => s.focus);
  const closeApp = useShell((s) => s.closeApp);
  const go = (id: SectionId) => {
    play('click');
    if (focus) closeApp();
    setPage(id);
  };
  // controller bumpers (LB/RB) step through the pages
  useEffect(() => {
    const h = (e: Event) => {
      const dir = (e as CustomEvent<{ dir: 1 | -1 }>).detail.dir;
      const i = SECTIONS.findIndex((s) => s.id === page);
      const next = SECTIONS[(i + dir + SECTIONS.length) % SECTIONS.length];
      go(next.id);
      setTimeout(() => document.querySelector<HTMLElement>('#board .widget-card button, #board .widget-card [tabindex="0"]')?.focus({ preventScroll: true }), 60);
    };
    window.addEventListener('studyverse:section', h);
    return () => window.removeEventListener('studyverse:section', h);
  });
  return (
    <nav className="section-dock" aria-label="Pages">
      {SECTIONS.map((s) => (
        <button key={s.id} className={`dock-tile tone-${s.id} ${page === s.id && !focus ? 'active' : ''}`} onClick={() => go(s.id)} aria-current={page === s.id ? 'page' : undefined}>
          <PixelIcon name={s.icon} size={26} />
          <span className="dock-label">{s.label}</span>
        </button>
      ))}
    </nav>
  );
}

function FocusPanel() {
  const { focus, recent, closeApp, mobile } = useShell();
  const app = focus ? appById(focus.appId) : null;
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!focus) return;
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('.modal-backdrop')) closeApp();
    };
    window.addEventListener('keydown', h);
    panelRef.current?.focus();
    return () => window.removeEventListener('keydown', h);
  }, [focus, closeApp]);
  if (!focus || !app) return null;
  if (isStudyPage(focus.appId)) return <StudyPage focus={focus} app={app} />;
  if (isGamePage(focus.appId)) return <GamePage focus={focus} app={app} />;
  const w = Math.max(440, app.defaultSize.w + 40), h = app.defaultSize.h + 70;
  const win: WindowState = {
    id: `f-${focus.key}`, appId: focus.appId, title: focus.title ?? app.title, x: 0, y: 0, w, h, z: 1,
    minimized: false, maximized: true, props: focus.props,
  };
  const others = recent.filter((r) => r !== focus.appId).slice(0, 4).map((r) => appById(r)).filter(Boolean);
  return (
    <div className="focus-layer" onMouseDown={(e) => { if (e.target === e.currentTarget) closeApp(); }}>
      <div ref={panelRef} tabIndex={-1} className="focus-panel" role="dialog" aria-label={win.title}
        style={mobile ? undefined : { maxWidth: w, height: `min(${h}px, 100%)` }}>
        <header className="focus-head">
          <button className="focus-back" onClick={closeApp} aria-label="Back to board"><span aria-hidden>‹</span><span className="focus-back-label">Board</span></button>
          <span className="focus-title"><PixelIcon name={app.icon} size={20} /><span>{win.title}</span></span>
          <span className="grow" />
          {!mobile && others.map((a) => (
            <button key={a!.id} className="focus-recent" onClick={() => openApp(a!.id)} title={`Switch to ${a!.title}`}><PixelIcon name={a!.icon} size={16} /></button>
          ))}
          <button className="focus-close" onClick={closeApp} aria-label="Close">✕</button>
        </header>
        <div className="focus-body">
          <Suspense fallback={<div className="empty"><div className="loader" aria-label="Loading" /></div>}>
            <app.component key={focus.key} win={win} />
          </Suspense>
        </div>
      </div>
    </div>
  );
}

export function WidgetShell() {
  const [editing, setEditing] = useState(false);
  // Escape ends arranging
  useEffect(() => {
    if (!editing) return;
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape' && !useShell.getState().focus && !document.querySelector('.modal-backdrop, .hud-pin-pop, .pin.sel')) setEditing(false); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [editing]);
  const focusOpen = useShell((s) => !!s.focus);
  const pageOpen = useShell((s) => !!s.focus && (isStudyPage(s.focus.appId) || isGamePage(s.focus.appId)));
  const gameOpen = useShell((s) => !!s.focus && isGamePage(s.focus.appId));
  // Rigby's lines belong to the page they were said on: leaving a lesson stops its narration
  const focusApp = useShell((s) => s.focus?.appId ?? null);
  useEffect(() => { useCompanion.getState().setLocation(focusApp ? `app:${focusApp}` : 'board'); }, [focusApp]);
  // make sure every widget id in settings still exists (drop stale ids silently)
  const board = useSettings((s) => s.settings.board);
  useEffect(() => {
    const known = new Set(WIDGETS.map((w) => w.id));
    if (board.hidden.some((h) => !known.has(h))) useSettings.getState().update({ board: { hidden: board.hidden.filter((h) => known.has(h)) } });
  }, [board.hidden]);
  return (
    <div className={`board-root ${focusOpen ? 'focus-open' : ''} ${pageOpen ? 'page-open' : ''} ${gameOpen ? 'game-open' : ''}`}>
      <Wallpaper />
      <Hud editing={editing} setEditing={setEditing} />
      <Board editing={editing} />
      <EffectsLayer />
      <PinLayer />
      <FocusPanel />
      <CompanionDock />
      <SectionDock />
      <FloatingPlayer />
    </div>
  );
}
