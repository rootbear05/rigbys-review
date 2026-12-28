// Progress Board: a corkboard with a pinned card for every topic, strings joining the topics of each
// subject, and a detail drawer with your progress when you click a card.
import { useMemo, useState } from 'react';
import type { AppProps } from '@/app/registry';
import { NoFiles } from '@/components/AddFiles';
import { PixelIcon } from '@/components/PixelIcon';
import { useDbQuery } from '@/hooks/useDb';
import { recentAccuracy } from '@/database/repos/progress';
import { topicProgressMap } from '@/database/repos/progress';
import { openApp } from '@/stores/shellStore';
import { play } from '@/services/sound';
import { localDate } from '@/utils';
import { loadPinboard, layoutBoard, stringPath, CARD_W, CARD_H, LABEL_W, type PinTopic, type PinSubject } from './pinboardData';
import './pinboard.css';

const STATUS_LABEL = { new: 'Not started', learning: 'In progress', mastered: 'Mastered' } as const;

function when(iso: string | null) {
  if (!iso) return 'never';
  const d = new Date(iso);
  const days = Math.round((Date.parse(localDate()) - Date.parse(localDate(d))) / 86400000);
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : days < 30 ? `${days} days ago` : d.toLocaleDateString();
}

function Detail({ pin, subject, onClose }: { pin: PinTopic; subject: PinSubject['subject']; onClose: () => void }) {
  const ids = [pin.topic.id, ...pin.subtopics.map((s) => s.id)];
  const acc = useDbQuery(() => recentAccuracy(ids, 30), [pin.topic.id]);
  const prog = useDbQuery(() => topicProgressMap(), []);
  const go = (app: string, props: Record<string, unknown>) => openApp(app, { subjectId: subject.id, topicId: pin.topic.id, ...props });
  return (
    <aside className="pin-detail" aria-label={`${pin.topic.name} progress`}>
      <div className="row between">
        <span className="pin-chip" style={{ background: subject.color || 'var(--c-primary)' }}>{subject.name}</span>
        <button className="btn sm ghost" onClick={onClose} aria-label="Close details">✕</button>
      </div>
      <h3 className="pixel" style={{ margin: '8px 0 4px' }}>{pin.topic.name}</h3>
      {pin.topic.description && <p className="small muted" style={{ margin: 0 }}>{pin.topic.description}</p>}
      <div className={`pin-status ${pin.status}`}>{pin.status === 'mastered' && <PixelIcon name="star" size={16} />}{STATUS_LABEL[pin.status]}</div>
      <div className="pin-meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pin.mastery * 100)} aria-label="Mastery">
        <span style={{ width: `${pin.mastery * 100}%` }} />
      </div>
      <dl className="pin-facts">
        <div><dt>Mastery</dt><dd>{Math.round(pin.mastery * 100)}%</dd></div>
        <div><dt>Accuracy</dt><dd>{acc?.n ? `${Math.round(acc.acc * 100)}%` : '—'}<span className="tiny muted">{acc?.n ? ` last ${acc.n}` : ' no answers'}</span></dd></div>
        <div><dt>Lessons done</dt><dd>{pin.lessons}</dd></div>
        <div><dt>Last studied</dt><dd>{when(pin.lastStudied)}</dd></div>
      </dl>
      {pin.subtopics.length > 0 && (
        <>
          <h4 className="pixel small" style={{ margin: '10px 0 6px' }}>Subtopics</h4>
          <ul className="pin-subs">
            {pin.subtopics.map((s) => {
              const m = prog?.get(s.id)?.mastery ?? 0;
              return (
                <li key={s.id}>
                  <button onClick={() => go('study', { tab: 'teach', topicId: s.id })} title={`Study ${s.name}`}>
                    <span className="grow ellipsis">{s.name}</span><span className="tiny muted">{Math.round(m * 100)}%</span>
                  </button>
                  <span className="pin-mini-bar"><span style={{ width: `${m * 100}%` }} /></span>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {pin.topic.objectives.length > 0 && (
        <>
          <h4 className="pixel small" style={{ margin: '10px 0 6px' }}>Objectives</h4>
          <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>{pin.topic.objectives.slice(0, 5).map((o, i) => <li key={i}>{o}</li>)}</ul>
        </>
      )}
      <div className="pin-actions">
        <button className="btn sm primary" onClick={() => go('study', { tab: 'teach' })}>Teach me</button>
        <button className="btn sm" onClick={() => go('practice', { tab: 'quiz' })}>Practice</button>
        <button className="btn sm" onClick={() => go('study', { tab: 'solve' })}>Let me solve</button>
      </div>
    </aside>
  );
}

export default function PinboardApp(_: AppProps) {
  const data = useDbQuery(() => loadPinboard(), []) ?? [];
  const [hidden, setHidden] = useState<Set<number>>(new Set());
  const [sel, setSel] = useState<number | null>(null);
  const [zoom, setZoom] = useState(1);
  const shown = data.filter((s) => !hidden.has(s.subject.id));
  const layout = useMemo(() => layoutBoard(shown), [shown]);
  const total = data.reduce((n, s) => n + s.topics.length, 0);
  const mastered = data.reduce((n, s) => n + s.topics.filter((t) => t.status === 'mastered').length, 0);
  const learning = data.reduce((n, s) => n + s.topics.filter((t) => t.status === 'learning').length, 0);
  const selPin = shown.flatMap((s) => s.topics.map((t) => ({ t, s }))).find((x) => x.t.topic.id === sel);

  if (!total) return <NoFiles title="The board is empty" icon="board">Every topic of your files gets a card here, and you can watch it turn green as you learn it.</NoFiles>;

  const toggle = (id: number) => setHidden((h) => { const n = new Set(h); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <div className="pinboard-app">
      <div className="pin-toolbar">
        <span className="small"><strong>{mastered}</strong> mastered · <strong>{learning}</strong> in progress · <strong>{total - mastered - learning}</strong> not started</span>
        <span className="grow" />
        {data.map((s) => (
          <button key={s.subject.id} className="chip" aria-pressed={!hidden.has(s.subject.id)} onClick={() => toggle(s.subject.id)}>
            <span className="w-dot" style={{ background: s.subject.color || 'var(--c-primary)' }} /> {s.subject.name}
          </button>
        ))}
        <span className="row" style={{ gap: 4 }}>
          <button className="btn sm" onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.1).toFixed(1)))} aria-label="Zoom out">−</button>
          <span className="tiny" style={{ minWidth: 36, textAlign: 'center' }}>{Math.round(zoom * 100)}%</span>
          <button className="btn sm" onClick={() => setZoom((z) => Math.min(1.5, +(z + 0.1).toFixed(1)))} aria-label="Zoom in">+</button>
        </span>
      </div>
      <div className="pin-legend tiny">
        <span><i className="pin-swatch new" /> not started</span><span><i className="pin-swatch learning" /> in progress</span><span><i className="pin-swatch mastered" /> mastered</span>
        <span className="muted">Click a card to see your progress.</span>
      </div>
      <div className="pin-body">
      <div className="pin-scroll">
        <div className="cork" style={{ width: layout.width * zoom, height: layout.height * zoom }}>
          <div className="cork-inner" style={{ width: layout.width, height: layout.height, transform: `scale(${zoom})` }}>
            <svg className="pin-strings" width={layout.width} height={layout.height} aria-hidden>
              {shown.map((s, i) => {
                const lane = layout.lanes[i];
                const pts = [lane.label.pin, ...lane.cards.map((c) => c.pin)];
                const color = s.subject.color || '#C4675A';
                return (
                  <g key={s.subject.id}>
                    {pts.slice(1).map((p, j) => (
                      <g key={j}>
                        <path d={stringPath(pts[j], p)} stroke="rgba(0,0,0,.18)" strokeWidth={3} fill="none" transform="translate(1 3)" />
                        <path d={stringPath(pts[j], p)} style={{ stroke: `color-mix(in srgb, ${color} 65%, #4a2a18)` }} strokeWidth={3} fill="none" strokeLinecap="round" />
                      </g>
                    ))}
                  </g>
                );
              })}
            </svg>
            {shown.map((s, i) => {
              const lane = layout.lanes[i];
              const color = s.subject.color || 'var(--c-primary)';
              return (
                <div key={s.subject.id}>
                  <div className="pin-label" style={{ left: lane.label.x, top: lane.label.y, width: LABEL_W, rotate: `${lane.label.rot}deg`, ['--subj' as string]: color }}>
                    <span className="pin-head" aria-hidden />
                    <strong className="pixel">{s.subject.name}</strong>
                    <span className="tiny">{s.topics.filter((t) => t.status === 'mastered').length}/{s.topics.length} mastered</span>
                  </div>
                  {s.topics.map((t, j) => {
                    const c = lane.cards[j];
                    return (
                      <button key={t.topic.id} className={`pin-card ${t.status} ${sel === t.topic.id ? 'sel' : ''}`}
                        style={{ left: c.x, top: c.y, width: CARD_W, height: CARD_H, rotate: `${c.rot}deg`, ['--subj' as string]: color }}
                        aria-label={`${t.topic.name}, ${s.subject.name}, ${STATUS_LABEL[t.status]}, mastery ${Math.round(t.mastery * 100)}%`}
                        aria-pressed={sel === t.topic.id}
                        onClick={() => { play('click'); setSel((x) => (x === t.topic.id ? null : t.topic.id)); }}>
                        <span className="pin-head" aria-hidden />
                        <span className="pin-title">{t.topic.name}</span>
                        <span className="pin-foot">
                          <span className="pin-mini-bar"><span style={{ width: `${t.mastery * 100}%` }} /></span>
                          <span className="tiny">{t.status === 'mastered' ? <PixelIcon name="star" size={12} /> : null}{Math.round(t.mastery * 100)}%</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      {selPin && <Detail pin={selPin.t} subject={selPin.s.subject} onClose={() => setSel(null)} />}
      </div>
    </div>
  );
}
