import { useCallback, useEffect, useRef, useState } from 'react';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import { flush, onSaveProblem } from '@/database/db';
import { hasReviewers, lateChores, openData, type StartNote } from './startup';
import { useSettings } from '@/stores/settingsStore';
import { useShell } from '@/stores/shellStore';
import { useCompanion } from '@/stores/companionStore';
import { applyTheme, themeById } from '@/config/themes';
import { WidgetShell } from '@/layouts/WidgetShell';
import { Toaster, DialogHost, toast } from '@/components/ui';
import { PetLayer } from '@/features/pet/PetLayer';
import { FloorLayer } from '@/features/room/FloorLayer';
import { initGamepad } from '@/services/gamepad';
import { initScreen } from '@/services/screen';
import { initQuitKey } from '@/services/quit';
import { on, emit } from '@/services/events';
import { play, preloadSounds } from '@/services/sound';
import { pixelCursor } from '@/config/cosmeticArt';
import { unlockAchievement, checkAchievements, syncExclusives } from '@/services/rewards';
import { useMediaQuery } from '@/hooks/useDb';
import { isTauri } from '@/services/platform';
import { initMobileBack } from '@/services/mobileBack';
import { checkFolderAtStart, rememberFolder } from '@/features/importer/folder';
import { ImportHost } from '@/features/importer/ImportHost';
import { closing, readOn } from '@/features/importer/importStore';
import { PageViewerHost } from '@/features/viewer/PageViewer';
import { PrintHost } from '@/features/study/PrintHost';
import { QuickFindHost } from '@/features/search/QuickFind';
import { initMusicAutomation } from '@/features/spotify/spotify';
import { openApp } from '@/stores/shellStore';
import { GuidePanel } from '@/features/companion/GuidePanel';
import './boot.css';

type Phase = 'loading' | 'ready' | 'started' | 'error';

function useApplySettings() {
  const s = useSettings((st) => st.settings);
  useEffect(() => {
    applyTheme(themeById(s.theme, s.customThemes), { highContrast: s.a11y.highContrast, colorVision: s.a11y.colorblind });
    const r = document.documentElement;
    r.style.setProperty('--fs', `${s.fontSize}px`);
    r.style.setProperty('--ui-scale', String(s.uiScale));
    r.dataset.reducedMotion = String(s.a11y.reducedMotion);
    r.dataset.touch = String(s.a11y.touchMode);
    r.dataset.focusRings = String(s.a11y.focusRings);
    r.dataset.cursor = s.cursor;
    r.dataset.windowStyle = s.windowStyle;
    r.dataset.iconStyle = s.iconStyle;
    r.dataset.xpBar = s.xpBar;
    const pc = pixelCursor(s.cursor);
    if (pc) { r.style.setProperty('--pixel-cursor', pc); r.dataset.pixelCursor = 'true'; } else { r.style.removeProperty('--pixel-cursor'); delete r.dataset.pixelCursor; }
  }, [s]);
}

function BootScreen({ phase, error, onStart }: { phase: Phase; error: string | null; onStart: () => void }) {
  useEffect(() => {
    if (phase !== 'ready') return;
    const h = (e: KeyboardEvent) => { if (!document.querySelector('.modal-backdrop') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onStart(); } };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [phase, onStart]);
  return (
    <div className="boot" onClick={phase === 'ready' ? onStart : undefined}>
      <div className="boot-card">
        <div className="boot-logo" aria-label="Rigby’s Review">RIGBY’S REVIEW</div>
        {phase === 'loading' && <div className="boot-bar"><span /></div>}
        {phase === 'ready' && <button className="btn primary lg boot-start" autoFocus onClick={(e) => { e.stopPropagation(); onStart(); }}>▶ {window.matchMedia?.('(pointer: coarse)').matches ? 'Tap' : 'Click'} to start</button>}
        {phase === 'error' && (
          <div className="boot-error">
            <strong>Rigby’s Review could not start.</strong>
            <p className="small">{error}</p>
            <button className="btn" onClick={() => location.reload()}>Try again</button>
          </div>
        )}
        <div className="boot-foot tiny">Your data stays on this device.</div>
      </div>
    </div>
  );
}

export function App() {
  const [phase, setPhase] = useState<Phase>('loading');
  const [error, setError] = useState<string | null>(null);
  const note = useRef<StartNote>({ oldCourse: false });
  const opened = useRef(false);
  const started = useRef(false);
  const loaded = useSettings((s) => s.loaded);
  const mobile = useMediaQuery('(max-width: 560px)');
  useApplySettings();

  useEffect(() => { useShell.getState().setMobile(mobile); }, [mobile]);

  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    (async () => {
      try {
        note.current = await openData(wasmUrl);
        preloadSounds();
        setPhase('ready');
      } catch (e) {
        console.error(e);
        setError((e as Error).message ?? String(e));
        setPhase('error');
      }
    })();
  }, []);

  // Wire cross-system events once.
  useEffect(() => {
    const offs = [
      on('companion', (p) => {
        const c = useCompanion.getState();
        if (p.event === 'custom' && p.text) c.say({ expression: p.expression ?? 'neutral', text: p.text });
        else c.react(p.event, p.context);
      }),
      on('open-app', (p) => openApp(p.appId, p.props)),
      onSaveProblem((e) => toast(e ? 'Your changes could not be saved' : 'Saving works again', e ? `${/quota|space|full/i.test(e) ? 'The device has no free space left. Make some room' : e}. I keep trying; please leave the app open.` : 'Everything is saved.', e ? 'error' : 'info')),
    ];
    void initMobileBack();
    const save = () => { closing(); void flush(); };
    const hidden = () => { if (document.hidden) save(); };
    window.addEventListener('beforeunload', save);
    document.addEventListener('visibilitychange', hidden);
    return () => { offs.forEach((o) => o()); window.removeEventListener('beforeunload', save); document.removeEventListener('visibilitychange', hidden); };
  }, []);

  // Desktop: make sure the database is written before the window closes.
  useEffect(() => {
    if (!isTauri()) return;
    let unlisten: (() => void) | undefined, gone = false;
    (async () => {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      const w = getCurrentWindow();
      const off = await w.onCloseRequested(async (ev) => {
        ev.preventDefault();
        try { closing(); await flush(); } finally { await w.destroy(); }
      });
      if (gone) off(); else unlisten = off;
    })();
    return () => { gone = true; unlisten?.(); };
  }, []);

  // desktop: Escape on the start screen or the board asks to quit
  useEffect(() => (phase === 'ready' || phase === 'started' ? initQuitKey() : undefined), [phase]);

  // controller + fullscreen (F11) once the board is up
  useEffect(() => {
    if (phase !== 'started') return;
    const offPad = initGamepad();
    const offScreen = initScreen();
    let gone = false;
    const offs: (() => void)[] = [offPad, offScreen];
    const keep = (off: () => void) => { if (gone) off(); else offs.push(off); };
    void import('@/features/companion/chatter').then((m) => keep(m.initChatter()));
    void import('@/features/companion/sectionLines').then((m) => keep(m.initSectionLines()));
    return () => { gone = true; offs.forEach((o) => o()); };
  }, [phase]);

  const start = useCallback(() => {
    // the button, the key and the screen behind it can all fire for one click
    if (started.current) return;
    started.current = true;
    play('start');
    setPhase('started');
    const s = useSettings.getState();
    setTimeout(() => {
      const firstTime = unlockAchievement('first_boot');
      const name = s.settings.companion.name;
      const text = note.current.oldCourse ? "I made some room! The old ready-made course is gone, and from now on your reviewers come from your own files. Your XP, coins, badges and notes are all still here. Press Add files to begin!"
        : firstTime ? `Hi! I'm ${name}, your study companion. Give me any file: a PDF, slides, a Word document, even a photo of a page. I turn it into lessons, practice questions, flashcards and games. Press Add files to begin!`
        : !hasReviewers() ? "Hi again! I'm hungry for files. Drop in a PDF, slides, a document or a photo of your notes, and I'll make a reviewer out of it."
        : undefined;
      emit('companion', { event: text ? 'custom' : 'greeting', expression: 'excited', text });
      try { checkAchievements(); syncExclusives(); } catch { /* ignore */ }
      void rememberFolder();
      // scans that are not read to their end go on, once the board has settled
      setTimeout(() => { try { readOn(); } catch (e) { console.warn('reading could not go on', e); } void checkFolderAtStart(); }, 2500);
      initMusicAutomation();
      lateChores();
      if (!s.settings.onboarded) s.update({ onboarded: true });
    }, 600);
  }, []);

  if (phase !== 'started' || !loaded) return <><BootScreen phase={phase === 'started' ? 'loading' : phase} error={error} onStart={start} /><DialogHost /></>;

  return (
    <>
      <WidgetShell />
      <FloorLayer />
      <PetLayer />
      <ImportHost />
      <PageViewerHost />
      <PrintHost />
      <QuickFindHost />
      <Toaster />
      <DialogHost />
      <GuidePanel />
    </>
  );
}
