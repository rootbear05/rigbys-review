// Flashcard Memory: find the pairs. The terms and meanings come from the flashcards and questions of the student's files.
import { useEffect, useRef, useState } from 'react';
import type { AppProps } from '@/app/registry';
import { all } from '@/database/db';
import { parseJson, shuffle } from '@/utils';
import { addMinigameRecord, memoryBests } from '@/database/repos/misc';
import { listSubjects } from '@/database/repos/subjects';
import { play } from '@/services/sound';
import { checkAchievements } from '@/services/rewards';
import { AddFilesButton } from '@/components/AddFiles';
import { PixelIcon, ICON_NAMES } from '@/components/PixelIcon';
import { useDbQuery } from '@/hooks/useDb';
import { letters, say } from '@/components/Say';
import { shownLength } from '@/utils/cuts';
import './memory.css';

interface Card { id: number; pair: number; text: string; kind: 'term' | 'def' | 'icon' }
interface Pair { a: string; b: string }

const SIZES = [4, 6, 8, 10];
const LONGEST = { term: 40, def: 110 };

/** short terms with short meanings: flashcards first, then questions that ask for a term */
export function memoryPairs(subjectId: number | null, n: number): Pair[] {
  const of = subjectId ? 'AND subject_id = ?' : '', params = subjectId ? [subjectId] : [];
  const cards = all<{ front: string; back: string }>(`SELECT front, back FROM cards WHERE hidden = 0 AND length(front) <= 300 AND length(back) <= 900 ${of} ORDER BY RANDOM() LIMIT 400`, params);
  const asked = cards.length >= n * 2 ? [] : all<{ prompt: string; data: string }>(`SELECT prompt, data FROM questions WHERE type = 'identification' AND hidden = 0 ${of} ORDER BY RANDOM() LIMIT 120`, params);
  const found: Pair[] = [
    ...cards.map((c) => ({ a: c.front, b: c.back })),
    ...asked.map((q) => ({ a: String(parseJson<{ answer?: string }>(q.data, {}).answer ?? ''), b: q.prompt.replace(/^Identify the term:\s*/i, '') })),
  ];
  const out: Pair[] = [], seen = new Set<string>();
  for (const { a, b } of found) {
    const ka = a.trim().toLowerCase(), kb = b.trim().toLowerCase();
    // two cards with the same text would fit each other's partner
    if (!ka || !kb || ka === kb || shownLength(a) > LONGEST.term || shownLength(b) > LONGEST.def || seen.has(ka) || seen.has(kb)) continue;
    seen.add(ka); seen.add(kb);
    out.push({ a, b });
    if (out.length >= n) break;
  }
  return out;
}

function deal(subjectId: number | null, size: number): Card[] {
  const pairs = memoryPairs(subjectId, size);
  const cards: Card[] = pairs.length >= 4
    ? pairs.flatMap((p, i): Card[] => [{ id: i * 2, pair: i, text: p.a, kind: 'term' }, { id: i * 2 + 1, pair: i, text: p.b, kind: 'def' }])
    : shuffle(ICON_NAMES.filter((x) => !['close', 'start'].includes(x))).slice(0, size).flatMap((name, i): Card[] => [{ id: i * 2, pair: i, text: name, kind: 'icon' }, { id: i * 2 + 1, pair: i, text: name, kind: 'icon' }]);
  return shuffle(cards);
}

export default function MemoryMatch(_: AppProps) {
  const subjects = useDbQuery(() => listSubjects(), []);
  const [subjectId, setSubjectId] = useState<number | null>(null);
  const [size, setSize] = useState(6);
  const [cards, setCards] = useState<Card[]>(() => deal(null, 6));
  const [open, setOpen] = useState<number[]>([]);
  const [matched, setMatched] = useState<Set<number>>(new Set());
  const [moves, setMoves] = useState(0);
  const [fresh, setFresh] = useState(false);
  const start = useRef<number | null>(null);
  const bests = useDbQuery(() => memoryBests(), []);
  const pairs = cards.length / 2;
  const best = bests.get(pairs);
  const done = matched.size > 0 && matched.size === pairs;
  const icons = cards[0]?.kind === 'icon';

  const reset = (sid = subjectId, sz = size) => { setCards(deal(sid, sz)); setOpen([]); setMatched(new Set()); setMoves(0); setFresh(false); start.current = null; };

  useEffect(() => {
    if (open.length !== 2) return;
    const [a, b] = open.map((id) => cards.find((c) => c.id === id)!);
    const t = setTimeout(() => {
      if (a.pair === b.pair) { setMatched((m) => new Set(m).add(a.pair)); play('correct'); }
      setOpen([]);
    }, a.pair === b.pair ? 300 : icons ? 900 : 1600);
    return () => clearTimeout(t);
  }, [open, cards, icons]);

  useEffect(() => {
    if (!done || start.current === null) return;
    const ms = Date.now() - start.current;
    start.current = null;
    setFresh(best !== undefined && moves < best);
    addMinigameRecord('memory', 'moves', moves, { pairs, ms });
    play('levelup');
    try { checkAchievements(); } catch { /* the game goes on without it */ }
  }, [done]); // eslint-disable-line react-hooks/exhaustive-deps

  const flip = (c: Card) => {
    if (open.length >= 2 || open.includes(c.id) || matched.has(c.pair)) return;
    start.current ??= Date.now();
    play('flip');
    setOpen([...open, c.id]);
    if (open.length === 1) setMoves((m) => m + 1);
  };

  return (
    <div className="col memory">
      <div className="row wrap">
        {subjects.length > 1 && (
          <select className="input" style={{ width: 170 }} value={subjectId ?? ''} onChange={(e) => { const v = e.target.value ? Number(e.target.value) : null; setSubjectId(v); reset(v); }} aria-label="Subject">
            <option value="">All subjects</option>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        )}
        <select className="input" style={{ width: 110 }} value={size} onChange={(e) => { const v = Number(e.target.value); setSize(v); reset(subjectId, v); }} aria-label="How many pairs">
          {SIZES.map((n) => <option key={n} value={n}>{n} pairs</option>)}
        </select>
        <span className="hud small grow">Moves {moves}{best !== undefined ? ` · best ${best}` : ''}</span>
        <button className="btn sm" onClick={() => reset()}>New game</button>
      </div>
      {icons && !done && (
        <div className="row wrap small muted"><span>{subjects.length ? 'There are not enough short terms here yet, so this round uses pictures.' : 'With your own files, the cards are terms and their meanings.'}</span>{!subjects.length && <AddFilesButton className="btn sm" />}</div>
      )}
      {done && <div className="feedback ok row wrap" role="status"><strong className="pixel grow">{fresh ? `New best! All pairs in ${moves} moves` : `All pairs found in ${moves} moves`}</strong><button className="btn sm primary" autoFocus onClick={() => reset()}>Play again</button></div>}
      <div className="memory-grid" data-many={cards.length > 16 || undefined} data-icons={icons || undefined}>
        {cards.map((c, i) => {
          const got = matched.has(c.pair), up = got || open.includes(c.id);
          return (
            <button key={c.id} onClick={() => flip(c)} aria-label={up ? (got ? `${letters(c.text)}, found` : letters(c.text)) : `Card ${i + 1}, face down`} className={`memory-card ${c.kind}${up ? ' up' : ''}${got ? ' got' : ''}`}>
              {!up ? <PixelIcon name="sparkle" size={28} /> : c.kind === 'icon' ? <PixelIcon name={c.text} size={40} /> : <span>{say(c.text)}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
