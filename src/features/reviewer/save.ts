// Puts a reviewer into the database: file → topics → lessons, questions, flashcards and passages for search.
// Reading the same file again updates what is there: the student's answers, stars, own questions, new names and
// removed questions all stay. Quizzes without answers look for a key in the other files of the subject.
import { all, get, run, scalar, tx } from '@/database/db';
import { getDocument, replaceChunks } from '@/database/repos/documents';
import { recomputeAllMastery } from '@/database/repos/progress';
import { getTopic } from '@/database/repos/subjects';
import type { DocMeta, DocumentRow, LessonItem, LessonSection, Question, Topic } from '@/types';
import { nowIso, parseJson } from '@/utils';
import { citeLabel, metaOf } from '@/utils/cite';
import { each, linkCuts } from '@/utils/cuts';
import { READER } from '@/features/importer/types';
import type { Built, BuiltTopic } from './build';
import { keyOf, makeLexicon } from './language';
import { fromAnswers, type Made } from './questions';
import { useKeys, type Given, type KeySet, type OpenSet } from './quiz';
import { openQuestions } from './waiting';

export { openQuestions };

export interface FileInfo {
  /** the real path of a file in the student's folder, or "import:<hash>/<name>" for an added file */
  path: string;
  name: string;
  ext: string;
  size: number;
  mtime: number;
  hash: string;
  label: string;
  original?: string;
  from?: string;
}
export interface Answered { quiz: string; from: string; n: number; documentId: number; topicId: number | null }
export interface Saved {
  documentId: number;
  subjectId: number;
  title: string;
  /** main topics in order */
  topicIds: number[];
  topics: number;
  lessons: number;
  questions: number;
  cards: number;
  formulas: number;
  /** quizzes that found their answers in another file just now */
  answered: Answered[];
  /** questions that still wait for an answer key */
  waiting: number;
  /** answers in this file that belong to a quiz in another file */
  keys: number;
  warnings: string[];
}

/** 53-bit hash: short, and as good as unique inside one file */
export function shortHash(s: string): string {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

const topicsOf = (docId: number): Topic[] => all<{ id: number }>('SELECT id FROM topics WHERE source_document_id = ?', [docId]).map((r) => getTopic(r.id)!);
/** something of the student's own hangs on this topic */
function hasOwnWork(topicId: number): boolean {
  return (scalar<number>('SELECT COUNT(*) FROM questions WHERE topic_id = ? AND (gen_key IS NULL OR edited = 1)', [topicId]) ?? 0) > 0
    || (scalar<number>("SELECT COUNT(*) FROM lessons WHERE topic_id = ? AND origin = 'user'", [topicId]) ?? 0) > 0
    || (scalar<number>('SELECT COUNT(*) FROM cards WHERE topic_id = ? AND (document_id IS NULL OR edited = 1)', [topicId]) ?? 0) > 0;
}
/** topics a file no longer has: gone, unless the student added something to them */
function dropTopics(list: Topic[]) {
  const subsFirst = [...list].sort((a, b) => Number(b.parent_id !== null) - Number(a.parent_id !== null));
  for (const t of subsFirst) {
    const kids = scalar<number>('SELECT COUNT(*) FROM topics WHERE parent_id = ?', [t.id]) ?? 0;
    if (kids || hasOwnWork(t.id)) run('UPDATE topics SET source_document_id = NULL, source_key = NULL WHERE id = ?', [t.id]);
    else run('DELETE FROM topics WHERE id = ?', [t.id]);
  }
}

/** every topic of the reviewer with a key of its own: two topics may have the same name */
function keysOf(built: Built): Map<BuiltTopic, string> {
  const used = new Map<string, number>(), out = new Map<BuiltTopic, string>();
  for (const t of built.topics.flatMap((m) => [m, ...m.subs])) {
    const n = (used.get(t.key) ?? 0) + 1;
    used.set(t.key, n);
    out.set(t, n > 1 ? `${t.key}#${n}` : t.key);
  }
  return out;
}

/** A topic that got another name or place (the next chapters arrived, or the file was changed) is recognised by its questions and cards:
 *  so the student's progress, the time studied and an open lesson stay with it. */
function sameTopics(before: Topic[], keys: Map<BuiltTopic, string>): Map<BuiltTopic, Topic> {
  const now = new Set(keys.values()), then = new Set(before.map((t) => t.source_key));
  const lost = before.filter((t) => !now.has(t.source_key ?? '')), fresh = [...keys].filter(([, k]) => !then.has(k)).map(([t]) => t);
  const out = new Map<BuiltTopic, Topic>();
  if (!lost.length || !fresh.length) return out;
  const had = new Map(lost.map((t) => [t, new Set([
    ...all<{ fact: string }>('SELECT DISTINCT fact FROM questions WHERE topic_id = ? AND gen_key IS NOT NULL AND fact IS NOT NULL', [t.id]).map((r) => r.fact),
    ...all<{ gen_key: string }>('SELECT gen_key FROM cards WHERE topic_id = ? AND gen_key IS NOT NULL', [t.id]).map((r) => r.gen_key),
  ])]));
  const pairs = fresh.flatMap((t) => {
    const has = new Set([...t.questions.map((q) => shortHash(q.fact)), ...t.cards.map((c) => shortHash(c.key))]);
    return lost.map((o) => {
      const own = had.get(o)!, both = [...has].filter((x) => own.has(x)).length;
      const alike = own.size && has.size ? both / Math.min(own.size, has.size) : 0;
      // (a topic that only holds others has no questions: there the name decides)
      const named = keyOf(o.extras.auto?.name ?? o.name) === keyOf(t.name) && (!own.size || !has.size);
      return { t, o, both: named ? 0.5 : both, good: named || alike >= 0.5 };
    });
  }).filter((x) => x.good && x.both > 0).sort((a, b) => b.both - a.both);
  const taken = new Set<Topic>();
  for (const { t, o } of pairs) if (!out.has(t) && !taken.has(o)) { out.set(t, o); taken.add(o); }
  return out;
}

/** page numbers and pictures get the id of the saved file */
function linkItems(sections: LessonSection[], docId: number, name: string, unit: string): LessonSection[] {
  const link = (it: LessonItem): LessonItem => ({
    ...it,
    ...(it.citation ? { citation: { ...it.citation, documentId: docId, documentName: name, unit } } : {}),
    ...(it.src ? { src: it.src.replace(/^doc:\d*#/, `doc:${docId}#`) } : {}),
  });
  return sections.map((s) => ({ ...s, items: s.items.map(link) }));
}

function writeQuestion(q: Made, key: string, at: { id?: number; subjectId: number; topicId: number | null; docId: number; name: string; unit: string }) {
  const label = citeLabel(at.name, at.unit, q.u);
  if (at.id) {
    run(
      `UPDATE questions SET subject_id=?, topic_id=?, type=?, difficulty=?, prompt=?, data=?, explanation=?, solution=?, formula=?, source_page=?, source_label=?, fact=? WHERE id=?`,
      [at.subjectId, at.topicId, q.type, q.difficulty, q.prompt, JSON.stringify(q.data), q.explanation, JSON.stringify(q.solution), q.formula, q.u, label, shortHash(q.fact), at.id],
    );
    return;
  }
  run(
    `INSERT INTO questions(subject_id, topic_id, type, difficulty, prompt, data, explanation, solution, formula, source_document_id, source_page, source_label, origin, gen_key, fact, created_at)
     VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'reference', ?, ?, ?)`,
    [at.subjectId, at.topicId, q.type, q.difficulty, q.prompt, JSON.stringify(q.data), q.explanation, JSON.stringify(q.solution), q.formula, at.docId, q.u, label, key, shortHash(q.fact), nowIso()],
  );
}

export function saveReviewer(input: { built: Built; pages: number; chars: number; file: FileInfo; subjectId: number; documentId?: number; /** only the beginning of the file so far */ reading?: DocMeta['reading'] }): Saved {
  const { file, subjectId } = input;
  let { built } = input;
  return tx(() => {
    const unit = input.pages > 1 ? built.unitName : '';
    const now = nowIso();
    const cur = input.documentId ? getDocument(input.documentId) : get<DocumentRow>('SELECT * FROM documents WHERE path = ?', [file.path]);
    const meta: DocMeta = { unit, label: file.label, reader: READER, ...(input.reading ? { reading: input.reading } : {}), ...(built.warnings.length ? { warnings: built.warnings } : {}), ...(file.original ? { original: file.original } : metaOf(cur).original ? { original: metaOf(cur).original } : {}), ...(file.from ? { from: file.from } : {}), ...(built.open.length ? { open: built.open } : {}), ...(built.keys.length ? { keys: built.keys } : {}) };
    const values = [subjectId, file.path, file.name, file.ext, file.size, file.mtime, file.hash, input.pages, input.chars, built.title, JSON.stringify(meta), now];
    let docId: number;
    if (cur) {
      docId = cur.id;
      run("UPDATE documents SET subject_id=?, path=?, name=?, ext=?, size=?, mtime=?, hash=?, page_count=?, char_count=?, title=?, meta=?, indexed_at=?, status='indexed', error=NULL, duplicate_of=NULL WHERE id=?", [...values, docId]);
    } else {
      docId = run("INSERT INTO documents(subject_id, path, name, ext, size, mtime, hash, page_count, char_count, title, meta, indexed_at, status, imported_at) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'indexed', ?)", [...values, now]).lastId;
    }

    // symbols that are shown as they are printed know their file from now on
    built = each(built, (s) => linkCuts(s, docId));
    if (built.open !== input.built.open || built.keys !== input.built.keys) run('UPDATE documents SET meta = ? WHERE id = ?', [JSON.stringify({ ...meta, ...(built.open.length ? { open: built.open } : {}), ...(built.keys.length ? { keys: built.keys } : {}) }), docId]);

    // ---------- topics ----------
    const before = topicsOf(docId);
    const old = new Map(before.map((t) => [t.source_key ?? '', t]));
    const keys = keysOf(built), same = sameTopics(before, keys);
    const kept = new Set<number>();
    const saved: { id: number; t: BuiltTopic; key: string; parent: number | null; was?: Topic }[] = [];
    const put = (t: BuiltTopic, over: BuiltTopic | null, parent: number | null, order: number): number => {
      const key = keys.get(t)!;
      const was = old.get(key) ?? same.get(t);
      const auto = { name: t.name.slice(0, 160), description: t.about, parent: over ? keys.get(over)! : null };
      const extras = JSON.stringify({ ...(t.formulas.length ? { formulas: t.formulas } : {}), ...(t.generators.length ? { generators: t.generators } : {}), auto });
      let id: number;
      if (was) {
        id = was.id;
        // a name or description the student changed stays
        const name = was.extras.auto && was.name !== was.extras.auto.name ? was.name : auto.name;
        const about = was.extras.auto && was.description !== was.extras.auto.description ? was.description : auto.description;
        const maker = was.generator !== (was.extras.generators?.[0] ?? null) ? was.generator : t.generators[0] ?? null;
        run('UPDATE topics SET subject_id=?, name=?, description=?, objectives=?, keywords=?, generator=?, extras=?, source_key=? WHERE id=?',
          [subjectId, name, about, JSON.stringify(t.objectives), JSON.stringify(t.keywords), maker, extras, key, id]);
      } else {
        id = run('INSERT INTO topics(subject_id, parent_id, name, description, objectives, keywords, generator, sort_order, created_at, source_document_id, source_key, extras) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [subjectId, parent, auto.name, t.about, JSON.stringify(t.objectives), JSON.stringify(t.keywords), t.generators[0] ?? null, order, now, docId, key, extras]).lastId;
      }
      kept.add(id);
      saved.push({ id, t, key: t.key, parent, was });
      t.subs.forEach((s, i) => { const sub = put(s, t, id, i); run('UPDATE topics SET sort_order=? WHERE id=?', [i, sub]); });
      return id;
    };
    const tops = built.topics.map((t, i) => put(t, null, null, 100000 + i));
    const gone = before.filter((t) => !kept.has(t.id));
    placeUnder(saved, before, gone, subjectId);
    placeTopics(subjectId, tops, before.filter((t) => t.parent_id === null).map((t) => t.id));

    run('DELETE FROM document_topics WHERE document_id = ? AND manual = 0', [docId]);
    for (const { id } of saved) run('INSERT OR IGNORE INTO document_topics(document_id, topic_id, manual) VALUES(?, ?, 0)', [docId, id]);

    // ---------- lessons ----------
    let lessons = 0;
    run('DELETE FROM lessons WHERE source_document_id = ?', [docId]);
    for (const { id, t } of saved) {
      if (!t.sections.length) continue;
      lessons++;
      run("INSERT INTO lessons(topic_id, title, sections, origin, source_document_id, created_at) VALUES(?, ?, ?, 'reference', ?, ?)", [id, t.name, JSON.stringify(linkItems(t.sections, docId, file.name, unit)), docId, now]);
    }

    // ---------- questions ----------
    const rows = new Map(all<{ id: number; gen_key: string; edited: number }>("SELECT id, gen_key, edited FROM questions WHERE source_document_id = ? AND gen_key IS NOT NULL AND gen_key NOT LIKE 'k:%'", [docId]).map((r) => [r.gen_key, r]));
    const seen = new Map<string, number>();
    let questions = 0;
    for (const { id, t } of saved) for (const q of t.questions) {
      const n = (seen.get(q.key) ?? 0) + 1;
      seen.set(q.key, n);
      const key = shortHash(n > 1 ? `${q.key}#${n}` : q.key);
      const was = rows.get(key);
      rows.delete(key);
      questions++;
      if (was?.edited) run('UPDATE questions SET subject_id=?, topic_id=? WHERE id=?', [subjectId, id, was.id]);
      else writeQuestion(q, key, { id: was?.id, subjectId, topicId: id, docId, name: file.name, unit });
    }
    // a question the student already answered or starred stays while the file still says the same thing
    const facts = new Map(saved.flatMap(({ id, t }) => t.questions.map((q) => [shortHash(q.fact), id] as const)));
    const terms = new Map(saved.flatMap(({ id, t }) => t.cards.map((c) => [keyOf(c.front), id] as const)));
    for (const r of [...rows.values()]) {
      const own = get<{ fact: string | null; type: string; data: string; flagged: number; tried: number }>('SELECT fact, type, data, flagged, EXISTS(SELECT 1 FROM attempts a WHERE a.question_id = q.id) AS tried FROM questions q WHERE id = ?', [r.id])!;
      // a starred "match the terms" question stays while all of its terms are still there
      const left = own.flagged && own.type === 'matching' ? parseJson<{ left?: string[] }>(own.data, {}).left ?? [] : [];
      const home = own.fact && facts.has(own.fact) ? facts.get(own.fact) : left.length && left.every((x) => terms.has(keyOf(x))) ? terms.get(keyOf(left[0])) : undefined;
      if (home && (own.flagged || own.tried || r.edited)) { run('UPDATE questions SET subject_id=?, topic_id=? WHERE id=?', [subjectId, home, r.id]); rows.delete(r.gen_key); questions++; }
    }
    letGo([...rows.values()]);
    // what an older version of the app made from this file: only starred questions stay, as the student's own
    if (cur && !metaOf(cur).label) letGo(all("SELECT id, flagged AS edited FROM questions WHERE source_document_id = ? AND origin = 'reference' AND gen_key IS NULL", [docId]));

    // ---------- flashcards ----------
    const deck = new Map(all<{ id: number; gen_key: string; edited: number }>('SELECT id, gen_key, edited FROM cards WHERE document_id = ? AND gen_key IS NOT NULL', [docId]).map((r) => [r.gen_key, r]));
    let cards = 0;
    const dealt = new Set<string>();
    for (const { id, t } of saved) for (const c of t.cards) {
      const key = shortHash(c.key);
      if (dealt.has(key)) continue;
      dealt.add(key);
      cards++;
      const was = deck.get(key);
      deck.delete(key);
      if (was) run(`UPDATE cards SET subject_id=?, topic_id=?, page=?${was.edited ? '' : ', kind=?, front=?, back=?'} WHERE id=?`, was.edited ? [subjectId, id, c.u, was.id] : [subjectId, id, c.u, c.kind, c.front, c.back, was.id]);
      else run('INSERT INTO cards(subject_id, topic_id, document_id, kind, front, back, page, gen_key, created_at) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)', [subjectId, id, docId, c.kind, c.front, c.back, c.u, key, now]);
    }
    for (const c of deck.values()) if (c.edited) run('UPDATE cards SET document_id = NULL, gen_key = NULL WHERE id = ?', [c.id]); else run('DELETE FROM cards WHERE id = ?', [c.id]);

    // topics the file no longer has. Only now: what hangs on a topic is deleted with it, and by now its questions and cards are where they belong
    if (gone.length) {
      run(`UPDATE attempts SET topic_id = COALESCE((SELECT q.topic_id FROM questions q WHERE q.id = attempts.question_id), topic_id) WHERE topic_id IN (${gone.map((t) => t.id).join(',')})`);
      dropTopics(gone);
      recomputeAllMastery();
    }

    // ---------- passages ----------
    replaceChunks(docId, saved.flatMap(({ id, t }) => t.passages.map((p) => ({ page: unit === '' ? null : p.u, section: p.section || t.name, text: p.text, topic_id: id }))));

    const answered = completeQuizzes(subjectId);
    return {
      documentId: docId, subjectId, title: built.title, topicIds: tops, topics: saved.length, lessons, cards,
      questions: questions + answered.filter((a) => a.documentId === docId).reduce((n, a) => n + a.n, 0),
      formulas: saved.reduce((n, x) => n + x.t.formulas.length, 0), answered, waiting: openQuestions(docId), keys: built.keys.reduce((n, k) => n + k.entries.length, 0), warnings: built.warnings,
    };
  });
}

/** Questions the file no longer gives: gone, unless the student changed them (then they are the student's own). */
function letGo(rows: { id: number; edited: number }[]) {
  for (const r of rows) {
    if (r.edited) run("UPDATE questions SET gen_key = NULL, origin = 'user' WHERE id = ?", [r.id]);
    else run('DELETE FROM questions WHERE id = ?', [r.id]);
  }
}

/** Every topic stands where the file has it, unless the student put it somewhere else. */
function placeUnder(saved: { id: number; t: BuiltTopic; parent: number | null; was?: Topic }[], before: Topic[], gone: Topic[], subjectId: number) {
  const keyOfId = new Map(before.map((t) => [t.id, t.source_key]));
  const moved = (was: Topic): boolean => {
    const auto = was.extras.auto?.parent;
    // (made by an older version, which did not write down where it stood)
    if (auto === undefined) return was.parent_id !== null && !keyOfId.has(was.parent_id);
    return was.parent_id === null ? auto !== null : keyOfId.get(was.parent_id) !== auto;
  };
  const own = saved.filter((x) => x.was && moved(x.was) && !x.t.subs.length && !gone.some((g) => g.id === x.was!.parent_id));
  for (const x of saved) if (x.was && x.was.parent_id !== x.parent && !own.includes(x)) run('UPDATE topics SET parent_id = ? WHERE id = ?', [x.parent, x.id]);
  // two levels are all there is
  for (const x of own) if (x.was!.parent_id !== null && (scalar<number>('SELECT COUNT(*) FROM topics WHERE id = ? AND parent_id IS NULL', [x.was!.parent_id]) ?? 0) === 0) run('UPDATE topics SET parent_id = ? WHERE id = ?', [x.parent, x.id]);
  run('UPDATE topics SET parent_id = (SELECT p.parent_id FROM topics p WHERE p.id = topics.parent_id) WHERE subject_id = ? AND parent_id IN (SELECT id FROM topics WHERE parent_id IS NOT NULL)', [subjectId]);
}

/** new topics of a file stand together: where the file's topics already were, or at the end */
function placeTopics(subjectId: number, mine: number[], were: number[]) {
  const order = all<{ id: number }>('SELECT id FROM topics WHERE subject_id = ? AND parent_id IS NULL ORDER BY sort_order, id', [subjectId]).map((r) => r.id);
  const rest = order.filter((id) => !mine.includes(id));
  const first = order.find((id) => were.includes(id));
  const at = first === undefined ? rest.length : order.slice(0, order.indexOf(first)).filter((id) => !mine.includes(id)).length;
  [...rest.slice(0, at), ...mine.filter((id) => order.includes(id)), ...rest.slice(at)].forEach((id, i) => run('UPDATE topics SET sort_order=? WHERE id=?', [i, id]));
}

// ---------- quizzes and answer keys in different files ----------
/** Looks through all files of a subject for quizzes without answers and answer keys without a quiz. */
export function completeQuizzes(subjectId: number): Answered[] {
  const docs = all<DocumentRow>("SELECT * FROM documents WHERE subject_id = ? AND status = 'indexed' AND (meta LIKE '%\"open\":%' OR meta LIKE '%\"keys\":%') ORDER BY id", [subjectId]).map((d) => ({ d, meta: metaOf(d) }));
  const homeOf = new Map<OpenSet, { d: DocumentRow; meta: DocMeta; topic: string }>();
  const open = docs.flatMap(({ d, meta }) => (meta.open ?? []).map((o) => { const set: OpenSet = { title: o.title, items: o.items }; homeOf.set(set, { d, meta, topic: o.topic }); return set; }));
  if (!open.length) return [];
  const keyHome = new Map<KeySet, DocumentRow>();
  const keys = docs.flatMap(({ d, meta }) => (meta.keys ?? []).map((k) => { keyHome.set(k, d); return k; }));
  const found: { set: OpenSet; q: Given; key: KeySet }[] = [];
  // the same quiz may be there twice: a key can serve more than one
  let left = open;
  for (let round = 0; round < 3 && left.length && keys.length; round++) {
    const r = useKeys(left, keys);
    if (!r.given.length) break;
    // `left` holds new objects for sets that were answered in part; only untouched ones go again
    found.push(...r.given);
    const done = new Set(r.given.map((g) => g.set));
    left = left.filter((o) => !done.has(o));
  }

  const news: Answered[] = [];
  for (const { d, meta } of docs) {
    if (!meta.open?.length) continue;
    const mine = found.filter((g) => homeOf.get(g.set)!.d.id === d.id);
    const rows = new Map(all<{ id: number; gen_key: string; edited: number }>("SELECT id, gen_key, edited FROM questions WHERE source_document_id = ? AND gen_key LIKE 'k:%'", [d.id]).map((r) => [r.gen_key, r]));
    const sets = [...new Set(mine.map((g) => g.set))];
    for (const set of sets) {
      const of = mine.filter((g) => g.set === set);
      const from = keyHome.get(of[0].key)!;
      const topicId = scalar<number>('SELECT id FROM topics WHERE source_document_id = ? AND source_key = ?', [d.id, homeOf.get(set)!.topic]) ?? scalar<number>('SELECT id FROM topics WHERE source_document_id = ? ORDER BY parent_id IS NULL, id LIMIT 1', [d.id]) ?? null;
      const made = fromAnswers(of.map((g) => g.q), { title: d.title ?? d.name, lex: makeLexicon(of.map((g) => g.q.prompt)), fil: false, keyFrom: from.name });
      let fresh = 0;
      for (const q of made) {
        const key = `k:${shortHash(q.key)}`;
        const was = rows.get(key);
        rows.delete(key);
        if (!was) fresh++;
        if (!was?.edited) writeQuestion(q, key, { id: was?.id, subjectId, topicId, docId: d.id, name: d.name, unit: meta.unit ?? '' });
      }
      if (fresh) news.push({ quiz: set.title.split(' › ')[0], from: from.name, n: fresh, documentId: d.id, topicId });
    }
    letGo([...rows.values()]);
    showAnswers(d.id, mine.map((g) => ({ q: g.q, from: keyHome.get(g.key)!.name })));
  }
  return news;
}

/** The lesson page that lists the questions of a quiz gets its answers (or loses them, when the key was removed). */
function showAnswers(docId: number, given: { q: Given; from: string }[]) {
  for (const l of all<{ id: number; sections: string }>("SELECT id, sections FROM lessons WHERE source_document_id = ? AND sections LIKE '%\"tag\":\"open\"%'", [docId])) {
    const sections = parseJson<LessonSection[]>(l.sections, []);
    for (const s of sections) for (const it of s.items) {
      if (it.tag !== 'open' || !it.steps) continue;
      const lines = it.steps.map((step, i) => {
        const k = keyOf(step);
        const g = given.find((x) => x.q.type !== 'matching' && k.startsWith(keyOf(x.q.asked ?? x.q.prompt).slice(0, 90)));
        return g ? { from: g.from, text: [`${i + 1}. ${answerText(g.q)}`, ...(g.q.steps ?? []).map((x) => `   ${x}`), ...(g.q.explanation ? [`   ${g.q.explanation}`] : [])].join('\n') } : null;
      }).filter((x) => x !== null);
      if (lines.length) { it.more = lines.map((x) => x.text).join('\n'); it.note = `The answers come from ${[...new Set(lines.map((x) => x.from))].join(' and ')}. Try the questions first.`; } else { delete it.more; delete it.note; }
    }
    run('UPDATE lessons SET sections = ? WHERE id = ?', [JSON.stringify(sections), l.id]);
  }
}
const answerText = (g: Given): string => {
  if (Array.isArray(g.answer)) return g.answer.join('; ');
  if (typeof g.answer === 'boolean') return g.answer ? 'True' : `False${g.correction ? ` (${g.correction})` : ''}`;
  if (g.type === 'multiple_choice' && g.choices) return g.choices[Number(g.answer)] ?? '';
  return g.number ? `${g.number.answer.split('|')[0]}${g.number.unit ? ` ${g.number.unit}` : ''}` : String(g.answer ?? '').split('|')[0];
};

// ---------- moving and removing ----------
/** Removes a file with everything made from it. What the student added or changed stays. Returns where the copy of the original is. */
export function removeReviewer(docId: number): { original?: string } {
  return tx(() => {
    const d = getDocument(docId);
    if (!d) return {};
    dropFromFile(docId);
    run("UPDATE documents SET status = 'pending', duplicate_of = NULL, mtime = 0 WHERE duplicate_of = ?", [docId]);
    run('DELETE FROM documents WHERE id = ?', [docId]);
    if (d.subject_id) completeQuizzes(d.subject_id);
    return { original: metaOf(d).original };
  });
}
/** A subject goes with all of its files. Returns where the copies of the originals are. */
export function removeSubject(subjectId: number): string[] {
  return tx(() => {
    const out = all<{ id: number }>('SELECT id FROM documents WHERE subject_id = ?', [subjectId]).flatMap(({ id }) => removeReviewer(id).original ?? []);
    run('DELETE FROM subjects WHERE id = ?', [subjectId]);
    return out;
  });
}
function dropFromFile(docId: number) {
  letGo(all('SELECT id, edited FROM questions WHERE source_document_id = ? AND gen_key IS NOT NULL', [docId]));
  run('UPDATE cards SET document_id = NULL, gen_key = NULL WHERE document_id = ? AND edited = 1', [docId]);
  run('DELETE FROM cards WHERE document_id = ?', [docId]);
  run('DELETE FROM lessons WHERE source_document_id = ?', [docId]);
  dropTopics(topicsOf(docId));
}

/** The file belongs to another subject: its topics, questions, cards and results go with it. */
export function moveReviewer(docId: number, subjectId: number) {
  tx(() => {
    const d = getDocument(docId);
    if (!d || d.subject_id === subjectId) return;
    const from = d.subject_id;
    const topics = topicsOf(docId);
    const ids = new Set(topics.map((t) => t.id));
    const last = scalar<number>('SELECT COALESCE(MAX(sort_order), -1) FROM topics WHERE subject_id = ? AND parent_id IS NULL', [subjectId]) ?? -1;
    run('UPDATE documents SET subject_id = ? WHERE id = ?', [subjectId, docId]);
    topics.filter((t) => t.parent_id === null || !ids.has(t.parent_id)).sort((a, b) => a.sort_order - b.sort_order).forEach((t, i) => run('UPDATE topics SET parent_id = NULL, sort_order = ? WHERE id = ?', [last + 1 + i, t.id]));
    // topics the student put under the file's topics move along
    const family = new Set([...ids, ...all<{ id: number }>(`SELECT id FROM topics WHERE parent_id IN (${[...ids, -1].join(',')})`).map((r) => r.id)]);
    for (const id of family) {
      run('UPDATE topics SET subject_id = ? WHERE id = ?', [subjectId, id]);
      for (const t of ['questions', 'cards', 'attempts']) run(`UPDATE ${t} SET subject_id = ? WHERE topic_id = ?`, [subjectId, id]);
      run('UPDATE study_sessions SET subject_id = ? WHERE topic_id = ?', [subjectId, id]);
    }
    run('UPDATE questions SET subject_id = ? WHERE source_document_id = ?', [subjectId, docId]);
    if (from) completeQuizzes(from);
    completeQuizzes(subjectId);
  });
}

/** A file got a new name: the page tags follow. */
export function renameFile(docId: number, name: string) {
  tx(() => {
    const d = getDocument(docId);
    const clean = name.trim();
    if (!d || !clean) return;
    run('UPDATE documents SET name = ? WHERE id = ?', [clean, docId]);
    const unit = metaOf(d).unit;
    for (const q of all<Pick<Question, 'id' | 'source_page'>>('SELECT id, source_page FROM questions WHERE source_document_id = ?', [docId])) run('UPDATE questions SET source_label = ? WHERE id = ?', [citeLabel(clean, unit, q.source_page), q.id]);
    for (const l of all<{ id: number; sections: string }>('SELECT id, sections FROM lessons WHERE source_document_id = ?', [docId])) run('UPDATE lessons SET sections = ? WHERE id = ?', [JSON.stringify(linkItems(parseJson(l.sections, []), docId, clean, unit ?? 'page')), l.id]);
  });
}
