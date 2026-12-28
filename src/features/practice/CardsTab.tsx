// Flashcards: a round of cards (due first, then new ones), and the list to look through, correct and add to.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CardRow } from '@/types';
import type { PickerValue } from '@/components/TopicPicker';
import { Empty, Field, Progress, Stat, confirmDialog, toast } from '@/components/ui';
import { NoFiles } from '@/components/AddFiles';
import { PixelIcon } from '@/components/PixelIcon';
import { PageTag } from '@/features/viewer/PageTag';
import { canSpeak, speak, stopSpeaking, useSpeech } from '@/features/study/speak';
import { addCard, countCards, editCard, gradeCard, listCards, removeCard, resetCards, restoreCard, type CardFilter } from '@/database/repos/cards';
import { getSetting, setSetting } from '@/database/repos/settings';
import { listTopics } from '@/database/repos/subjects';
import { useDbQuery } from '@/hooks/useDb';
import { checkAchievements, everPaid, grant } from '@/services/rewards';
import { emit } from '@/services/events';
import { play } from '@/services/sound';
import { ensureStudyTracking, markActivity } from '@/stores/timerStore';
import { localDate, shuffle } from '@/utils';
import { letters, say } from '@/components/Say';
import { CutBox, shownLength } from '@/utils/cuts';
import { CutKey } from './QuestionEditor';
import { quizTitle } from './quiz';
import { topicLabel, topicsOf } from './engine';

type Side = 'front' | 'back' | 'mixed';
const ROUND = 20;
const XP = 2;

const filterOf = (pick: PickerValue): CardFilter => ({ subjectId: pick.subjectId, topicIds: pick.topicId ? topicsOf(pick).map((t) => t.id) : undefined });

export function CardsTab({ pick, onPlaying }: { pick: PickerValue; onPlaying: (on: boolean) => void }) {
  const [round, setRound] = useState<{ key: number; cards: CardRow[]; side: Side } | null>(null);
  const [editing, setEditing] = useState<CardRow | 'new' | null>(null);
  useEffect(() => { onPlaying(!!round); return () => onPlaying(false); }, [round, onPlaying]);
  const title = quizTitle(pick.subjectId, pick.topicId);

  const begin = (cards: CardRow[], side: Side) => {
    if (!cards.length) return;
    play('open');
    ensureStudyTracking(pick.subjectId ?? cards[0].subject_id, pick.topicId);
    setRound({ key: Date.now(), cards, side });
  };
  /** what is due, filled up with new cards */
  const nextRound = () => {
    const f = filterOf(pick);
    const due = shuffle(listCards({ ...f, due: true })).slice(0, ROUND);
    return [...due, ...listCards({ ...f, fresh: true }, ROUND - due.length || undefined).slice(0, ROUND - due.length)];
  };

  if (editing) return <CardEditor card={editing === 'new' ? null : editing} pick={pick} onDone={() => setEditing(null)} />;
  if (round) return <Round key={round.key} cards={round.cards} side={round.side} title={title} onEnd={() => setRound(null)} onMore={() => begin(nextRound(), round.side)} left={() => { const f = filterOf(pick); return countCards({ ...f, due: true }) + countCards({ ...f, fresh: true }); }} />;
  return <CardHome key={`${pick.subjectId}-${pick.topicId}`} pick={pick} title={title} onBegin={begin} onRound={nextRound} onEdit={setEditing} />;
}

function CardHome({ pick, title, onBegin, onRound, onEdit }: { pick: PickerValue; title: string; onBegin: (c: CardRow[], side: Side) => void; onRound: () => CardRow[]; onEdit: (c: CardRow | 'new') => void }) {
  const [side, setSide] = useState<Side>(() => getSetting<Side>('practice.cardSide', 'front'));
  const [text, setText] = useState('');
  const [removed, setRemoved] = useState(false);
  const f = useMemo(() => filterOf(pick), [pick]);
  const n = useDbQuery(() => ({ all: countCards(f), due: countCards({ ...f, due: true }), fresh: countCards({ ...f, fresh: true }), hidden: countCards({ ...f, hidden: true }) }), [f]);
  const list = useDbQuery(() => listCards({ ...f, text, hidden: removed }, 200), [f, text, removed]);
  const found = useDbQuery(() => (list.length < 200 ? list.length : countCards({ ...f, text, hidden: removed })), [list]);
  const today = localDate();
  useEffect(() => { if (removed && !n.hidden) setRemoved(false); }, [removed, n.hidden]);

  if (!n.all && !n.hidden) {
    return pick.subjectId
      ? (
        <Empty title={pick.topicId ? 'No flashcards for this topic' : 'No flashcards yet'}>
          <p className="no-files-text">Cards are made from the terms, dates and formulas in your files. You can also write your own.</p>
          <button className="btn primary" onClick={() => onEdit('new')}>Write a card</button>
        </Empty>
      )
      : <NoFiles title="No flashcards yet">Add a file and its terms, dates and formulas become flashcards.</NoFiles>;
  }
  const when = (c: CardRow) => (!c.due ? 'new' : c.due <= today ? 'due' : new Date(`${c.due}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }));

  return (
    <div className="study-scroll col">
      <div className="row between wrap">
        <h2 style={{ margin: 0 }}>{title}</h2>
        <button className="btn sm" onClick={() => onEdit('new')} disabled={!pick.subjectId} title={pick.subjectId ? undefined : 'Choose a subject first'}><PixelIcon name="add" size={14} />Write a card</button>
      </div>
      <div className="grid three">
        <Stat k="To repeat today" v={n.due} />
        <Stat k="New" v={n.fresh} />
        <Stat k="All cards" v={n.all} />
      </div>
      <div className="row wrap">
        {n.due + n.fresh > 0 && <button className="btn primary lg" onClick={() => onBegin(onRound(), side)}>{n.due ? `Review ${Math.min(ROUND, n.due + n.fresh)} cards` : `Learn ${Math.min(ROUND, n.fresh)} new cards`}</button>}
        {n.all > 0 && <button className={`btn lg ${n.due + n.fresh ? '' : 'primary'}`} onClick={() => onBegin(shuffle(listCards(f)).slice(0, 60), side)}>{n.all > 60 ? 'Shuffle 60 cards' : 'Go through all'}</button>}
        <select className="input card-side" value={side} aria-label="Which side comes first" onChange={(e) => { const s = e.target.value as Side; setSide(s); setSetting('practice.cardSide', s); }}>
          <option value="front">Term first</option><option value="back">Meaning first</option><option value="mixed">Either side first</option>
        </select>
      </div>
      {!n.due && !n.fresh && <p className="small muted" style={{ margin: 0 }}>Nothing to repeat today. Cards you know come back after 1, 3, 7, 16 days and later.</p>}

      <div className="bank-bar mt">
        <input className="input" type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Search the cards…" aria-label="Search the cards" />
        {n.hidden > 0 && <button className="btn sm" aria-pressed={removed} onClick={() => setRemoved(!removed)}>Removed ({n.hidden})</button>}
        {n.all > n.fresh && !removed && <button className="btn sm ghost" onClick={async () => { if (await confirmDialog('Start these cards again?', `All ${n.all} cards become new. Your other progress stays.`, { okLabel: 'Start again' })) resetCards(f); }}>Start again from new</button>}
      </div>
      <ul className="bank-list">
        {list.map((c) => (
          <li key={c.id} className="bank-row">
            <div className="grow">
              <div className="bank-prompt"><strong>{say(c.front)}</strong></div>
              <div className="small bank-answer">{say(c.back)}</div>
              <div className="row wrap tiny muted">{!pick.topicId && <span>{topicLabel(c.topic_id)}</span>}<PageTag documentId={c.document_id} page={c.page} /><span className={`badge ${when(c) === 'due' ? 'warn' : ''}`}>{when(c)}</span></div>
            </div>
            <div className="bank-acts">
              {removed ? <button className="btn sm" onClick={() => restoreCard(c.id)}>Bring back</button> : <>
                <button className="btn sm icon" onClick={() => onEdit(c)} aria-label={`Edit ${letters(c.front)}`} title="Edit"><PixelIcon name="edit" size={16} /></button>
                <button className="btn sm icon" aria-label={`Remove ${letters(c.front)}`} title="Remove" onClick={async () => { if (await confirmDialog('Remove this card?', c.gen_key ? 'You can bring it back later.' : 'A card you wrote yourself is deleted for good.', { okLabel: 'Remove', danger: true })) removeCard(c.id); }}><PixelIcon name="trash" size={16} /></button>
              </>}
            </div>
          </li>
        ))}
      </ul>
      {!list.length && <p className="small muted">No card contains “{text.trim()}”.</p>}
      {found > list.length && <small className="muted">The first {list.length} of {found}. Search to find a certain one.</small>}
    </div>
  );
}

function Round({ cards, side, title, onEnd, onMore, left }: { cards: CardRow[]; side: Side; title: string; onEnd: () => void; onMore: () => void; left: () => number }) {
  const [queue, setQueue] = useState(cards);
  const [flipped, setFlipped] = useState(false);
  const [forgot, setForgot] = useState<CardRow[]>([]);
  const [known, setKnown] = useState(0);
  const [paid, setPaid] = useState(0);
  const backFirst = useMemo(() => new Map(cards.map((c) => [c.id, side === 'back' || (side === 'mixed' && Math.random() < 0.5)])), [cards, side]);
  const card = queue[0];
  const reading = useSpeech((s) => s.id);
  const start = useRef(Date.now());
  useEffect(() => stopSpeaking, []);

  const flip = () => { markActivity(); play('page'); setFlipped((v) => !v); };
  const grade = (knew: boolean) => {
    if (!card) return;
    markActivity(); stopSpeaking();
    play(knew ? 'correct' : 'click');
    const before = forgot.some((c) => c.id === card.id);
    let xp = 0;
    if (!before) {
      // counted once a round; a forgotten card only comes back until it sits
      const waiting = !card.due || card.due <= localDate();
      const now = gradeCard(card.id, knew);
      if (knew) {
        setKnown((n) => n + 1);
        const source = `card:${card.id}:${now?.box ?? 0}`;
        if (waiting && !everPaid(source)) { grant(source, XP, 0, card.front.slice(0, 60), { silent: true, applyDecay: false }); xp = XP; }
      } else setForgot((l) => [...l, card]);
    }
    if (xp) setPaid(paid + xp);
    const rest = queue.slice(1);
    const next = knew ? rest : [...rest.slice(0, 3), card, ...rest.slice(3)];
    setFlipped(false);
    setQueue(next);
    if (!next.length) finish(known + (knew && !before ? 1 : 0), paid + xp);
  };
  const finish = (right: number, xp: number) => {
    const coins = Math.floor(xp / XP / 4);
    if (coins) grant('cards:round', 0, coins, 'Flashcards', { silent: true, applyDecay: false });
    const share = right / cards.length;
    emit('companion', { event: share >= 0.8 ? 'practice_end_good' : share >= 0.5 ? 'practice_end_ok' : 'practice_end_low', context: { score: Math.round(share * 100) } });
    try { checkAchievements(); } catch { /* the cards are saved either way */ }
  };

  const keys = useRef<(e: KeyboardEvent) => void>(() => undefined);
  keys.current = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('[data-dialog], .modal-backdrop') || /^(?:INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement).tagName)) return;
    if (!card) return;
    if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      if ((e.target as HTMLElement).closest('button:not(.flash)')) return;
      e.preventDefault(); flip();
    } else if (flipped && (e.key === 'ArrowRight' || e.key === '2')) { e.preventDefault(); grade(true); } else if (flipped && (e.key === 'ArrowLeft' || e.key === '1')) { e.preventDefault(); grade(false); }
  };
  useEffect(() => { const h = (e: KeyboardEvent) => keys.current(e); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, []);

  if (!card) {
    const more = left();
    return (
      <div className="study-scroll col">
        <h2 style={{ margin: 0 }}>{forgot.length ? 'Round finished!' : 'You knew them all!'}</h2>
        <div className="grid three">
          <Stat k="Known" v={`${known} of ${cards.length}`} />
          <Stat k="Come back tomorrow" v={forgot.length} />
          <Stat k="Earned" v={`${paid} XP`} sub={`${Math.max(1, Math.round((Date.now() - start.current) / 60000))} min`} />
        </div>
        <div className="row wrap">
          {more > 0 && <button className="btn primary" autoFocus onClick={onMore}>Next {Math.min(ROUND, more)} cards</button>}
          <button className={`btn ${more ? '' : 'primary'}`} onClick={onEnd}>Done</button>
        </div>
        {forgot.length > 0 && <><h3 className="mt" style={{ marginBottom: 0 }}>Look at these once more</h3><ul className="bank-list">{forgot.map((c) => <li key={c.id} className="bank-row"><div className="grow"><strong>{say(c.front)}</strong><div className="small bank-answer">{say(c.back)}</div></div></li>)}</ul></>}
      </div>
    );
  }
  const first = backFirst.get(card.id) ? card.back : card.front;
  const second = backFirst.get(card.id) ? card.front : card.back;
  const text = flipped ? second : first;
  const done = cards.length - new Set(queue.map((c) => c.id)).size;
  return (
    <div className="study-scroll col card-round">
      <div className="row between">
        <span className="pixel ellipsis">{title}</span>
        <span className="small muted nowrap">{queue.length} left</span>
        <button className="btn sm" onClick={onEnd}>Stop</button>
      </div>
      <Progress value={done / cards.length} label="Cards done" />
      <button className={`flash ${flipped ? 'flipped' : ''}`} onClick={flip} aria-label={flipped ? `Answer: ${letters(second)}. Press to turn back` : `${letters(first)}. Press to turn over`}>
        <span className="flash-side tiny">{flipped ? 'Answer' : backFirst.get(card.id) ? 'What is this?' : 'Do you know this?'}</span>
        {flipped && <span className="flash-asked small">{say(first)}</span>}
        <span key={`${card.id}-${flipped}`} className={`flash-text ${shownLength(text) > 220 ? 'long' : shownLength(text) < 40 ? 'short' : ''} ${card.kind === 'formula' && text === card.back ? 'mono' : ''}`}>{say(text)}</span>
        {!flipped && <span className="tiny muted">Press to turn over</span>}
      </button>
      <div className="flash-acts">
        {flipped
          ? <>
            <button className="btn lg" onClick={() => grade(false)}>Not yet</button>
            <button className="btn lg success" onClick={() => grade(true)}>I knew it</button>
          </>
          : <button className="btn lg primary" onClick={flip}>Show the answer</button>}
      </div>
      <div className="row between small">
        <PageTag documentId={card.document_id} page={card.page} />
        <span className="grow" />
        {canSpeak() && <button className="btn sm ghost" onClick={() => (reading === `card:${card.id}` ? stopSpeaking() : speak(`card:${card.id}`, [text]))}><PixelIcon name={reading === `card:${card.id}` ? 'pause' : 'volume'} size={14} />{reading === `card:${card.id}` ? 'Stop' : 'Listen'}</button>}
      </div>
      <p className="tiny muted quiz-keys">On a keyboard: Space turns the card, the left arrow is “Not yet”, the right arrow is “I knew it”.</p>
    </div>
  );
}

function CardEditor({ card, pick, onDone }: { card: CardRow | null; pick: PickerValue; onDone: () => void }) {
  const subjectId = card?.subject_id ?? pick.subjectId!;
  const topics = useDbQuery(() => listTopics(subjectId), [subjectId]);
  const [box] = useState(() => new CutBox());
  const [front, setFront] = useState(() => box.fold(card?.front ?? ''));
  const [back, setBack] = useState(() => box.fold(card?.back ?? ''));
  const [topic, setTopic] = useState<number | null>(card?.topic_id ?? pick.topicId);
  const input = useRef<HTMLTextAreaElement>(null);
  const save = (again: boolean) => {
    try {
      if (card) editCard(card.id, box.unfold(front), box.unfold(back)); else addCard({ subject_id: subjectId, topic_id: topic, front, back });
      toast('Card saved');
      if (again) { setFront(''); setBack(''); input.current?.focus(); } else onDone();
    } catch (e) { toast('Check the card', (e as Error).message, 'warning'); }
  };
  const ready = !!front.trim() && !!back.trim();
  return (
    <div className="study-scroll col" style={{ maxWidth: 640 }}>
      <div className="row between"><h2 style={{ margin: 0 }}>{card ? 'Edit card' : 'Write a card'}</h2><button className="btn" onClick={onDone}>Cancel</button></div>
      <CutKey box={box} />
      <Field label="Front: the term or question"><textarea ref={input} className="textarea" value={front} autoFocus onChange={(e) => setFront(e.target.value)} /></Field>
      <Field label="Back: the meaning or answer"><textarea className="textarea" value={back} onChange={(e) => setBack(e.target.value)} /></Field>
      {!card && (
        <Field label="Topic">
          <select className="input" value={topic ?? ''} onChange={(e) => setTopic(e.target.value ? Number(e.target.value) : null)}>
            <option value="">No topic</option>
            {topics.map((t) => <option key={t.id} value={t.id}>{t.parent_id ? '— ' : ''}{t.name}</option>)}
          </select>
        </Field>
      )}
      <div className="row wrap">
        <button className="btn primary" disabled={!ready} onClick={() => save(false)}>Save card</button>
        {!card && <button className="btn" disabled={!ready} onClick={() => save(true)}>Save and write another</button>}
      </div>
    </div>
  );
}
