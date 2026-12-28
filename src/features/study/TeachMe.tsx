// Teach Me: a lesson part by part. Rigby tells what each part is about, marks what matters, and the lesson opens
// again where it was left.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { LessonSection, Topic } from '@/types';
import type { PickerValue } from '@/components/TopicPicker';
import { Empty, toast } from '@/components/ui';
import { PixelIcon } from '@/components/PixelIcon';
import { AddFilesButton } from '@/components/AddFiles';
import { say as printed } from '@/components/Say';
import { CompanionScene } from '@/features/companion/Companion';
import { CompanionSprite } from '@/features/companion/CompanionSprite';
import { problemMakers } from '@/features/solvers/problems';
import { openPage } from '@/features/viewer/viewerStore';
import { getSubject, getTopic, topicCounts, topicFamilyIds, topicTree } from '@/database/repos/subjects';
import { markLessonCompleted, topicProgressMap } from '@/database/repos/progress';
import { checkAchievements, everPaid, grant } from '@/services/rewards';
import { play } from '@/services/sound';
import { XP_RULES } from '@/config/rewards';
import { useCompanion } from '@/stores/companionStore';
import { useSettings } from '@/stores/settingsStore';
import { markActivity } from '@/stores/timerStore';
import { openApp } from '@/stores/shellStore';
import { useDbQuery } from '@/hooks/useDb';
import { plural } from '@/utils';
import { supItem } from '@/utils/superscript';
import { buildLesson, lessonStamp, narrationFor, type BuiltLesson } from './lessonBuilder';
import { keyPoints, lessonKeyTerms, pointLine, sectionTips, termsRegExp } from './lessonCoach';
import { CoachCtx, Item, type Coach } from './LessonItems';
import { forgetPlace, placeOf, rememberPlace } from './places';
import { canSpeak, speak, spokenText, stopSpeaking, useSpeech } from './speak';
import { printReviewer } from './print';

/** the topic after this one, going through subtopics too */
function topicAfter(t: Topic): Topic | null {
  const order = topicTree(t.subject_id).flatMap((m) => [m as Topic, ...m.children]);
  return order[order.findIndex((x) => x.id === t.id) + 1] ?? null;
}
/** which subtopic a part of a main topic's lesson is about */
function subOf(s: LessonSection, lesson: BuiltLesson): Topic | null {
  const own = /^(\d+):/.exec(s.id);
  if (own) return lesson.subs.find((t) => t.id === Number(own[1])) ?? null;
  const n = /^c(\d+)$/.exec(s.id);
  if (!n) return null;
  return lesson.subs.find((t) => t.name === s.title) ?? (lesson.sections.filter((x) => /^c\d+$/.test(x.id)).length === lesson.subs.length ? lesson.subs[Number(n[1]) - 1] ?? null : null);
}

/** Shown for one topic; give it `key={topicId}`. */
export function TeachMe({ topicId, onPick }: { topicId: number; onPick: (v: PickerValue) => void }) {
  const stamp = useDbQuery(() => lessonStamp(topicId), [topicId]);
  const lesson = useMemo(() => buildLesson(topicId), [topicId, stamp]); // eslint-disable-line react-hooks/exhaustive-deps
  const [started] = useState(() => { const p = placeOf(topicId); return Math.max(0, p && lesson ? lesson.sections.findIndex((s) => s.id === p.section) : 0); });
  const [idx, setIdx] = useState(started);
  const [resumed, setResumed] = useState(started > 0);
  const [finished, setFinished] = useState(false);
  const say = useCompanion((s) => s.say);
  const react = useCompanion((s) => s.react);
  const progress = useDbQuery(() => topicProgressMap().get(topicId), [topicId]);
  const scroll = useRef<HTMLDivElement>(null);
  const chips = useRef<HTMLDivElement>(null);
  const count = lesson?.sections.length ?? 0;
  const at = Math.min(idx, Math.max(0, count - 1));
  const sec = lesson?.sections[at];

  useEffect(() => {
    // a new topic: the old lesson's narration no longer applies
    useCompanion.getState().forget(['lesson', 'lesson_start', 'lesson-points']);
    if (started > 0) say({ expression: 'happy', text: `Welcome back! We stopped at part ${started + 1}${sec ? `, "${sec.title}"` : ''}. Ready when you are.` }, 'lesson_start');
    else if (lesson) react('lesson_start', { topic: lesson.title });
    return stopSpeaking;
  }, [topicId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Rigby's coaching for the open part: key terms, the most important lines, and tips
  const highlights = useSettings((s) => s.settings.dialogue.lessonHighlights);
  const updateSettings = useSettings((s) => s.update);
  const name = useSettings((s) => s.settings.companion.name);
  const terms = useMemo(() => (lesson ? lessonKeyTerms(lesson.sections.map((x) => ({ ...x, items: x.items.map(supItem) })), lesson.topic.keywords) : []), [lesson]);
  const termRe = useMemo(() => termsRegExp(terms), [terms]);
  const shown = useMemo(() => (sec ? { ...sec, items: sec.items.map(supItem) } : null), [sec]);
  const points = useMemo(() => (shown ? keyPoints(shown, terms) : []), [shown, terms]);
  const tips = useMemo(() => (shown ? sectionTips(shown, highlights ? terms : []) : []), [shown, terms, highlights]);
  const [tipIdx, setTipIdx] = useState(0);
  useEffect(() => { setTipIdx(Math.floor(Math.random() * 100)); }, [at]);
  const spoken = useCompanion((s) => s.current?.text);
  const flash = useMemo(() => points.find((p, i) => pointLine(p, i, points.length) === spoken)?.text ?? null, [points, spoken]);
  const oneFile = lesson?.files.length === 1;
  const subjectId = lesson?.topic.subject_id ?? null;
  const coach = useMemo<Coach>(() => ({ on: highlights, re: termRe, keys: new Set(points.map((p) => p.text)), flash, oneFile, subjectId }), [highlights, termRe, points, flash, oneFile, subjectId]);
  useEffect(() => { if (flash) scroll.current?.querySelector('.key-line.flash')?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, [flash]);

  // on a phone only a few of the numbers fit: keep the one you are at in view
  useEffect(() => { const box = chips.current, on = box?.querySelector<HTMLElement>('[aria-pressed="true"]'); if (box && on) box.scrollLeft = on.offsetLeft - box.offsetLeft - (box.clientWidth - on.offsetWidth) / 2; }, [at, lesson]);
  const visited = useRef(new Set<string>());
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; if (sec) visited.current.add(sec.id); return; }
    scroll.current?.scrollTo({ top: 0 });
    stopSpeaking();
    if (!sec) return;
    rememberPlace({ topicId, section: sec.id, part: at + 1, of: count });
    // only the part you are on is worth talking about
    useCompanion.getState().forget(['lesson', 'lesson_start', 'lesson-points', 'tip']);
    say({ expression: sec.id.startsWith('example') ? 'thinking' : sec.id.startsWith('summary') ? 'happy' : 'studying', text: narrationFor(sec) }, 'lesson');
    // the first time a part opens, Rigby points out that he marked its important lines
    if (!visited.current.has(sec.id) && points.length && highlights) {
      say({ expression: 'excited', text: points.length === 1
        ? 'Psst! I underlined the most important line here. Press "What\'s important?" below if you want me to read it with you.'
        : `Psst! I underlined ${points.length} important lines in this part. Press "What's important?" below and I'll walk you through them.` }, 'lesson');
    }
    visited.current.add(sec.id);
  }, [at]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = (i: number) => {
    if (i < 0 || i >= count || i === at) return;
    markActivity(); play('page');
    setResumed(false); setFinished(false);
    setIdx(i);
  };
  // the arrow keys turn the page
  const turn = useRef(go);
  turn.current = go;
  const here = useRef(at);
  here.current = at;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || e.defaultPrevented) return;
      const el = e.target as HTMLElement;
      if (/^(?:INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable || el.closest('.lesson-table, .picker') || document.querySelector('[data-dialog], .modal-backdrop')) return;
      e.preventDefault();
      turn.current(here.current + (e.key === 'ArrowRight' ? 1 : -1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const reading = useSpeech((s) => s.id);
  if (!lesson) return <Empty title="This topic is no longer there">Pick another one from the list.</Empty>;
  const speechId = `${topicId}:${sec?.id}`;

  const walkPoints = () => {
    if (!points.length) return;
    play('click');
    if (!highlights) updateSettings({ dialogue: { lessonHighlights: true } });
    const c = useCompanion.getState();
    c.forget(['lesson', 'lesson_start', 'lesson-points', 'section-intro', 'section-hello', 'tip']);
    c.say([
      ...points.map((p, i) => ({ expression: (i === 0 ? 'excited' : 'thinking') as 'excited' | 'thinking', text: pointLine(p, i, points.length) })),
      { expression: 'encouraging', text: points.length > 1 ? 'That\'s the good stuff! If you can explain each of those in your own words, you\'ve got this section.' : 'If you can explain that in your own words, you\'ve got this section!' },
    ], 'lesson-points');
  };

  const finish = () => {
    markLessonCompleted(topicId);
    forgetPlace(topicId);
    // a lesson pays once: finishing it again (or pressing the button twice) is review, not new rewards
    const source = `lesson:${topicId}`;
    const r = everPaid(source) ? null : grant(source, XP_RULES.lessonComplete.xp, XP_RULES.lessonComplete.coins, lesson.title, { applyDecay: false });
    react('lesson_end');
    if (r) toast('Lesson complete', `+${r.xp} XP, +${r.coins} coins`, 'reward');
    else { play('click'); toast('Lesson reviewed', 'You already earned this lesson’s rewards. Reviewing still counts toward your study time.'); }
    try { checkAchievements(); } catch { /* the lesson is finished either way */ }
    setFinished(true);
    setTimeout(() => scroll.current?.querySelector('.lesson-next')?.scrollIntoView({ block: 'end', behavior: 'smooth' }), 30);
  };

  const subject = getSubject(lesson.topic.subject_id);
  const parent = lesson.topic.parent_id ? getTopic(lesson.topic.parent_id) : undefined;
  const sub = sec ? subOf(sec, lesson) : null;
  // the list of what is inside is shown as buttons that open each part
  const inside = sec?.id === 'overview' && lesson.subs.length ? sec.items.find((it) => it.kind === 'list' && !!it.steps?.length && it.steps.every((s) => lesson.subs.some((t) => t.name === s))) : undefined;

  return (
    <div className="col lesson-view">
      <div className="study-hero">
        <div className="grow">
          {parent && <button className="lesson-up" onClick={() => onPick({ subjectId: lesson.topic.subject_id, topicId: parent.id })}>{parent.name}</button>}
          <h2>{lesson.title}</h2>
          <div className="small muted">
            {lesson.source === 'own' ? 'Your own lesson' : oneFile
              ? <>From <button className="link" onClick={() => openPage(lesson.files[0].id)} title="Look inside the file">{lesson.files[0].name}</button></>
              : lesson.files.length ? `From ${lesson.files.length} of your files` : subject?.name}
            {progress && <> · mastery {Math.round(progress.mastery * 100)}%{progress.lessons_completed > 0 ? ` · read ${progress.lessons_completed}×` : ''}</>}
          </div>
        </div>
        <div className="row lesson-actions">
          {sec && canSpeak() && (
            <button className="btn sm" aria-pressed={reading === speechId} title="Read this part out loud"
              onClick={() => { if (reading === speechId) stopSpeaking(); else { play('click'); speak(speechId, spokenText(sec)); } }}>
              <PixelIcon name={reading === speechId ? 'pause' : 'volume'} size={14} /><span className="lesson-action">{reading === speechId ? 'Stop' : 'Listen'}</span>
            </button>
          )}
          <button className="btn sm" title="Print this reviewer or save it as a PDF" onClick={() => { play('click'); void printReviewer([lesson.topic.id]); }}><PixelIcon name="print" size={14} /><span className="lesson-action">Print</span></button>
          {count > 0 && <span className="badge">{at + 1} / {count}</span>}
        </div>
      </div>
      <div className="study-scroll" ref={scroll}>
        <CompanionScene height={200} />
        {resumed && <div className="lesson-resumed small">You stopped here last time. <button className="link" onClick={() => go(0)}>Start from the beginning</button></div>}
        {sec ? (
          <CoachCtx.Provider value={coach}>
            <div className="lesson-section" key={sec.id}>
              <h3>{sec.title}</h3>
              {sec.items.map((it, i) => it !== inside && <Item key={i} it={it} />)}
              {sub && <button className="btn" onClick={() => onPick({ subjectId: sub.subject_id, topicId: sub.id })}>Open the full lesson ▸</button>}
              {sec.id === 'overview' && lesson.subs.length > 0 && (
                <div className="lesson-item">
                  <div className="lesson-label">{inside?.title || 'In this topic'}</div>
                  <div className="row wrap">{lesson.subs.map((t) => <button key={t.id} className="chip" onClick={() => onPick({ subjectId: t.subject_id, topicId: t.id })}>{t.name}</button>)}</div>
                </div>
              )}
            </div>
            <aside className="rigby-corner" aria-label={`${name}'s tip`}>
              <span className="rc-face" aria-hidden><CompanionSprite expression="happy" size={58} /></span>
              <div className="rc-body">
                <div className="rc-label pixel">{name}’s tip</div>
                {tips.length > 0 && <p className="rc-tip">{printed(tips[tipIdx % tips.length])}</p>}
                <div className="rc-actions">
                  <button className="btn sm primary" onClick={walkPoints} disabled={!points.length}
                    title={points.length ? `${name} reads the important lines with you` : 'No marked lines in this part'}>
                    ★ What’s important?{points.length ? ` (${points.length})` : ''}
                  </button>
                  {tips.length > 1 && <button className="btn sm" onClick={() => { play('click'); setTipIdx((i) => i + 1); }}>Another tip</button>}
                  <button className="btn sm ghost" aria-pressed={highlights} onClick={() => updateSettings({ dialogue: { lessonHighlights: !highlights } })}
                    title="Mark key terms and important lines in the lesson">
                    {highlights ? 'Highlights on' : 'Highlights off'}
                  </button>
                </div>
                {highlights && (terms.length > 0 || points.length > 0) && (
                  <div className="rc-legend tiny muted">
                    {terms.length > 0 && <span><mark className="key-term">word</mark> key term</span>}
                    {points.length > 0 && <span><span className="key-line">line</span> important</span>}
                  </div>
                )}
              </div>
            </aside>
            {finished && <NextSteps topic={lesson.topic} onPick={onPick} again={() => go(0)} />}
          </CoachCtx.Provider>
        ) : (
          <Empty title="No lesson here yet">
            <p className="no-files-text">Nothing in your files is about “{lesson.title}” yet. Add a file that covers it, or write questions of your own in Practice.</p>
            <AddFilesButton subjectId={lesson.topic.subject_id} />
          </Empty>
        )}
      </div>
      {count > 0 && (
        <div className="lesson-foot">
          <button className="btn" disabled={at === 0} onClick={() => go(at - 1)}>◂ Back</button>
          <div className="lesson-chips" role="group" aria-label="Parts of the lesson" ref={chips}>
            {lesson.sections.map((s, i) => <button key={s.id} className="chip" aria-pressed={i === at} onClick={() => go(i)} title={s.title} aria-label={`Part ${i + 1}: ${s.title}`}>{i + 1}</button>)}
          </div>
          {at < count - 1
            ? <button className="btn primary" onClick={() => go(at + 1)}>Next ▸</button>
            : <button className="btn success" onClick={finish} disabled={finished}>Finish ✓</button>}
        </div>
      )}
    </div>
  );
}

function NextSteps({ topic, onPick, again }: { topic: Topic; onPick: (v: PickerValue) => void; again: () => void }) {
  const counts = topicCounts(topic.subject_id);
  const family = topicFamilyIds(topic.id);
  const sum = (k: 'questions' | 'cards') => family.reduce((n, id) => n + (counts.get(id)?.[k] ?? 0), 0);
  const questions = sum('questions'), cards = sum('cards');
  const problems = questions ? 0 : problemMakers([topic]).length;
  const next = topicAfter(topic);
  const at = { subjectId: topic.subject_id, topicId: topic.id };
  return (
    <div className="card lesson-next">
      <div className="card-header">What next?</div>
      <div className="row wrap">
        {(questions > 0 || problems > 0) && <button className="btn primary" onClick={() => openApp('practice', at)}><PixelIcon name="practice" size={16} />Practice{questions ? ` (${plural(questions, 'question')})` : ' with new problems'}</button>}
        {cards > 0 && <button className="btn" onClick={() => openApp('practice', { ...at, tab: 'cards' })}><PixelIcon name="star" size={16} />Flashcards ({cards})</button>}
        {next && <button className="btn" onClick={() => onPick({ subjectId: next.subject_id, topicId: next.id })}>Next lesson: {next.name} ▸</button>}
        <button className="btn ghost" onClick={again}>Read it again</button>
      </div>
    </div>
  );
}
