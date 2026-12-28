// Companion UI: the visual-novel dialogue box, the scene (used in Study/Practice) and the desktop dock.
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useCompanion } from '@/stores/companionStore';
import { useSettings } from '@/stores/settingsStore';
import { useShell } from '@/stores/shellStore';
import { CompanionSprite } from './CompanionSprite';
import { useTypewriter } from './useTypewriter';
import { companionHistory } from '@/database/repos/misc';
import { useDbQuery } from '@/hooks/useDb';
import { EXPRESSION_MAP, DIALOGUE_IDLE_MS } from './companionConfig';
import { CutBag } from '@/utils/cuts';
import { letters, say } from '@/components/Say';
import './companion.css';

export function DialogueBox({ compact = false }: { compact?: boolean }) {
  const { current, next, setTalking, queue, dismiss, openGuide } = useCompanion();
  const { autoAdvance, autoAdvanceDelay } = useSettings((s) => s.settings.dialogue);
  const name = useSettings((s) => s.settings.companion.name);
  const [showLog, setShowLog] = useState(false);
  const [auto, setAuto] = useState(autoAdvance);
  const autoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // a printed symbol in what he says is typed like one letter
  const bag = useMemo(() => new CutBag(), [current?.text]); // eslint-disable-line react-hooks/exhaustive-deps
  const text = bag.pack(current?.text ?? '');
  const { shown, done, skip } = useTypewriter(text, { voice: !!current });

  useEffect(() => { setTalking(!!current && !done); }, [current, done, setTalking]);
  useEffect(() => { setAuto(autoAdvance); }, [autoAdvance]);
  useEffect(() => {
    if (autoTimer.current) clearTimeout(autoTimer.current);
    if (done && current && (auto || current.evil)) {
      autoTimer.current = setTimeout(next, Math.max(autoAdvanceDelay * 1000, current.evil ? 2600 : 0));
    }
    return () => { if (autoTimer.current) clearTimeout(autoTimer.current); };
  }, [done, current, auto, autoAdvanceDelay, next]);

  // left alone, the dialogue closes after 15 s; clicking, typing or focusing in it restarts the count,
  // and it waits while the pointer rests on it or the log is open
  const [poke, setPoke] = useState(0);
  const [hover, setHover] = useState(false);
  const touch = () => setPoke((n) => n + 1);
  useEffect(() => {
    if (!current || !done || showLog || hover) return;
    const t = setTimeout(dismiss, DIALOGUE_IDLE_MS);
    return () => clearTimeout(t);
  }, [current, done, showLog, hover, poke, dismiss]);

  // a long line scrolls along while it is typed
  const textBox = useRef<HTMLDivElement>(null);
  useEffect(() => { if (textBox.current) textBox.current.scrollTop = 0; }, [text]);
  useEffect(() => { const el = textBox.current; if (el && !done) el.scrollTop = el.scrollHeight; }, [shown, done]);

  if (!current) return null;
  const advance = () => (done ? next() : skip());

  return (
    <div className={`vn-box ${compact ? 'compact' : ''}`}
      onPointerDown={touch} onKeyDown={touch} onFocusCapture={touch} onWheel={touch}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') setHover(true); }} onPointerLeave={() => setHover(false)}>
      <div className="vn-name">{name}</div>
      <div
        ref={textBox}
        className="vn-text"
        role="button"
        tabIndex={0}
        aria-live="polite"
        aria-label={`${name} says: ${letters(current.text)}`}
        onClick={advance}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); advance(); } }}
      >
        <span aria-hidden>{say(bag.unpack(shown.replace(/[\uD800-\uDBFF]$/, '')))}</span>
        {done && <span className="vn-caret" aria-hidden>{queue.length ? '▼' : '■'}</span>}
      </div>
      <div className="vn-actions">
        <button className="btn sm ghost guide-open-btn" onClick={() => openGuide()} title={`Ask ${name} how something works (Ctrl + /)`} aria-label={`Ask ${name} how something works`}>?</button>
        <button className="btn sm ghost" onClick={() => setShowLog((v) => !v)} aria-pressed={showLog}>Log</button>
        <button className="btn sm ghost" onClick={() => setAuto((v) => !v)} aria-pressed={auto}>Auto</button>
        <button className="btn sm ghost" onClick={skip} disabled={done}>Skip</button>
        <button className="btn sm" onClick={advance}>{done ? (queue.length ? 'Next' : 'Close') : '…'}</button>
      </div>
      {showLog && <DialogueLog onClose={() => setShowLog(false)} />}
    </div>
  );
}

function DialogueLog({ onClose }: { onClose: () => void }) {
  const line = useCompanion((s) => s.current?.id);
  const rows = useDbQuery(() => companionHistory(60), [line]);
  return (
    <div className="vn-log" role="log" aria-label="Dialogue history">
      <div className="row between"><strong className="pixel">Dialogue history</strong><button className="btn sm" onClick={onClose}>Close</button></div>
      <ol className="list">
        {rows.map((r) => (
          <li key={r.id} className="small" style={{ padding: '4px 0', borderBottom: '1px dashed var(--c-secondary)' }}>
            <span className="badge">{EXPRESSION_MAP[r.expression as keyof typeof EXPRESSION_MAP]?.label ?? r.expression}</span> {say(r.text)}
          </li>
        ))}
        {!rows.length && <li className="muted small">Nothing yet.</li>}
      </ol>
    </div>
  );
}

/** True inside a study page, whose side rail already shows the companion large. */
export const CompanionRailContext = createContext(false);

/** Visual-novel scene: big sprite + dialogue box. Used by Study and Practice. */
export function CompanionScene({ height = 300, children }: { height?: number; children?: React.ReactNode }) {
  const { expression, talking, current, registerStage } = useCompanion();
  const show = useSettings((s) => s.settings.dialogue.showCompanion);
  const inRail = useContext(CompanionRailContext);
  useEffect(() => (inRail ? undefined : registerStage()), [registerStage, inRail]);
  if (inRail) return null;
  if (!show) return current ? <div className="vn-scene no-sprite"><DialogueBox compact /></div> : null;
  return (
    <div className="vn-scene" style={{ minHeight: height }}>
      <div className="vn-backdrop" aria-hidden />
      <div className="vn-sprite-wrap">
        <CompanionSprite expression={expression} talking={talking} size={height * 0.9} />
      </div>
      {children}
      <DialogueBox />
    </div>
  );
}

/** The speech box as a part of a page. The companion in the corner steps aside, so nothing is said twice. */
export function PageDialogue() {
  const registerStage = useCompanion((s) => s.registerStage);
  useEffect(() => registerStage(), [registerStage]);
  return <DialogueBox compact />;
}

/** Desktop corner companion with a speech bubble. Hidden while a full scene is on screen. */
export function CompanionDock() {
  const { expression, talking, current, open, stages, dismiss, react, openGuide, guideOpen } = useCompanion();
  const show = useSettings((s) => s.settings.dialogue.showCompanion);
  const [peek, setPeek] = useState(true);
  const mobile = useShell((s) => s.mobile);
  // a phone has no corner to spare: what he says goes away as soon as you use the page below it
  useEffect(() => {
    if (!mobile || !current || stages > 0) return;
    const away = (e: PointerEvent) => { if (!(e.target as Element | null)?.closest?.('.companion-dock')) dismiss(); };
    window.addEventListener('pointerdown', away);
    return () => window.removeEventListener('pointerdown', away);
  }, [mobile, current, stages, dismiss]);
  if (!show || stages > 0) return null;
  // rendered on the page itself so it stays above the cat's floor strip
  return createPortal(
    <div className={`companion-dock ${current ? 'speaking' : ''} ${peek ? '' : 'hidden'}`}>
      {current && open && (
        <div className="dock-bubble">
          <DialogueBox compact />
          <button className="dock-close" aria-label="Hide dialogue" onClick={dismiss}>×</button>
        </div>
      )}
      {peek && !current && !guideOpen && (
        <button className="dock-ask guide-open-btn" onClick={() => openGuide()} title="Ask me how anything works (Ctrl + /)" aria-label="Ask the companion how something works">?</button>
      )}
      <button
        className="dock-sprite"
        aria-label={current ? 'Companion' : 'Talk to the companion'}
        title={peek ? 'Click to chat · right-click to tuck away' : 'Show companion'}
        onClick={() => { if (!peek) setPeek(true); else if (!current) react('greeting'); }}
        onContextMenu={(e) => { e.preventDefault(); setPeek((p) => !p); }}
      >
        <CompanionSprite expression={expression} talking={talking} size={150} />
      </button>
    </div>,
    document.body,
  );
}
