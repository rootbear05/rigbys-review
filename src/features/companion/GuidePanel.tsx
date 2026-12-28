// "Ask Rigby": search the app's features and Rigby explains them, with a button that takes you there.
// GuideSearch is the search itself (also used on the Companion page); GuidePanel floats it above
// Rigby's corner. Ctrl + / or F1 opens it from anywhere.
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useCompanion } from '@/stores/companionStore';
import { useSettings } from '@/stores/settingsStore';
import { openApp } from '@/stores/shellStore';
import { play } from '@/services/sound';
import { CompanionSprite } from './CompanionSprite';
import { GUIDE, GUIDE_SUGGESTIONS, guideById, searchGuide, type GuideEntry } from './guide';
import { FUN_FACTS, JOKES } from './chatter';
import type { DialogueLine } from '@/types';
import './guide.css';

const NO_MATCH = [
  'I sniffed every corner of the app and found nothing for "{q}". Try a simpler word, like "quiz", "timer" or "file".',
  'Hmm, "{q}"? That\'s not ringing any bells. And I have a lot of bells. Try other words?',
  'I looked under the couch and everything. No "{q}". Maybe one of the topics below?',
];
const anyOf = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

function speak(lines: DialogueLine[]) {
  const c = useCompanion.getState();
  c.forget(['guide']);
  // guide answers follow you if you go to the page they talk about
  c.say(lines, 'guide', 'global');
}

export function GuideSearch({ autoFocus = false, showAll = false, onGo }: { autoFocus?: boolean; showAll?: boolean; onGo?: () => void }) {
  const initial = useCompanion((s) => s.guideQuery);
  const name = useSettings((s) => s.settings.companion.name);
  const [q, setQ] = useState(initial);
  const [sel, setSel] = useState<GuideEntry | null>(null);
  const [all, setAll] = useState(showAll);
  const input = useRef<HTMLInputElement>(null);
  const lastMiss = useRef('');
  const results = useMemo(() => searchGuide(q), [q]);
  const suggestions = GUIDE_SUGGESTIONS.map(guideById).filter(Boolean) as GuideEntry[];

  useEffect(() => { setQ(initial); setSel(null); }, [initial]);
  useEffect(() => { if (autoFocus) input.current?.focus(); }, [autoFocus]);

  const choose = (e: GuideEntry) => {
    play('click');
    if (e.action === 'joke' || e.action === 'fact') {
      const text = e.action === 'joke' ? anyOf(JOKES) : anyOf(FUN_FACTS);
      speak([{ expression: e.action === 'joke' ? 'excited' : 'thinking', text }]);
      return;
    }
    setSel(e);
    speak(e.say.map((text, i) => ({ expression: i === 0 ? 'excited' : 'happy', text })));
  };
  const submit = () => {
    const t = q.trim();
    if (!t) return;
    if (results[0]) { choose(results[0]); return; }
    if (lastMiss.current === t) return;
    lastMiss.current = t;
    speak([{ expression: 'confused', text: anyOf(NO_MATCH).replace('{q}', t.slice(0, 40)) }]);
  };
  const go = (e: GuideEntry) => {
    if (!e.appId) return;
    useCompanion.getState().forget(['guide']);
    if (openApp(e.appId, e.props)) onGo?.();
  };

  if (sel) {
    return (
      <div className="guide-detail">
        <button className="btn sm ghost guide-back" onClick={() => { setSel(null); setTimeout(() => input.current?.focus(), 0); }}>‹ Back to search</button>
        <h3 className="guide-title">{sel.title}</h3>
        {sel.say.map((t, i) => <p key={i} className="guide-text">{t}</p>)}
        {sel.steps && (
          <ol className="guide-steps">{sel.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
        )}
        <div className="row wrap guide-actions">
          {sel.appId && <button className="btn primary sm" onClick={() => go(sel)}>Take me there ▸</button>}
          <button className="btn sm" onClick={() => speak(sel.say.map((text) => ({ expression: 'happy', text })))}>Say it again</button>
        </div>
      </div>
    );
  }

  const list = q.trim() ? results : suggestions;
  return (
    <div className="guide-search">
      <div className="guide-input-row">
        <input ref={input} className="input grow" value={q} placeholder={`Ask ${name} how something works…`} aria-label={`Ask ${name} about the app`}
          onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') submit(); }} />
        <button className="btn primary sm" onClick={submit} disabled={!q.trim()}>Ask</button>
      </div>
      {!q.trim() && <div className="tiny muted guide-hint">Try “how do I add files”, “how do I unlock games” or “tell me a joke”.</div>}
      {q.trim() && !results.length && <div className="small muted guide-hint">No match yet. Try fewer or simpler words.</div>}
      <ul className="guide-results" role="listbox" aria-label="Matching features">
        {list.map((e) => (
          <li key={e.id}>
            <button className="guide-result" role="option" aria-selected={false} onClick={() => choose(e)}>
              <span className={`guide-tag g-${e.group.toLowerCase()}`}>{e.group}</span>
              <span className="guide-result-title">{e.title}</span>
            </button>
          </li>
        ))}
      </ul>
      {!q.trim() && (
        <div className="guide-all">
          <button className="btn sm ghost" onClick={() => setAll((v) => !v)} aria-expanded={all}>{all ? '▾ Hide everything' : '▸ Browse everything I know'}</button>
          {all && (['Learn', 'Tools', 'Play', 'You', 'Rigby'] as const).map((g) => (
            <div key={g} className="guide-group">
              <div className="hud tiny guide-group-name">{g === 'Rigby' ? name : g}</div>
              <ul className="guide-results">
                {GUIDE.filter((e) => e.group === g).map((e) => (
                  <li key={e.id}><button className="guide-result" onClick={() => choose(e)}><span className="guide-result-title">{e.title}</span></button></li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** The floating "Ask Rigby" panel. Mounted once for the whole app. */
export function GuidePanel() {
  const { guideOpen, closeGuide, openGuide, expression, talking } = useCompanion();
  const name = useSettings((s) => s.settings.companion.name);
  const ref = useRef<HTMLDivElement>(null);

  // Ctrl + / or F1 toggles the guide from anywhere
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.key === '/' && (e.ctrlKey || e.metaKey)) || e.key === 'F1') {
        e.preventDefault();
        if (useCompanion.getState().guideOpen) closeGuide(); else openGuide();
      } else if (e.key === 'Escape' && useCompanion.getState().guideOpen) {
        e.stopPropagation();
        closeGuide();
      }
    };
    window.addEventListener('keydown', h, true);
    return () => window.removeEventListener('keydown', h, true);
  }, [openGuide, closeGuide]);

  // clicking somewhere else closes it (but not Rigby's speech bubble, which answers the question)
  useEffect(() => {
    if (!guideOpen) return;
    const h = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (!t || ref.current?.contains(t) || t.closest('.vn-box, .guide-open-btn, .modal-backdrop')) return;
      closeGuide();
    };
    const id = setTimeout(() => document.addEventListener('pointerdown', h), 0);
    return () => { clearTimeout(id); document.removeEventListener('pointerdown', h); };
  }, [guideOpen, closeGuide]);

  if (!guideOpen) return null;
  return createPortal(
    <div ref={ref} className="guide-panel" role="dialog" aria-label={`Ask ${name}`}>
      <header className="guide-head">
        <span className="guide-face" aria-hidden><CompanionSprite expression={expression} talking={talking} size={54} /></span>
        <div className="grow">
          <strong className="pixel">Ask {name}</strong>
          <div className="tiny muted">Your guide to every corner of the app</div>
        </div>
        <button className="btn sm ghost" onClick={closeGuide} aria-label="Close the guide">✕</button>
      </header>
      <div className="guide-body">
        <GuideSearch autoFocus onGo={closeGuide} />
      </div>
    </div>,
    document.body,
  );
}
