// A reviewer on paper: lessons, key terms, practice questions and an answer key as one plain page that can be printed,
// saved as a PDF, or kept as a web page. Built from what is in the app; nothing is sent anywhere.
import type { CardRow, LessonItem, LessonSection, MatchingData, Question, Topic } from '@/types';
import { getSubject, getTopic, listTopics, topicFamilyIds } from '@/database/repos/subjects';
import { listCards } from '@/database/repos/cards';
import { listQuestions } from '@/database/repos/questions';
import { expectedText } from '@/features/practice/evaluate';
import { rng, shuffle } from '@/utils';
import { supItem, supQuestion } from '@/utils/superscript';
import { hasCut, splitCuts, withCuts, type Cut } from '@/utils/cuts';
import { buildLesson } from './lessonBuilder';
import type { PrintJob } from './print';
import { pointOf } from './lessonCoach';

export interface PrintParts { lessons: boolean; terms: boolean; questions: number; answers: boolean; pictures: boolean }
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** a symbol that is shown as it is printed: the caller fills in what it looks like */
const CUT = (c: Cut) => `<img class="cut" data-cut="${esc(JSON.stringify(c))}" alt="${esc(c.guess)}">`;
const line_ = (s: string) => (hasCut(s) ? splitCuts(s).map((p) => (typeof p === 'string' ? esc(p) : CUT(p))).join('') : esc(s));
const text = (s: string) => line_(s.trim()).replace(/\n/g, '<br>');
/** "Label: the rest" with the label in bold */
const point = (s: string) => {
  let bold = '';
  const rest = withCuts(s.trim(), (t) => { const m = /^([^:.!?=\n]{2,60}):\s+(\S[\s\S]*)$/.exec(t); if (!m || m[1].split(/\s+/).length > 8 || /[\u{F0000}-\u{10FFFF}]/u.test(m[1])) return t; bold = m[1]; return m[2]; });
  return bold ? `<b>${esc(bold)}:</b> ${text(rest)}` : text(rest);
};

/** a picture stands in the text as its src; the caller fills in what it looks like */
export const PICTURE = (src: string) => `<img data-src="${esc(src)}" alt="">`;

export function itemHtml(raw: LessonItem, o: { pictures: boolean; answers: boolean }): string {
  const it = supItem(raw);
  const title = it.title ? `<h5>${text(it.title)}</h5>` : '';
  switch (it.kind) {
    case 'heading': return `<h4>${text(it.text)}</h4>`;
    case 'definition': return `<p class="def"><b>${text(it.title ?? '')}</b> ${it.title ? '– ' : ''}${text(it.text)}</p>`;
    case 'formula': {
      if (!hasCut(it.text)) return `${title}<p class="formula">${text(it.text)}</p>`;
      const [f, ...rest] = it.text.split('\n');
      return `<div class="keep">${title}<p class="formula printed">${text(f)}${it.note ? ` <span class="no">(${esc(it.note)})</span>` : ''}</p>${rest.length ? `<p>${text(rest.join('\n'))}</p>` : ''}</div>`;
    }
    case 'code': return `${title}<pre>${esc(it.text)}</pre>`;
    case 'note': return /^(?:practice|pagsasanay)$/i.test(it.title ?? '') ? '' : `<p class="note"><b>${text(it.title ?? '')}:</b> ${text(it.text)}</p>`;
    case 'figure': return o.pictures && it.src ? `<figure>${PICTURE(it.src)}<figcaption>${text(it.text)}</figcaption></figure>` : '';
    case 'table': {
      const rows = it.rows ?? [];
      return `${title}<table>${rows.map((r, i) => `<tr>${r.map((c) => (it.head && !i ? `<th>${text(c)}</th>` : `<td>${text(c)}</td>`)).join('')}</tr>`).join('')}</table>`;
    }
    case 'list': return it.tag === 'notes' ? `<div class="small">${(it.steps ?? []).map((s) => `<p>${text(s)}</p>`).join('')}</div>` : `${title}<ul>${(it.steps ?? []).map(pointOf).map((p) => `<li${p.depth ? ` class="d${Math.min(3, p.depth)}"` : ''}>${point(p.text)}</li>`).join('')}</ul>`;
    case 'example': return `<div class="keep"><p class="q"><b>${text(it.title ?? 'Example')}:</b> ${text(it.text)}</p>${it.steps?.length && o.answers ? `<ol>${it.steps.map((s) => `<li>${point(s)}</li>`).join('')}</ol>` : ''}</div>`;
    case 'steps': case 'summary':
      return `${title}<ol>${(it.steps ?? []).map((s) => `<li>${it.tag === 'open' || it.more ? text(s) : point(s)}</li>`).join('')}</ol>${it.more && o.answers ? `<p class="small"><b>Answers</b><br>${text(it.more)}</p>` : ''}`;
    default: return `${title}${it.text ? `<p>${text(it.text)}</p>` : ''}${it.more && o.answers ? `<p class="small">${text(it.more)}</p>` : ''}`;
  }
}

function lessonHtml(t: Topic, level: 2 | 3, o: PrintParts): string {
  const lesson = buildLesson(t.id);
  if (!lesson) return '';
  // the points of the subtopics follow in full, so a main topic only gets its introduction
  const parts = lesson.subs.length ? lesson.sections.filter((s) => s.id === 'overview') : lesson.sections.filter((s) => s.id !== 'example' && !(o.terms && (s.id === 'terms' || s.id === 'formulas')));
  const body = parts.map((s: LessonSection) => `<section>${s.title && s.title !== t.name ? `<h${level + 1}>${text(s.title)}</h${level + 1}>` : ''}${s.items.map((it) => itemHtml(it, o)).join('')}</section>`).join('');
  return `<h${level}>${text(t.name)}</h${level}>${body}`;
}

const line = '<span class="line"></span>';
function questionHtml(raw: Question, n: number): { ask: string; key: string } {
  const q = supQuestion(raw);
  const d = q.data ?? {};
  let more = '', key = expectedText(raw);
  switch (q.type) {
    case 'multiple_choice': more = `<ol type="a">${(d.choices as string[]).map((c) => `<li>${text(c)}</li>`).join('')}</ol>`; key = `${String.fromCharCode(97 + d.answer)}) ${key}`; break;
    case 'true_false': more = '<p class="fill">True &nbsp;/&nbsp; False</p>'; break;
    case 'modified_true_false': more = `<p class="fill">True &nbsp;/&nbsp; False. If it is false, what should “${text(d.underlined)}” be? ${line}</p>`; break;
    case 'enumeration': more = `<ol class="fill">${Array.from({ length: Math.min(12, d.minRequired ?? d.answers.length) }, () => `<li>${line}</li>`).join('')}</ol>`; break;
    case 'matching': {
      const m = d as MatchingData;
      const order = shuffle(m.right.map((_, i) => i), rng(raw.id > 0 ? raw.id : n));
      const letter = (i: number) => String.fromCharCode(65 + order.indexOf(i));
      more = `<table class="match">${m.left.map((l, i) => `<tr><td>____ ${i + 1}. ${text(l)}</td><td>${order[i] === undefined ? '' : `${String.fromCharCode(65 + i)}. ${text(m.right[order[i]])}`}</td></tr>`).join('')}${order.slice(m.left.length).map((r, i) => `<tr><td></td><td>${String.fromCharCode(65 + m.left.length + i)}. ${text(m.right[r])}</td></tr>`).join('')}</table>`;
      key = m.left.map((_, i) => `${i + 1}-${letter(m.pairs[i])}`).join(', ');
      break;
    }
    case 'fill_blank': break;
    case 'short_answer': more = `<p class="fill">${line}<br>${line}<br>${line}</p>`; break;
    default: more = `<p class="fill">Answer: ${line}</p>`;
  }
  const steps = q.type === 'problem_solving' && q.solution.length ? `<br><span class="small">${q.solution.map((s) => text(s)).join('<br>')}</span>` : '';
  return {
    ask: `<li class="keep"><p>${text(q.prompt.replace(/_{3,}/g, '________'))}</p>${more}</li>`,
    key: `<li><b>${text(key)}</b>${q.explanation && q.type !== 'matching' ? `<br><span class="small">${text(q.explanation)}</span>` : ''}${steps}</li>`,
  };
}

const TERM_GROUPS: [CardRow['kind'][], string][] = [[['term', 'card'], 'Key terms'], [['date'], 'Dates'], [['formula'], 'Formulas']];

/** everything that goes on the page, as plain HTML; pictures still have to be filled in */
export function sheetHtml(job: PrintJob, o: PrintParts, on = new Date()): string {
  const subject = getSubject(job.subjectId);
  const topics = job.topicIds.flatMap((id) => getTopic(id) ?? []);
  const out = [`<header><h1>${text(job.title)}</h1><p class="small">${[subject && subject.name !== job.title ? text(subject.name) : '', esc(on.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }))].filter(Boolean).join(' · ')}</p></header>`];
  const all = listTopics(job.subjectId);
  if (o.lessons) for (const t of topics) { out.push(lessonHtml(t, 2, o)); if (t.parent_id === null) all.filter((c) => c.parent_id === t.id).forEach((c) => out.push(lessonHtml(c, 3, o))); }
  const ids = [...new Set(topics.flatMap((t) => topicFamilyIds(t.id)))];
  if (o.terms) {
    const cards = listCards({ subjectId: job.subjectId, topicIds: ids });
    for (const [kinds, name] of TERM_GROUPS) {
      const own = cards.filter((c) => kinds.includes(c.kind));
      if (own.length) out.push(`<h2>${name}</h2><dl>${own.map((c) => `<dt>${text(c.front.replace(/^Formula: /, ''))}</dt><dd>${text(c.back)}</dd>`).join('')}</dl>`);
    }
  }
  if (o.questions > 0) {
    const asked = pickQuestions(listQuestions({ subjectId: job.subjectId, topicIds: ids }), o.questions);
    const made = asked.map((q, i) => questionHtml(q, i + 1));
    if (made.length) out.push(`<h2>Practice questions</h2><ol class="asks">${made.map((m) => m.ask).join('')}</ol>`);
    if (made.length && o.answers) out.push(`<h2 class="new-page">Answer key</h2><ol class="key">${made.map((m) => m.key).join('')}</ol>`);
  }
  return out.join('\n');
}

/** a mix from all topics and kinds, never two about the same fact, in the order of the topics */
export function pickQuestions(all: Question[], n: number): Question[] {
  const groups = new Map<string, Question[]>();
  const facts = new Set<string>();
  for (const q of all) {
    if (q.fact) { if (facts.has(q.fact)) continue; facts.add(q.fact); }
    const k = `${q.topic_id}|${q.type}`;
    groups.set(k, [...(groups.get(k) ?? []), q]);
  }
  const out: Question[] = [];
  const lists = [...groups.values()];
  for (let i = 0; out.length < n && lists.some((l) => l[i]); i++) for (const l of lists) if (l[i] && out.length < n) out.push(l[i]);
  const at = new Map(all.map((q, i) => [q.id, i]));
  return out.sort((a, b) => at.get(a.id)! - at.get(b.id)!);
}

export const SHEET_CSS = `
.sheet { font: 11.5pt/1.45 'Atkinson Hyperlegible', 'Segoe UI', Arial, sans-serif; color: #1d1d1b; background: #fff; }
.sheet h1 { font-size: 22pt; margin: 0 0 2pt; line-height: 1.15; } .sheet h2 { font-size: 16pt; margin: 20pt 0 6pt; padding-bottom: 3pt; border-bottom: 1.5pt solid #888; }
.sheet h3 { font-size: 13.5pt; margin: 14pt 0 4pt; } .sheet h4 { font-size: 12pt; margin: 10pt 0 3pt; } .sheet h5 { font-size: 11.5pt; margin: 8pt 0 2pt; }
.sheet h1, .sheet h2, .sheet h3, .sheet h4, .sheet h5 { font-family: inherit; font-weight: 700; break-after: avoid; letter-spacing: 0; }
.sheet p { margin: 0 0 5pt; } .sheet ul, .sheet ol { margin: 2pt 0 7pt; padding-left: 20pt; } .sheet li { margin-bottom: 2.5pt; }
.sheet .d1 { margin-left: 14pt; } .sheet .d2 { margin-left: 28pt; } .sheet .d3 { margin-left: 42pt; }
.sheet .small { font-size: 9.5pt; color: #444; } .sheet .formula, .sheet pre { font-family: Consolas, 'Courier New', monospace; background: #f3f3f0; padding: 4pt 8pt; white-space: pre-wrap; }
.sheet .formula.printed { font-family: inherit; background: none; text-align: center; padding: 2pt 0; } .sheet .formula .no { color: #666; padding-left: 14pt; } .sheet img.cut { display: inline-block; max-height: none; }
.sheet .note { border-left: 3pt solid #bbb; padding-left: 8pt; } .sheet .keep, .sheet figure, .sheet tr, .sheet dt { break-inside: avoid; }
.sheet dl { margin: 0 0 8pt; } .sheet dt { font-weight: 700; break-after: avoid; } .sheet dd { margin: 0 0 5pt 14pt; }
.sheet table { border-collapse: collapse; margin: 4pt 0 8pt; font-size: 10pt; max-width: 100%; } .sheet td, .sheet th { border: .75pt solid #999; padding: 3pt 6pt; text-align: left; vertical-align: top; }
.sheet .match td { border: 0; padding: 2pt 14pt 2pt 0; } .sheet figure { margin: 8pt 0; text-align: center; } .sheet img { max-width: 100%; max-height: 150mm; } .sheet figcaption { font-size: 9.5pt; color: #444; }
.sheet .asks > li { margin-bottom: 9pt; } .sheet .fill { margin-top: 2pt; } .sheet .line { display: inline-block; width: 60%; border-bottom: .75pt solid #333; height: 13pt; }
.sheet .key > li { margin-bottom: 5pt; } .sheet .new-page { break-before: page; }
`;
/** a page that can be opened on any computer or phone */
export const webPage = (title: string, body: string): string => `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title>
<style>body { margin: 0; background: #eee; } .sheet { max-width: 800px; margin: 0 auto; padding: 32px 40px 60px; box-sizing: border-box; } @media (max-width: 600px) { .sheet { padding: 18px 16px 40px; } } @media print { body { background: #fff; } .sheet { max-width: none; padding: 0; } }
${SHEET_CSS}</style></head><body><main class="sheet">
${body}
</main></body></html>
`;
