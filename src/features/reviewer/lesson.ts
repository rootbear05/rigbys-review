// Turns the parts of a file into lesson pages: the text of the file in reading order (paragraphs, points, tables,
// pictures, worked examples), split into pages that can be read in a few minutes, then the key terms and a short recap.
// Every item says which page of the file it came from.
import type { LessonItem, LessonSection } from '@/types';
import type { BuiltTopic, Work } from './build';
import type { Given, OpenSet } from './quiz';
import { keyOf, noEnd, sentencesOf, shorten, upFirst, wordsOf } from './language';
import { isAside, nameOf, taskOf, type HeadKind, type Piece, type Sec } from './outline';
import { isFormula, isTerm, labelled, names, type Facts } from './facts';
import { hasHead } from './passages';

const EN = {
  covers: 'What this topic covers', able: 'By the end you should be able to', inside: 'In this topic', terms: 'Key terms', recap: 'Quick recap', short: 'In short',
  example: 'Worked example', solution: 'Solution', tasks: 'Questions from your file', column: 'Second column', noKey: 'No answers for these were found in the file. Try them, then compare with the lesson.',
  answers: 'Answers', first: 'Try the questions first, then open the answers.', quiz: (n: number) => `This part of the file has ${n} question${n === 1 ? '' : 's'} with ${n === 1 ? 'its answer' : 'answers'}. ${n === 1 ? 'It is' : 'They are'} waiting for you in Practice.`,
  formulas: 'Key formulas', problems: 'Problems from the book', problem: 'Problem', try: 'Try these on paper. The book prints no answers next to them, so check your work with the formulas and pages of this lesson.', notes: 'Footnotes',
  cards: 'Cards', practice: 'Practice', part: (t: string, i: number, n: number) => `${t} (${i} of ${n})`, begin: 'Introduction', picture: 'Picture', whole: (u: string, n: number) => `${upFirst(u)} ${n} of your file`, table: 'Table',
};
const FIL: typeof EN = {
  covers: 'Ano ang nilalaman ng paksang ito', able: 'Pagkatapos ng aralin, dapat ay kaya mong', inside: 'Sa paksang ito', terms: 'Mahahalagang salita', recap: 'Mabilis na balik-aral', short: 'Sa madaling salita',
  example: 'Halimbawa', solution: 'Solusyon', tasks: 'Mga tanong mula sa iyong file', column: 'Ikalawang hanay', noKey: 'Walang nakitang sagot sa file. Subukan muna, saka ihambing sa aralin.',
  answers: 'Mga sagot', first: 'Subukan muna ang mga tanong bago buksan ang mga sagot.', quiz: (n) => `May ${n} tanong na may sagot ang bahaging ito ng file. Nasa Practice ang mga ito.`,
  formulas: 'Mahahalagang pormula', problems: 'Mga problema mula sa aklat', problem: 'Problema', try: 'Subukan ang mga ito sa papel. Walang sagot sa tabi nila ang aklat, kaya ihambing ang gawa mo sa mga pormula at pahina ng araling ito.', notes: 'Mga talababa',
  cards: 'Mga kard', practice: 'Pagsasanay', part: (t, i, n) => `${t} (${i} ng ${n})`, begin: 'Panimula', picture: 'Larawan', whole: (u, n) => `${upFirst(u)} ${n} ng iyong file`, table: 'Talahanayan',
};

export interface LessonCtx { fil: boolean; used: Set<Piece>; open: OpenSet[]; title: string; unit: string }
interface Part { title: string; kind: HeadKind; items: LessonItem[]; words: number; depth: number; u: number }

const at = (u: number) => ({ documentId: 0, documentName: '', page: u });
const itemWords = (it: LessonItem) => wordsOf([it.title, it.text, ...(it.steps ?? []), ...(it.rows ?? []).flat()].filter(Boolean).join(' ')).length + (it.kind === 'figure' ? 25 : it.kind === 'formula' ? 8 : 0);

/** the pieces of one part, as lesson items */
function itemsFor(s: Sec, w: Work, ctx: LessonCtx, L: typeof EN): LessonItem[] {
  const out: LessonItem[] = [];
  const put = (it: LessonItem, u: number) => out.push({ ...it, citation: at(u) });
  const pieces = s.pieces.filter((p) => !ctx.used.has(p) && !isAside(p));

  // a part with solved problems: the problem, then its solution
  if (s.kind === 'example') {
    const text = keyOf(pieces.map((p) => (p.b.t === 'pic' || p.b.t === 'table' ? '' : p.b.text)).join(' '));
    const works = w.facts.works.filter((x) => text.includes(keyOf(x.problem).slice(0, 60)));
    const covered = works.reduce((n, x) => n + wordsOf(x.problem).length + wordsOf(x.steps.join(' ')).length, 0);
    if (works.length && covered >= wordsOf(text).length * 0.6) {
      for (const x of works) {
        put({ kind: 'example', title: x.title && !/^(?:worked |solved )?examples?$/i.test(x.title) ? x.title : L.example, text: x.problem }, x.u);
        if (x.steps.length) put({ kind: 'steps', title: L.solution, text: '', steps: x.steps }, x.u);
      }
      for (const p of pieces) if (p.b.t === 'pic') put(figure(p, L, ctx), p.u); else if (p.b.t === 'table') put(table(p.b.rows), p.u);
      return out;
    }
  }

  let lead = ''; // "The three types are:" waits for its points
  const flushLead = (u: number) => { if (lead) { put({ kind: 'text', text: lead }, u); lead = ''; } };
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    const b = p.b;
    if (b.t === 'pic') {
      flushLead(p.u);
      if (b.eq !== undefined && b.sign) put({ kind: 'formula', text: b.sign, ...(b.eq ? { note: b.eq } : {}) }, p.u);
      // whole pages and pictures of slides: a few are enough; a figure cut out of a page belongs to its text
      else if (b.ref.includes('@') || out.filter((x) => x.kind === 'figure').length < 6) put(figure(p, L, ctx), p.u);
      continue;
    }
    if (b.t === 'table') { put({ ...table(b.rows), ...(lead ? { title: noEnd(lead) } : {}) }, p.u); lead = ''; continue; }
    if (b.t === 'code') { put({ kind: 'code', text: b.text, ...(lead ? { title: noEnd(lead) } : {}) }, p.u); lead = ''; continue; }
    if (b.t === 'math') { flushLead(p.u); put({ kind: 'formula', text: b.text }, p.u); continue; }
    const text = b.text.trim();
    if (!text) continue;

    if (b.t === 'li') {
      let j = i;
      const run: { text: string; depth: number; num: boolean }[] = [];
      while (j < pieces.length) { const q = pieces[j].b; if (q.t !== 'li') break; run.push({ text: q.text.trim(), depth: q.depth, num: q.num !== undefined }); j++; }
      const low = Math.min(...run.map((x) => x.depth));
      const top = run.filter((x) => x.depth === low);
      const steps = top.length > 1 && top.every((x) => x.num) && run.length === top.length;
      put({ kind: steps ? 'steps' : 'list', text: '', ...(lead ? { title: noEnd(lead) } : {}), steps: run.map((x) => (steps ? x.text : '\t'.repeat(Math.min(3, x.depth - low)) + x.text)) }, pieces[j - 1].u);
      lead = '';
      i = j - 1;
      continue;
    }
    // slides keep their points as short paragraphs
    let j = i;
    const run: string[] = [];
    while (j < pieces.length) { const q = pieces[j].b; if (q.t !== 'p' || wordsOf(q.text).length > 26 || isFormula(q.text) || (/:\s*$/.test(q.text) && run.length)) break; run.push(q.text.trim()); j++; }
    const opens = /:\s*$/.test(run[0] ?? '');
    if (run.length >= 3 || (opens && run.length >= 2)) {
      const head = opens ? run.shift()! : lead;
      if (opens) flushLead(p.u);
      put({ kind: 'list', text: '', ...(head ? { title: noEnd(head) } : {}), steps: run }, pieces[j - 1].u);
      lead = '';
      i = j - 1;
      continue;
    }
    if (/:\s*$/.test(text) && wordsOf(text).length <= 30 && i + 1 < pieces.length) { flushLead(p.u); lead = text; continue; }
    flushLead(p.u);
    if (isFormula(text) && text.length <= 120) { put({ kind: 'formula', text }, p.u); continue; }
    const lab = labelled(text);
    if (lab && isTerm(names(lab.label).term) && wordsOf(lab.label).length <= 7 && wordsOf(lab.rest).length >= 3) { put({ kind: 'definition', title: lab.label, text: upFirst(lab.rest) }, p.u); continue; }
    put({ kind: 'text', text }, p.u);
  }
  flushLead(s.u);
  const notes = joined(s.pieces.filter((p) => p.b.t === 'p' && p.b.note && !taskOf(p) && !ctx.used.has(p)));
  if (notes.length) put({ kind: 'list', tag: 'notes', title: L.notes, text: '', steps: notes }, s.pieces.at(-1)!.u);
  return out;
}

/** lines that only broke off at the end of a line or page are one text again */
function joined(pieces: Piece[]): string[] {
  const out: string[] = [];
  for (const p of pieces) {
    const t = 'text' in p.b ? p.b.text.trim() : '';
    if (!t) continue;
    const last = out.at(-1);
    if (last && !/[.!?:]["”’)\]]*$/.test(last)) out[out.length - 1] = `${last} ${t}`; else out.push(t);
  }
  return out;
}

/** The exercises of a textbook, one item each, with their formulas and figures. */
function problemItems(w: Work, ctx: LessonCtx, L: typeof EN): LessonItem[] {
  const out: LessonItem[] = [];
  const all = (s: Sec): Piece[] => [...s.pieces, ...s.kids.flatMap(all)];
  let cur: LessonItem | null = null, name = '';
  for (const p of (w.plan?.secs ?? []).flatMap(all)) {
    const n = taskOf(p), b = p.b;
    if (!n || ctx.used.has(p)) continue;
    if (n !== name || !cur) { name = n; cur = { kind: 'text', tag: 'task', title: `${L.problem} ${n}`, text: '', citation: at(p.u) }; out.push(cur); }
    const add = (t: string) => {
      if (!t) return;
      const last = cur!.text.split('\n').at(-1)!;
      const goesOn = !!last && !/[.!?:;]["”’)\]]*$/.test(last) && wordsOf(last).length > 2 && !/^(?:\(?[a-z]\)|•)/i.test(t) && /^[\p{Ll}“"([]/u.test(t);
      cur!.text += `${cur!.text ? (goesOn ? ' ' : '\n') : ''}${t}`;
    };
    if (b.t === 'pic') { if (b.eq !== undefined && b.sign) cur.text += `${cur.text ? '\n' : ''}${b.sign}`; else out.push({ ...figure(p, L, ctx), citation: at(p.u) }); }
    else if (b.t === 'table') out.push({ ...table(b.rows), citation: at(p.u) });
    else if (b.t === 'li') add(`${b.mark ? `(${b.mark.replace(/[().\s]/g, '')})` : '•'} ${b.text.trim()}`);
    else add((cur.text ? b.text : b.text.replace(/^\W*(?:Problem|Exercise|Question|Problema)s?\s*[\dA-Z]+(?:[.-]\d+)*[.:)]?\s*/i, '')).trim());
  }
  return out.filter((x) => x.kind !== 'text' || x.text.trim());
}

/** The formulas a scanned book sets on lines of their own: first the ones with a name, then the ones a sentence explains. */
function formulaItems(f: Facts, most: number): LessonItem[] {
  const seen = new Set<string>();
  const good = [...f.shown.filter((x) => x.name), ...f.shown.filter((x) => !x.name && x.lead && !x.weak)];
  return good.filter((x) => { const k = keyOf(x.name || x.lead); return !k || seen.has(k) || seen.has(x.sign) ? false : (seen.add(k), seen.add(x.sign), true); }).slice(0, most).sort((a, b) => a.u - b.u)
    .map((x) => ({ kind: 'formula' as const, title: x.name ? upFirst(x.name) : `${upFirst(x.lead)} …`, text: `${x.sign}${x.where ? `\n${upFirst(noEnd(x.where))}.` : ''}`, citation: at(x.u) }));
}

function table(rows: string[][]): LessonItem {
  const cols = Math.max(...rows.map((r) => r.length));
  const body = rows.map((r) => [...r.map((c) => c.trim()), ...Array.from({ length: cols - r.length }, () => '')]).filter((r) => r.some(Boolean));
  return { kind: 'table', text: '', rows: body.slice(0, 200), head: hasHead(body) };
}
function figure(p: Piece, L: typeof EN, ctx: LessonCtx): LessonItem {
  const b = p.b as { ref: string; alt?: string };
  const whole = /^page:\d+$/.test(b.ref);
  return { kind: 'figure', text: b.alt?.trim() && !/^(?:image|picture|photo|graphical user interface|a (?:close up|screenshot) of)\b/i.test(b.alt) ? shorten(b.alt.trim(), b.ref.includes('@') ? 320 : 160) : whole ? L.whole(ctx.unit, p.u) : L.picture, src: `doc:#${b.ref}` };
}

const answerOf = (g: Given, fil: boolean): string => {
  if (Array.isArray(g.answer)) return g.answer.join('; ');
  if (typeof g.answer === 'boolean') return g.answer ? (fil ? 'Tama' : 'True') : `${fil ? 'Mali' : 'False'}${g.correction ? ` (${g.correction})` : ''}`;
  if (g.type === 'multiple_choice' && g.choices) return g.choices[Number(g.answer)] ?? '';
  return g.number ? `${g.number.answer.split('|')[0]}${g.number.unit ? ` ${g.number.unit}` : ''}` : String(g.answer ?? '').split('|')[0];
};

/** the parts of a subtopic in reading order */
function partsOf(w: Work, ctx: LessonCtx, L: typeof EN): Part[] {
  const out: Part[] = [];
  const all = (s: Sec): Piece[] => [...s.pieces, ...s.kids.flatMap(all)];
  const walk = (s: Sec, depth: number) => {
    const title = s.auto ? '' : nameOf(s);
    let items = itemsFor(s, w, ctx, L);
    if (s.kind === 'answers' && items.length) {
      const plain = items.map((x) => [x.title, x.text, ...(x.steps ?? []).map((y, i) => (x.kind === 'steps' ? `${i + 1}. ${y}` : `• ${y.trim()}`)), ...(x.rows ?? []).map((r) => r.join('  ·  '))].filter(Boolean).join('\n')).join('\n');
      items = [...items.filter((x) => x.kind === 'figure'), { kind: 'text', title: L.answers, text: L.first, more: plain, citation: items.at(-1)!.citation }];
    }
    // questions of the file: the answered ones are in Practice, the others are listed here
    const mine = new Set(s.pieces);
    const answered = w.given.filter((g) => g.at && mine.has(g.at) && g.type !== 'matching');
    const given = answered.length;
    if (given) {
      items.push({ kind: 'note', title: L.practice, text: L.quiz(given) });
      // a file that is only a quiz: its questions, with the answers one click away
      if (items.slice(0, -1).reduce((n, x) => n + itemWords(x), 0) < 15) items.push({ kind: 'steps', title: L.tasks, text: L.first, steps: answered.map((g) => [g.prompt, ...(g.choices ?? []).map((c, i) => `   ${String.fromCharCode(97 + i)}) ${c}`)].join('\n')), more: answered.map((g, i) => `${i + 1}. ${answerOf(g, ctx.fil)}${g.explanation ? `\n   ${g.explanation}` : ''}`).join('\n'), citation: at(answered[0].u) });
    }
    const open = ctx.open.flatMap((o) => o.items).filter((q) => q.at && mine.has(q.at));
    if (open.length) {
      items.push({ kind: 'steps', tag: 'open', title: L.tasks, text: L.noKey, steps: open.map((q) => [q.text, ...(q.ask === 'match' ? [] : q.choices ?? []).map((c, i) => `   ${String.fromCharCode(97 + i)}) ${c}`)].join('\n')), citation: at(open[0].u) });
      // a matching type: its second column once, not under every question
      const banks = new Map(open.filter((q) => q.ask === 'match' && q.choices).map((q) => [q.choices!.join('|'), q.choices!]));
      for (const bank of banks.values()) items.push({ kind: 'list', title: L.column, text: '', steps: bank.map((c, i) => `${String.fromCharCode(97 + i)}) ${c}`), citation: at(open[0].u) });
    }
    if (items.length || title) out.push({ title, kind: s.kind, items, words: items.reduce((n, x) => n + itemWords(x), 0), depth, u: s.u });
    s.kids.forEach((k) => walk(k, depth + 1));
  };
  w.plan?.secs.forEach((s) => walk(s, 0));
  // titles without any text of their own only stay as the heading of what follows
  return out.filter((p, i) => p.items.length || (out[i + 1] && out[i + 1].depth > p.depth));
}

/** parts → pages of a lesson */
function pagesOf(parts: Part[], fallback: string, L: typeof EN): LessonSection[] {
  const build = (small: number, big: number) => {
    const pages: { title: string; items: LessonItem[]; words: number }[] = [];
    let heads: string[] = []; // the titles above, still waiting for some text
    for (const p of parts) {
      if (!p.items.length) { heads.push(p.title); continue; }
      const cur = pages.at(-1);
      const fits = cur && (cur.words < small || (cur.words + p.words <= big && p.depth > 0));
      const title = [...heads, p.title].filter(Boolean);
      heads = [];
      if (fits) {
        for (const name of title) if (keyOf(name) !== keyOf(cur.title)) cur.items.push({ kind: 'heading', text: name });
        cur.items.push(...p.items);
        cur.words += p.words;
      } else {
        // "Solids in engineering" › "Electrical components": the first is the page, the second its first heading
        const inner = title.slice(1).filter((x) => keyOf(x) !== keyOf(title[0])).map((x) => ({ kind: 'heading' as const, text: x }));
        pages.push({ title: title[0] || (pages.length ? '' : fallback), items: [...inner, ...p.items], words: p.words });
      }
    }
    return pages;
  };
  let small = 70, big = 340;
  let pages = build(small, big);
  for (let i = 0; i < 8 && pages.length > 12; i++) { small *= 1.45; big *= 1.35; pages = build(small, big); }

  // a very long part becomes several pages
  const out: LessonSection[] = [];
  for (const p of pages) {
    const n = p.words > 620 ? Math.ceil(p.words / 420) : 1;
    const groups: LessonItem[][] = [[]];
    let sum = 0, rest = p.words;
    for (const it of p.items.flatMap((x) => cut(x))) {
      const words = itemWords(it);
      // what is left is shared evenly, so the last page is no stub
      if (groups.length < n && sum + words / 2 > rest / (n - groups.length + 1) && groups.at(-1)!.length) { groups.push([]); rest -= sum; sum = 0; }
      groups.at(-1)!.push(it);
      sum += words;
    }
    // a heading never stands alone at the end of a page
    groups.forEach((g, i) => { while (groups[i + 1] && g.at(-1)?.kind === 'heading') groups[i + 1].unshift(g.pop()!); });
    const good = groups.filter((g) => g.length);
    good.forEach((items) => out.push({ id: `s${out.length + 1}`, title: p.title || fallback, items }));
  }
  // pages with the same name are numbered
  const n = new Map<string, number>(), i = new Map<string, number>();
  for (const s of out) n.set(s.title, (n.get(s.title) ?? 0) + 1);
  for (const s of out) if (n.get(s.title)! > 1) { const k = (i.get(s.title) ?? 0) + 1; i.set(s.title, k); s.title = L.part(s.title, k, n.get(s.title)!); }
  return out;
}
/** one enormous paragraph or list, in pieces that fit on a page */
function cut(it: LessonItem): LessonItem[] {
  if (itemWords(it) <= 420) return [it];
  if (it.kind === 'text') {
    const out: LessonItem[] = [];
    let now = '';
    for (const s of sentencesOf(it.text)) { if (now && wordsOf(now).length + wordsOf(s).length > 160) { out.push({ ...it, text: now }); now = s; } else now = now ? `${now} ${s}` : s; }
    return now ? [...out, { ...it, text: now }] : out;
  }
  if (it.kind === 'list' && it.steps) return chunk(it.steps, 25).map((steps, i) => ({ ...it, steps, title: i ? undefined : it.title }));
  if (it.kind === 'table' && it.rows && it.rows.length > 30) { const [h, body] = it.head ? [it.rows.slice(0, 1), it.rows.slice(1)] : [[], it.rows]; return chunk(body, 25).map((rows, i) => ({ ...it, rows: [...h, ...rows], title: i ? undefined : it.title })); }
  return [it];
}
const chunk = <T,>(a: T[], n: number): T[][] => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, (i + 1) * n));

/** the page number is shown once, where it changes */
function quietCitations(items: LessonItem[]): LessonItem[] {
  return items.map((it, i) => {
    const next = items.slice(i + 1).find((x) => x.citation);
    if (!it.citation || !next?.citation || next.citation.page !== it.citation.page) return it;
    const { citation: _, ...rest } = it;
    return rest;
  });
}

// ---------- recap ----------
function recapLines(f: Facts, most: number): string[] {
  const out: { line: string; u: number }[] = [];
  const add = (line: string, u: number) => { const k = keyOf(line); if (k && !out.some((x) => { const y = keyOf(x.line); return y.includes(k) || k.includes(y); })) out.push({ line, u }); };
  // "8 + 3 = 11" is a calculation, not something to remember
  const rule = (t: string) => { const side = t.split(/[=→⇌≈≡]/); return side.length >= 2 && side.every((x) => /\p{L}/u.test(x)) && (t.match(/\d/g) ?? []).length < t.replace(/\s/g, '').length * 0.4 && !/[=+(,–−-]\s*$/.test(t); };
  const defs = [...f.defs].filter((d) => d.good >= 1.8 && !/[?]$/.test(d.term)).sort((a, b) => b.good - a.good || a.u - b.u);
  defs.slice(0, Math.ceil(most * 0.55)).forEach((d) => add(`${upFirst(d.term)}: ${shorten(noEnd(d.meaning), 150)}.`, d.u));
  f.lists.filter((l) => l.items.join(', ').length <= 150 && l.stem.length <= 70).slice(0, 2).forEach((l) => add(`${upFirst(noEnd(l.stem))}: ${l.items.map(noEnd).join(', ')}.`, l.u));
  f.formulas.filter((x) => x.text.length <= 90 && rule(x.text)).slice(0, 2).forEach((x) => add(x.name && !keyOf(x.text).includes(keyOf(x.name)) ? `${upFirst(x.name)}: ${x.text}` : x.text, x.u));
  f.stmts.filter((s) => !s.weak).sort((a, b) => b.score - a.score).slice(0, most).forEach((s) => { if (out.length < most) add(s.text, s.u); });
  f.pairs.filter((p) => p.kind === 'year' || p.kind === 'short').slice(0, most).forEach((p) => { if (out.length < most) add(`${upFirst(p.a)}: ${p.b}`, p.u); });
  return out.slice(0, most).sort((a, b) => a.u - b.u).map((x) => x.line);
}

function termItems(f: Facts, most: number): LessonItem[] {
  const seen = new Set<string>();
  return [...f.defs].filter((d) => d.good >= 1.8 && (seen.has(keyOf(d.term)) ? false : !!seen.add(keyOf(d.term)))).sort((a, b) => b.good - a.good).slice(0, most).sort((a, b) => a.u - b.u)
    .map((d) => ({ kind: 'definition' as const, title: upFirst(d.term), text: `${upFirst(noEnd(d.meaning))}.`, citation: at(d.u) }));
}

export function introSection(about: string, objectives: string[], subs: string[], fil: boolean): LessonSection[] {
  const L = fil ? FIL : EN;
  const items: LessonItem[] = [];
  if (about) items.push({ kind: 'text', text: about });
  if (objectives.length) items.push({ kind: 'steps', title: L.able, text: '', steps: objectives.map((o) => upFirst(noEnd(o))) });
  if (subs.length) items.push({ kind: 'list', title: L.inside, text: '', steps: subs });
  return items.length ? [{ id: 'overview', title: L.covers, items }] : [];
}

export function makeLesson(w: Work, ctx: LessonCtx): LessonSection[] {
  const L = ctx.fil ? FIL : EN;
  const out: LessonSection[] = [];
  const name = w.name || ctx.title;
  if (w.plan) out.push(...pagesOf(partsOf(w, ctx, L), name, L));
  // cards: the lesson is the cards, a dozen on each page
  if (!w.plan && (w.cards.length || w.facts.defs.length)) {
    const all: LessonItem[] = [
      ...w.facts.defs.map((d) => ({ kind: 'definition' as const, title: upFirst(d.term), text: `${upFirst(noEnd(d.meaning))}.` })),
      ...w.cards.map((c) => ({ kind: 'definition' as const, title: c.blanks?.length ? c.front.replace(/_{3,}/g, () => '____') : c.front, text: c.blanks?.length ? c.blanks.join('; ') : c.back })),
    ];
    const sets = chunk(all, 12);
    sets.forEach((items, i) => out.push({ id: `s${out.length + 1}`, title: sets.length > 1 ? L.part(name || L.cards, i + 1, sets.length) : name || L.cards, items }));
  }
  if (!w.plan && w.given.length) out.push({ id: `s${out.length + 1}`, title: name || L.practice, items: [{ kind: 'note', title: L.practice, text: L.quiz(w.given.length) }, { kind: 'list', text: '', title: L.tasks, steps: w.given.slice(0, 60).map((g) => shorten(g.prompt.split('\n')[0], 160)) }] });
  if (!out.length) return [];

  // long reading: its main points come first
  for (const s of out) {
    const prose = s.items.filter((x) => x.kind === 'text');
    if (prose.reduce((n, x) => n + wordsOf(x.text).length, 0) < 230) continue;
    const text = keyOf(prose.map((x) => x.text).join(' '));
    const top = w.facts.stmts.filter((x) => !x.weak && x.text.length <= 240 && text.includes(keyOf(x.text))).sort((a, b) => b.score - a.score).slice(0, 3).sort((a, b) => text.indexOf(keyOf(a.text)) - text.indexOf(keyOf(b.text)));
    if (top.length >= 2) s.items.unshift({ kind: 'summary', title: L.short, text: '', steps: top.map((x) => x.text) });
  }
  const words = out.reduce((n, s) => n + s.items.reduce((m, x) => m + itemWords(x), 0), 0);
  if (w.plan) {
    const terms = termItems(w.facts, 16);
    const shown = new Set(out.flatMap((s) => s.items.filter((x) => x.kind === 'definition').map((x) => keyOf(x.title ?? ''))));
    if (terms.length >= 2 && (out.length > 1 || words > 150) && terms.some((t) => !shown.has(keyOf(t.title ?? '')))) out.push({ id: 'terms', title: L.terms, items: terms });
    const key = formulaItems(w.facts, 14);
    if (key.length >= 2) out.push({ id: 'formulas', title: L.formulas, items: key });
    const tasks = problemItems(w, ctx, L);
    if (tasks.length) {
      const pages: LessonItem[][] = [[]];
      let n = 0;
      for (const x of tasks) { const k = itemWords(x); if (x.tag === 'task' && n + k > 420 && pages.at(-1)!.length > 1) { pages.push([]); n = 0; } pages.at(-1)!.push(x); n += k; }
      pages.forEach((items, i) => out.push({ id: `tasks${i + 1}`, title: pages.length > 1 ? L.part(L.problems, i + 1, pages.length) : L.problems, items: [...(i ? [] : [{ kind: 'note' as const, title: L.practice, text: L.try }]), ...items] }));
    }
    const recap = recapLines(w.facts, 7);
    if (recap.length >= 3 && (out.length > 1 || words > 120)) out.push({ id: 'summary', title: L.recap, items: [{ kind: 'summary', text: '', steps: recap }] });
  }
  return out.map((s) => ({ ...s, items: quietCitations(s.items) }));
}

/** the lesson of a main topic: what it is about, then the most important points of each subtopic */
export function makeOverview(t: BuiltTopic, works: Work[], fil: boolean): LessonSection[] {
  const out = introSection(t.about, t.objectives, t.subs.map((s) => s.name), fil);
  t.subs.forEach((s, i) => {
    const w = works[i];
    const terms = termItems(w.facts, 4);
    const known = new Set(terms.map((x) => keyOf(x.title ?? '')));
    const lines = recapLines(w.facts, 8).filter((x) => !known.has(keyOf(x.split(':')[0]))).slice(0, 5);
    const items: LessonItem[] = [...quietCitations(terms), ...(lines.length ? [{ kind: 'summary' as const, text: '', steps: lines }] : [])];
    if (items.length) out.push({ id: `c${i + 1}`, title: s.name, items });
  });
  return out;
}

