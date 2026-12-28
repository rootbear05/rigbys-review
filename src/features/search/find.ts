// Quick search (Ctrl + K): topics, subjects, files, the text inside them, notes, and every page of the app.
import { askToQuit, canQuit } from '@/services/quit';
import { listAllTopics, listSubjects } from '@/database/repos/subjects';
import { listDocuments } from '@/database/repos/documents';
import { listNotes } from '@/database/repos/misc';
import { countCards } from '@/database/repos/cards';
import { dueReviews } from '@/database/repos/progress';
import { APPS } from '@/app/registry';
import { SETTINGS_TABS } from '@/features/settings/tabs';
import { kindIcon } from '@/features/importer/detect';
import { openImport, writeNote } from '@/features/importer/importStore';
import { searchSubject, snippet, tokenize } from '@/features/reference_library/search';
import { unfinished } from '@/features/study/places';
import { openPage } from '@/features/viewer/viewerStore';
import { openApp } from '@/stores/shellStore';
import { plural } from '@/utils';
import { metaOf, placeLabel } from '@/utils/cite';
import { spokenCuts } from '@/utils/cuts';
import { supify } from '@/utils/superscript';

export interface Hit { id: string; icon: string; color?: string; title: string; sub?: string; go: () => void }
export interface HitGroup { name: string; hits: Hit[] }

/** small letters without accents */
const flat = (s: string) => s.normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase();
/** How well a name fits what was typed; 0 = not at all. Every word that was typed has to start a word of the name. */
export function fit(name: string, typed: string): number {
  const n = flat(name), q = flat(typed).trim();
  if (!q) return 0;
  if (n === q) return 100;
  if (n.startsWith(q)) return 80;
  const words = n.split(/[^\p{L}\p{N}]+/u).filter(Boolean), want = q.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (want.length && want.every((w) => words.some((x) => x.startsWith(w)))) return 60 - Math.min(20, words.length);
  return q.length >= 3 && n.includes(q) ? 20 : 0;
}
function best<T>(list: T[], name: (x: T) => string, typed: string, most: number): T[] {
  return list.map((x) => ({ x, s: fit(name(x), typed) })).filter((r) => r.s > 0).sort((a, b) => b.s - a.s).slice(0, most).map((r) => r.x);
}

type Page = Hit & { words: string; also?: string };
/** other words people look for */
const ALSO: Record<string, string> = {
  study: 'learn lessons teach reviewer', practice: 'quiz test exam review', solvers: 'solve calculate formulas maths chemistry', pinboard: 'pinboard map mastered', library: 'documents import pdf', subjects: 'courses topics exam date', progress: 'statistics accuracy streak', timer: 'pomodoro focus stopwatch', music: 'spotify songs', calculator: 'maths', competitive: 'battle compete players', store: 'shop coins buy', rewards: 'shop coins cosmetics themes', desk: 'pins stickers pictures', companion: 'rigby cat mascot', minigames: 'games arcade play', memory: 'memory pairs game', chess: 'game', rubiks: 'cube puzzle game',
};
let solvers: Page[] = [];
/** The solvers bring a big maths library along, so they join the search once its window is open. */
export async function findSolversToo() {
  if (solvers.length) return;
  const { SOLVERS } = await import('@/features/solvers/SolversApp');
  solvers = SOLVERS.map((s) => ({ id: `sol:${s.id}`, icon: 'solvers', title: s.name, sub: 'Solver', words: `${s.name} ${s.topic} solver`, go: () => { openApp('solvers', { kit: s.kit, solver: s.id }); } }));
}

const PAGES = (): Page[] => [
  ...(canQuit() ? [{ id: 'do:quit', icon: 'close', title: 'Quit to desktop', sub: 'Close the app. It asks first.', words: 'quit to desktop exit close leave app', go: () => { void askToQuit(); } } as Page] : []),
  ...APPS.map((a) => ({ id: `app:${a.id}`, icon: a.icon, title: a.title, sub: a.description, words: `${a.title} ${a.description} ${ALSO[a.id] ?? ''}`, also: ALSO[a.id], go: () => { openApp(a.id); } })),
  ...SETTINGS_TABS.map((t) => ({ id: `set:${t.id}`, icon: t.icon, title: `Settings: ${t.label}`, sub: t.about, words: `Settings ${t.label} ${t.about}`, go: () => { openApp('settings', { tab: t.id }); } })),
  { id: 'go:flash', icon: 'cards', title: 'Flashcards', sub: 'Learn terms by heart', words: 'flashcards cards terms repeat learn by heart', go: () => { openApp('practice', { tab: 'cards' }); } },
  { id: 'go:bank', icon: 'practice', title: 'Question bank', sub: 'Every question. Edit them or write your own.', words: 'question bank questions edit write own starred removed', go: () => { openApp('practice', { tab: 'bank' }); } },
  { id: 'go:ask', icon: 'help', title: 'Answer My Question', sub: 'Ask your files something', words: 'answer my question ask files explain compare', go: () => { openApp('study', { tab: 'ask' }); } },
  { id: 'go:solve', icon: 'solvers', title: 'Let Me Solve It', sub: 'Problems with every step', words: 'let me solve it problems steps', go: () => { openApp('study', { tab: 'solve' }); } },
  { id: 'do:add', icon: 'add', title: 'Add files', sub: 'Make a reviewer from any file', words: 'add import upload files pdf slides photo reviewer new', go: () => openImport() },
  { id: 'do:write', icon: 'edit', title: 'Type or paste notes', sub: 'Make a reviewer from text', words: 'type paste text notes write reviewer', go: () => writeNote({ title: '', text: '' }) },
];

export function findAnything(typed: string): HitGroup[] {
  const q = typed.trim();
  if (!q) return suggestions();
  const subjects = listSubjects(), byId = new Map(subjects.map((s) => [s.id, s]));
  const topics = listAllTopics(), nameOf = new Map(topics.map((t) => [t.id, t.name]));
  const groups: HitGroup[] = [];
  const add = (name: string, hits: Hit[]) => { if (hits.length) groups.push({ name, hits }); };
  // "practice" means the page with that name, not the files that have the word in them
  const pages = best([...PAGES(), ...solvers], (p) => p.words, q, 8);
  const named = pages.filter((p) => fit(p.title, q) >= 80 || p.also?.split(' ').includes(flat(q))).slice(0, 3);
  add('Go to', named);
  add('Subjects', best(subjects, (s) => s.name, q, 3).map((s) => ({ id: `s${s.id}`, icon: 'subjects', color: s.color, title: s.name, sub: 'All topics', go: () => { openApp('study', { subjectId: s.id }); } })));
  add('Topics', best(topics, (t) => t.name, q, 6).map((t) => ({
    id: `t${t.id}`, icon: 'study', color: byId.get(t.subject_id)?.color, title: t.name, sub: [byId.get(t.subject_id)?.name, t.parent_id ? nameOf.get(t.parent_id) : ''].filter(Boolean).join(' › '),
    go: () => { openApp('study', { subjectId: t.subject_id, topicId: t.id, tab: 'teach' }); },
  })));
  add('Files', best(listDocuments().filter((d) => d.status !== 'duplicate'), (d) => d.name, q, 4).map((d) => ({ id: `d${d.id}`, icon: kindIcon(d.ext), title: d.name, sub: d.subject_id ? byId.get(d.subject_id)?.name : undefined, go: () => { openApp('library', { documentId: d.id }); } })));
  add('Notes', best(listNotes(), (n) => `${n.title}\n${n.body}`, q, 3).map((n) => ({ id: `n${n.id}`, icon: 'notes', title: n.title || 'Untitled', sub: n.body.replace(/\s+/g, ' ').slice(0, 80), go: () => { openApp('notes', { noteId: n.id }); } })));
  if (q.length >= 3) add('In your files', searchSubject(null, q, 5).map(({ chunk: c }) => {
    const place = placeLabel(metaOf({ meta: c.document_meta }).unit, c.page);
    return { id: `c${c.id}`, icon: 'search', title: supify(spokenCuts(snippet(c.text, q, 110))), sub: `${c.document_name}${place ? `, ${place}` : ''}`, go: () => openPage(c.document_id, c.page, tokenize(q)) };
  }));
  add('In the app', pages.filter((p) => !named.includes(p)).slice(0, 5));
  return groups;
}

/** what is offered before anything is typed */
function suggestions(): HitGroup[] {
  const now: Hit[] = [];
  const left = unfinished();
  if (left) now.push({ id: 'go:on', icon: 'study', title: `Go on with “${left.topic.name}”`, sub: `part ${left.place.part} of ${left.place.of}`, go: () => { openApp('study', { subjectId: left.topic.subject_id, topicId: left.topic.id, tab: 'teach' }); } });
  const due = dueReviews().reduce((n, r) => n + r.n, 0), cards = countCards({ due: true });
  if (due) now.push({ id: 'go:due', icon: 'repeat', title: `Repeat ${plural(due, 'question')}`, sub: 'Ready for today', go: () => { openApp('practice', { only: 'due' }); } });
  if (cards) now.push({ id: 'go:cards', icon: 'cards', title: `Repeat ${plural(cards, 'flashcard')}`, sub: 'Ready for today', go: () => { openApp('practice', { tab: 'cards' }); } });
  const pages = PAGES();
  const main = ['do:add', 'do:write', 'app:study', 'app:practice', 'app:library', 'app:notes', 'app:calculator', 'app:settings'].map((id) => pages.find((p) => p.id === id)!);
  return [...(now.length ? [{ name: 'Pick up where you left off', hits: now }] : []), { name: 'Go to', hits: main }];
}
