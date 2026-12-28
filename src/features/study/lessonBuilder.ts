// What "Teach Me" shows for a topic: the lesson the student wrote, the one made from a file, or, for a topic without
// either, an outline from the best passages of the subject's files. Problems with new numbers are added at the end and
// marked, because they are not from the files.
import type { Citation, LessonItem, LessonSection, Topic } from '@/types';
import { scalar } from '@/database/db';
import { getTopic, listTopics, topicFamilyIds } from '@/database/repos/subjects';
import { documentsForTopics, getDocument } from '@/database/repos/documents';
import { listCards } from '@/database/repos/cards';
import { listLessons } from '@/database/repos/misc';
import { searchDocuments, searchSubject, type SearchHit } from '@/features/reference_library/search';
import { problemMakers } from '@/features/solvers/problems';
import { metaOf } from '@/utils/cite';
import { clipText } from '@/utils/cuts';

export interface BuiltLesson {
  topic: Topic;
  title: string;
  sections: LessonSection[];
  /** own: written by the student · file: made from their files · outline: put together from the best passages */
  source: 'own' | 'file' | 'outline';
  /** the files it comes from */
  files: { id: number; name: string }[];
  /** the subtopics of a main topic */
  subs: Topic[];
}

const RANK = { user: 0, reference: 1, builtin: 2 } as const;
const citeOf = (h: SearchHit): Citation => ({ documentId: h.chunk.document_id, documentName: h.chunk.document_name, page: h.chunk.page, section: h.chunk.section, unit: metaOf({ meta: h.chunk.document_meta }).unit });

/** changes when the lesson has to be put together again */
export function lessonStamp(topicId: number): string {
  return scalar<string>(
    `SELECT (SELECT t.name || t.description || t.objectives || t.keywords || COALESCE(t.generator, '') || length(t.extras) FROM topics t WHERE t.id = ?)
       || '|' || COALESCE((SELECT group_concat(l.id || ':' || length(l.sections)) FROM lessons l WHERE l.topic_id = ? OR l.topic_id IN (SELECT id FROM topics WHERE parent_id = ?)), '')
       || '|' || (SELECT COUNT(*) FROM topics WHERE parent_id = ?)`, [topicId, topicId, topicId, topicId]) ?? '';
}

/** the lessons of a topic, one after the other; section ids stay unique */
function sectionsOf(topicId: number): { sections: LessonSection[]; own: boolean; files: number[] } {
  const list = listLessons(topicId).sort((a, b) => RANK[a.origin] - RANK[b.origin]);
  return {
    sections: list.flatMap((l, i) => l.sections.map((s) => (i ? { ...s, id: `${s.id}~${l.id}` } : s))),
    own: list[0]?.origin === 'user',
    files: list.flatMap((l) => l.source_document_id ?? []),
  };
}

export function buildLesson(topicId: number): BuiltLesson | null {
  const topic = getTopic(topicId);
  if (!topic) return null;
  const subs = topic.parent_id === null ? listTopics(topic.subject_id).filter((t) => t.parent_id === topic.id) : [];
  const base = { topic, title: topic.name, subs };
  const fileList = (ids: number[]) => [...new Set(ids)].flatMap((id) => { const d = getDocument(id); return d ? [{ id, name: d.name }] : []; });

  const made = sectionsOf(topicId);
  if (made.sections.length) return { ...base, sections: withExamples(made.sections, topic, subs), source: made.own ? 'own' : 'file', files: fileList(made.files) };

  // a main topic the student made for topics that do have lessons
  const parts = subs.map((t) => ({ t, ...sectionsOf(t.id) })).filter((x) => x.sections.length);
  if (parts.length) {
    return {
      ...base, source: 'file', files: fileList(parts.flatMap((p) => p.files)),
      sections: [...intro(topic, subs), ...parts.flatMap((p) => p.sections.map((s) => ({ ...s, id: `${p.t.id}:${s.id}`, title: `${p.t.name}: ${s.title}` })))],
    };
  }
  return outlineOf(topic, base, fileList);
}

function intro(topic: Topic, subs: Topic[]): LessonSection[] {
  const items: LessonItem[] = [];
  if (topic.description) items.push({ kind: 'text', text: topic.description });
  if (topic.objectives.length) items.push({ kind: 'steps', title: 'By the end you should be able to', text: '', steps: topic.objectives });
  if (subs.length) items.push({ kind: 'list', title: 'In this topic', text: '', steps: subs.map((t) => t.name) });
  return items.length ? [{ id: 'overview', title: 'What this topic covers', items }] : [];
}

/** a topic without a lesson: what the student's files say about it */
function outlineOf(topic: Topic, base: Pick<BuiltLesson, 'topic' | 'title' | 'subs'>, fileList: (ids: number[]) => BuiltLesson['files']): BuiltLesson {
  const family = topicFamilyIds(topic.id);
  const sections = intro(topic, base.subs);
  const cards = listCards({ topicIds: family }).filter((c) => c.kind === 'term').slice(0, 14);
  if (cards.length) sections.push({ id: 'terms', title: 'Key terms', items: cards.map((c) => ({ kind: 'definition' as const, title: c.front, text: c.back, ...(c.document_id ? { citation: { documentId: c.document_id, documentName: getDocument(c.document_id)?.name ?? '', page: c.page } } : {}) })) });
  const query = `${topic.name} ${topic.keywords.join(' ')}`;
  const linked = documentsForTopics(family).map((d) => d.id);
  const hits = linked.length ? searchDocuments(linked, query, 5) : searchSubject(topic.subject_id, query, 5);
  if (hits.length) sections.push({ id: 'passages', title: 'From your files', items: hits.map((h) => ({ kind: 'text' as const, ...(h.chunk.section ? { title: h.chunk.section } : {}), text: h.chunk.text.trim(), citation: citeOf(h) })) });
  return { ...base, sections: withExamples(sections, topic, base.subs), source: 'outline', files: fileList(hits.map((h) => h.chunk.document_id)) };
}

/** one worked problem per method (two at most), the same ones for a whole day */
function withExamples(sections: LessonSection[], topic: Topic, subs: Topic[]): LessonSection[] {
  if (subs.length || !sections.length) return sections;
  const makers = problemMakers([topic]);
  if (!makers.length) return sections;
  const day = new Date();
  const seed = topic.id * 31 + day.getDate() + day.getMonth() * 32;
  const chosen = makers.length > 2 ? [makers[seed % makers.length], makers[(seed + 1) % makers.length]] : makers;
  const items: LessonItem[] = [];
  chosen.forEach((m, i) => {
    let q = null;
    try { q = m.make('medium', seed + i) ?? m.make('easy', seed + i); } catch { /* this one has no example today */ }
    if (!q) return;
    if (chosen.length > 1) items.push({ kind: 'heading', text: m.name });
    items.push({ kind: 'example', title: 'Problem', text: q.prompt, supplementary: true, steps: q.solution, ...(q.formula ? { note: q.formula } : {}) });
    if (q.common_mistakes) items.push({ kind: 'note', title: 'Watch out', text: q.common_mistakes });
  });
  if (!items.length) return sections;
  const example: LessonSection = { id: 'example', title: 'Worked example', items };
  const end = sections.findIndex((s) => s.id === 'summary');
  return end > 0 ? [...sections.slice(0, end), example, ...sections.slice(end)] : [...sections, example];
}

/** the first thing worth saying about a part of the lesson */
function opening(s: LessonSection): string {
  for (const it of s.items) {
    if (it.kind === 'figure' || it.kind === 'table' || it.kind === 'code' || it.kind === 'heading' || it.kind === 'note' || it.kind === 'formula' || it.tag) continue;
    const first = it.steps?.length ? it.steps[0].trim() : '';
    const t = it.kind === 'definition' ? `${it.title}: ${it.text}` : it.text || (it.title && first ? `${it.title}: ${first}` : first);
    if (t.trim().length > 12) return t.trim();
  }
  return '';
}

/** what the companion says when a part of the lesson opens */
export function narrationFor(s: LessonSection): string {
  const line = opening(s);
  switch (s.id.split('~')[0]) {
    case 'overview': return `Let's look at what this topic is about. ${clipText(line, 140)}`.trim();
    case 'terms': return `Here are the key terms. Start with ${clipText(line, 130)}`;
    case 'passages': return 'These passages come straight from your files. Click a page tag to see the page itself.';
    case 'example': return 'Let\'s work through a problem. Try it on paper first, then open the solution and compare.';
    case 'summary': return 'Quick recap before you practice!';
    case 'formulas': return 'All the important formulas of this lesson in one place. Say what each letter means before you try to remember it.';
    default: {
      if (/^tasks\d/.test(s.id)) return 'These problems come from your book. Try one on paper before you look back at the lesson!';
      const title = s.title.replace(/^.*?: /, '').replace(/[.:]+$/, '');
      return line ? `${title}. ${clipText(line, 150)}` : `${title}.`;
    }
  }
}
