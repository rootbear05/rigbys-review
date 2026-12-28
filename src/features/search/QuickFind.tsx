import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import { PixelIcon } from '@/components/PixelIcon';
import { useDialog } from '@/hooks/useDialog';
import { play } from '@/services/sound';
import { useViewer } from '@/features/viewer/viewerStore';
import { useImport } from '@/features/importer/importStore';
import { findAnything, findSolversToo } from './find';
import './find.css';

const useFind = create<{ open: boolean }>(() => ({ open: false }));
export const openFind = () => { play('click'); useFind.setState({ open: true }); };
const closeFind = () => useFind.setState({ open: false });

export function QuickFindHost() {
  const open = useFind((s) => s.open);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'k' || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
      e.preventDefault();
      if (useFind.getState().open) { closeFind(); return; }
      // not on top of a window that waits for something
      if (!document.querySelector('.modal-backdrop') && !useViewer.getState().at && !useImport.getState().open) openFind();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);
  return open ? <Finder /> : null;
}

function Finder() {
  const ref = useDialog<HTMLDivElement>(closeFind);
  const [text, setText] = useState('');
  const typed = useDeferredValue(text);
  const [withSolvers, setWithSolvers] = useState(false);
  useEffect(() => { void findSolversToo().then(() => setWithSolvers(true), () => {}); }, []);
  const groups = useMemo(() => findAnything(typed), [typed, withSolvers]); // eslint-disable-line react-hooks/exhaustive-deps
  const flat = groups.flatMap((g) => g.hits);
  const [at, setAt] = useState(0);
  useEffect(() => { setAt(0); }, [typed]);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => { list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [at]);
  const pick = (i: number) => { const h = flat[i]; if (!h) return; closeFind(); h.go(); };
  return (
    <div className="modal-backdrop find-veil" onMouseDown={(e) => { if (e.target === e.currentTarget) closeFind(); }}>
      <div ref={ref} tabIndex={-1} data-dialog className="find" role="dialog" aria-modal="true" aria-label="Find anything">
        <div className="find-top">
          <PixelIcon name="search" size={20} />
          <input autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="Find a topic, a file, a note…" spellCheck={false} autoComplete="off"
            role="combobox" aria-expanded aria-controls="find-list" aria-activedescendant={flat[at] ? `find-${at}` : undefined} aria-label="Find a topic, a file, a note or a page of the app"
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (flat.length) setAt((i) => (i + (e.key === 'ArrowDown' ? 1 : -1) + flat.length) % flat.length); }
              // Enter right after typing: the list may still show what was typed before
              if (e.key === 'Enter') { e.preventDefault(); if (typed === text) pick(at); else { const h = findAnything(text).flatMap((g) => g.hits)[0]; if (h) { closeFind(); h.go(); } } }
            }} />
          <button className="btn sm" onClick={closeFind}>Close</button>
        </div>
        <div ref={list} id="find-list" role="listbox" aria-label="Results" className="find-list">
          {groups.map((g) => (
            <div key={g.name} role="group" aria-label={g.name}>
              <div className="find-group">{g.name}</div>
              {g.hits.map((h) => {
                const i = flat.indexOf(h);
                return (
                  <button key={h.id} id={`find-${i}`} role="option" aria-selected={i === at} tabIndex={-1} className="find-hit" onMouseMove={() => { if (i !== at) setAt(i); }} onClick={() => pick(i)}>
                    {h.color ? <span className="picker-dot" style={{ background: h.color }} /> : <PixelIcon name={h.icon} size={20} />}
                    <span className="find-what"><span className="find-title">{h.title}</span>{h.sub && <span className="tiny muted">{h.sub}</span>}</span>
                  </button>
                );
              })}
            </div>
          ))}
          {!flat.length && <p className="small muted find-none">Nothing is called that, and none of your files mention it.</p>}
        </div>
      </div>
    </div>
  );
}
