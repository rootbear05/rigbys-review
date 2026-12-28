// The list of subjects, topics and lessons at the side of Study, Practice and the Arena, with how well each one goes.
import { useEffect, useMemo, useState } from 'react';
import { getSubject, getTopic, listSubjects, topicTree } from '@/database/repos/subjects';
import { topicProgressMap, type TopicProgressRow } from '@/database/repos/progress';
import { useDbQuery } from '@/hooks/useDb';
import { AddFilesButton } from './AddFiles';

export interface PickerValue { subjectId: number | null; topicId: number | null }

/** what was chosen last, in any screen */
let last: PickerValue = { subjectId: null, topicId: null };

/** The subject and topic a screen is about. It starts from what the screen was opened with (or, with `follow`, from the
 *  last choice) and lets go of a subject or topic that was deleted. */
export function usePick(props?: Record<string, unknown>, follow = false): [PickerValue, (v: PickerValue) => void] {
  const [pick, setPick] = useState<PickerValue>(() => {
    const topicId = Number(props?.topicId) || null, subjectId = Number(props?.subjectId) || null;
    return topicId || subjectId ? { subjectId, topicId } : follow ? last : { subjectId: null, topicId: null };
  });
  const there = useDbQuery(() => {
    const topic = pick.topicId ? getTopic(pick.topicId) : undefined;
    const subject = getSubject(topic?.subject_id ?? pick.subjectId ?? 0);
    return `${subject?.id ?? 0}:${topic?.id ?? 0}`;
  }, [pick.subjectId, pick.topicId]);
  const value = useMemo(() => {
    const [subjectId, topicId] = there.split(':').map(Number);
    return { subjectId: subjectId || null, topicId: topicId || null };
  }, [there]);
  useEffect(() => { last = value; }, [value]);
  return [value, setPick];
}

function pipColor(m: number | undefined) {
  if (m === undefined) return 'transparent';
  if (m >= 0.8) return 'var(--c-success)';
  if (m >= 0.4) return 'var(--c-warning)';
  return 'var(--c-danger)';
}
function Pip({ p }: { p?: TopicProgressRow }) {
  return <span className="mastery-pip" style={{ background: pipColor(p?.mastery) }} title={p ? `Mastery ${Math.round(p.mastery * 100)}%` : 'Not started'} />;
}

const FIND_FROM = 14;

export function TopicPicker({ value, onChange }: { value: PickerValue; onChange: (v: PickerValue) => void }) {
  const subjects = useDbQuery(() => listSubjects(), []);
  const progress = useDbQuery(() => topicProgressMap(), []);
  const [open, setOpen] = useState<number | null>(value.subjectId);
  const [find, setFind] = useState('');
  /** phones: the list is folded away until it is needed */
  const [shown, setShown] = useState(false);
  const tree = useDbQuery(() => (open ? topicTree(open) : []), [open]);
  const chosen = useDbQuery(() => (value.topicId ? getTopic(value.topicId)?.name : undefined), [value.topicId]);
  // the choice can also change from the screen itself ("Next lesson", a topic card, a search result)
  useEffect(() => { if (value.subjectId) setOpen(value.subjectId); }, [value.subjectId]);
  useEffect(() => { setFind(''); }, [open]);

  const subject = subjects.find((s) => s.id === value.subjectId);
  const pick = (v: PickerValue) => { setShown(false); onChange(v); };
  const many = tree.reduce((n, t) => n + 1 + t.children.length, 0) >= FIND_FROM;
  const wanted = find.trim().toLowerCase();
  const hit = (name: string) => name.toLowerCase().includes(wanted);
  const rows = wanted ? tree.map((t) => ({ ...t, children: t.children.filter((c) => hit(c.name)) })).filter((t) => t.children.length || hit(t.name)) : tree;

  return (
    <aside className={`side picker ${shown ? 'shown' : ''}`}>
      <button className="picker-toggle" aria-expanded={shown} onClick={() => setShown(!shown)}>
        {subject && <span className="picker-dot" style={{ background: subject.color }} />}
        <span className="grow ellipsis">{chosen ?? (subject ? `All of ${subject.name}` : 'All subjects')}</span>
        <span className="small muted">{shown ? 'Close ▴' : 'Change ▾'}</span>
      </button>
      <nav className="picker-list" aria-label="Subjects and topics">
        {subjects.length > 0 && <button className="picker-subject" aria-current={!value.subjectId || undefined} onClick={() => { setOpen(null); pick({ subjectId: null, topicId: null }); }}><span className="picker-dot all" /><span className="grow">All subjects</span></button>}
        {subjects.map((s) => {
          const isOpen = open === s.id;
          return (
            <div key={s.id}>
              <button className="picker-subject" aria-expanded={isOpen}
                onClick={() => { setOpen(isOpen ? null : s.id); if (!isOpen && value.subjectId !== s.id) onChange({ subjectId: s.id, topicId: null }); }}>
                <span className="picker-dot" style={{ background: s.color }} />
                <span className="grow">{s.name}</span>
                <span className="tiny muted" aria-hidden>{isOpen ? '▾' : '▸'}</span>
              </button>
              {isOpen && (
                <div role="group" aria-label={`${s.name} topics`}>
                  {many && <input className="input sm picker-find" type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a topic…" aria-label={`Find a topic in ${s.name}`} />}
                  {tree.length > 0 && !wanted && (
                    <button className="picker-topic" aria-pressed={value.subjectId === s.id && value.topicId === null} onClick={() => pick({ subjectId: s.id, topicId: null })}>
                      <em>All of {s.name}</em>
                    </button>
                  )}
                  {rows.map((t) => {
                    const mine = value.topicId !== null && (value.topicId === t.id || t.children.some((c) => c.id === value.topicId));
                    return (
                      <div key={t.id}>
                        <button className="picker-topic" aria-pressed={value.topicId === t.id} onClick={() => pick({ subjectId: s.id, topicId: t.id })} title={t.description || undefined}>
                          <span className="grow">{t.name}</span><Pip p={progress.get(t.id)} />
                        </button>
                        {(mine || wanted) && t.children.map((c) => (
                          <button key={c.id} className="picker-topic sub" aria-pressed={value.topicId === c.id} onClick={() => pick({ subjectId: s.id, topicId: c.id })}>
                            <span className="grow">{c.name}</span><Pip p={progress.get(c.id)} />
                          </button>
                        ))}
                      </div>
                    );
                  })}
                  {!tree.length && <div className="small muted picker-none">No topics yet. Add a file for {s.name} and they appear here.</div>}
                  {wanted && !rows.length && <div className="small muted picker-none">No topic has “{find.trim()}” in its name.</div>}
                </div>
              )}
            </div>
          );
        })}
        {!subjects.length && <p className="small muted picker-none">Your subjects and topics appear here.</p>}
        <AddFilesButton subjectId={value.subjectId} className="btn sm picker-add" />
      </nav>
    </aside>
  );
}
