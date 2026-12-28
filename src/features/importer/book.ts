// Textbooks: the running head and page number on every page, the contents pages at the front and the index at the back.
// They say what the chapters are, on which page each one starts and which words matter, much more surely than the look of the
// lines does. Works on lines from ordinary PDFs and from scanned ones alike.
import type { Line, PageLines } from './layout';
import type { Para } from './structure';
import type { BookTerm } from './types';
import { calmCaps, letterCount, wordCount } from './textKit';
import { plainCuts } from '@/utils/cuts';

const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)] ?? 0; };
const key = (t: string) => plainCuts(t).toLowerCase().normalize('NFD').replace(/[^\p{L}]+/gu, '');

/** How alike two titles are (0 to 1), letters only: a scan makes small mistakes. */
export function alike(a: string, b: string): number {
  const x = key(a), y = key(b);
  if (x === y) return x ? 1 : 0;
  if (x.length < 2 || y.length < 2) return 0;
  const pairs = new Map<string, number>();
  for (let i = 1; i < x.length; i++) { const p = x.slice(i - 1, i + 1); pairs.set(p, (pairs.get(p) ?? 0) + 1); }
  let same = 0;
  for (let i = 1; i < y.length; i++) { const p = y.slice(i - 1, i + 1), n = pairs.get(p) ?? 0; if (n) { same++; pairs.set(p, n - 1); } }
  return (2 * same) / (x.length + y.length - 2);
}

const ROMAN: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100 };
export function roman(s: string): number | null {
  const t = s.toLowerCase();
  if (!/^(?=[ivxlc])(?:x[lc]|l?x{0,4})(?:i[xv]|v?i{0,4})$/.test(t)) return null;
  let n = 0;
  for (let i = 0; i < t.length; i++) { const a = ROMAN[t[i]], b = ROMAN[t[i + 1]] ?? 0; n += a < b ? -a : a; }
  return n;
}

// ---------- running heads ----------
/** the numbers at both ends of a line: "26  Chap. 2 The Wave Function" */
function endNumbers(l: Line): number[] {
  const t = plainCuts(l.text).split(/\s+/).filter(Boolean);
  const read = (x?: string) => { const m = x && /^[^\d\p{L}]{0,3}(\d{1,4})[^\d\p{L}]{0,2}$/u.exec(x); return m ? [Number(m[1])] : []; };
  return t.length === 1 ? read(t[0]) : [...read(t[0]), ...read(t.at(-1))];
}
const HEAD = /^\W{0,3}(?:\d{1,4}\s+)?(?:sec(?:tion)?|chap(?:ter)?|unit|module|lesson|part)\b\.?\s*\d/i;

/**
 * Takes the running heads and page numbers of a book out of its pages. Returns how far the printed numbers are behind the
 * pages of the file (page 25 of the book is page 40 of the file: 15), or null when there are none.
 */
export function dropRunningHeads(pages: PageLines[]): { offset: number | null; names: string[] } {
  if (pages.length < 8) return { offset: null, names: [] };
  const edge = (p: PageLines) => {
    const ls = p.lines.filter((l) => !l.pic);
    const top = ls.reduce<Line | null>((a, l) => (!a || l.y > a.y ? l : a), null), low = ls.reduce<Line | null>((a, l) => (!a || l.y < a.y ? l : a), null);
    return { top: top && top.y > p.height * 0.84 ? top : null, low: low && low !== top && low.y < p.height * 0.14 ? low : null };
  };
  const ends = pages.map(edge);
  const count = new Map<number, number>();
  pages.forEach((p, i) => { for (const o of new Set([ends[i].top, ends[i].low].flatMap((l) => (l ? endNumbers(l).map((v) => p.page - v) : [])))) count.set(o, (count.get(o) ?? 0) + 1); });
  const [offset, hits] = [...count].sort((a, b) => b[1] - a[1])[0] ?? [0, 0];
  const numbered = hits >= Math.max(5, pages.length * 0.3);
  const gone = new Set<Line>();
  const heads: { i: number; text: string; y: number }[] = [];
  const size = median(pages.flatMap((p) => p.lines.filter((l) => !l.pic).map((l) => l.size)));
  const short = (l: Line) => wordCount(plainCuts(l.text)) <= 16 && l.size < size * 1.45;
  const bare = (l: Line) => key(l.text.replace(/\d+/g, ' '));
  if (numbered) pages.forEach((p, i) => {
    for (const [l, up] of [[ends[i].top, true], [ends[i].low, false]] as const) if (l && short(l) && endNumbers(l).includes(p.page - offset)) { gone.add(l); if (up) heads.push({ i, text: bare(l), y: l.y / p.height }); }
  });
  // the same words at the same height on pages nearby, with or without a number that could be read
  const tops = pages.map((p, i) => ({ i, l: ends[i].top, y: (ends[i].top?.y ?? 0) / p.height, text: ends[i].top ? bare(ends[i].top!) : '' }));
  for (const t of tops) {
    if (!t.l || gone.has(t.l) || !short(t.l) || t.text.length < 4) continue;
    const near = tops.filter((o) => o.i !== t.i && o.l && Math.abs(o.i - t.i) <= 14 && Math.abs(o.y - t.y) < 0.03 && o.text.length > 3 && alike(o.text, t.text) > 0.8);
    const known = heads.some((h) => Math.abs(h.i - t.i) <= 14 && alike(h.text, t.text) > 0.72);
    if (known || near.length >= 2) { gone.add(t.l); heads.push({ i: t.i, text: t.text, y: t.y }); }
  }
  // most pages have a head: the ones that were read badly stand at the same height, away from the text
  if (heads.length > pages.length * 0.45) {
    const usual = heads.map((h) => h.y), mid = median(usual), wide = Math.max(0.012, median(usual.map((y) => Math.abs(y - mid))) * 3);
    pages.forEach((p, i) => {
      const l = ends[i].top;
      if (!l || gone.has(l) || l.size > size * 1.45) return;
      const next = p.lines.filter((x) => x !== l && x.y < l.y - l.size * 0.4).reduce<Line | null>((a, x) => (!a || x.y > a.y ? x : a), null);
      const apart = !next || l.y - next.y > size * 1.5;
      if ((Math.abs(l.y / p.height - mid) < wide && apart && wordCount(plainCuts(l.text)) <= 12 && !(l.bold && l.size > size * 1.1)) || (HEAD.test(plainCuts(l.text)) && Math.abs(l.y / p.height - mid) < wide * 2 && apart)) gone.add(l);
    });
  }
  // the parts of one head that were not joined ("387" next to "Index")
  if (gone.size) pages.forEach((p) => {
    const out = p.lines.filter((l) => gone.has(l));
    p.lines = p.lines.filter((l) => !gone.has(l) && !(out.some((o) => Math.abs(o.y - l.y) < l.size * 0.45 && l.y > p.height * 0.84) && wordCount(plainCuts(l.text)) <= 6));
  });
  // "Chap. 8 The WKB Approximation": the names of the chapters in ordinary letters
  const names = new Map<string, number>();
  for (const l of gone) { const t = plainCuts(l.text).replace(/\s+/g, ' ').replace(/^\W*\d{1,4}\s+|\s+\W*\d{1,4}\W*$/g, '').replace(/^\W*(?:chap(?:ter)?|sec(?:tion)?)\.?\s*[\d.]+\s*[:.]?\s*/i, '').trim(); if (letterCount(t) > 3) names.set(t, (names.get(t) ?? 0) + 1); }
  return { offset: numbered ? offset : null, names: [...names].sort((a, b) => b[1] - a[1]).map(([t]) => t) };
}

// ---------- contents ----------
export interface Entry { label: string; title: string; /** the number printed in the contents */ page: number; level: number }
interface Raw { label: string; title: string; page: number | null; x: number; strong: boolean; at: number; /** pages with roman numbers: before the book proper */ front?: boolean; part?: boolean }

const LABEL = /^(part|chapter|unit|module|lesson|appendix|section|book|volume)\s+([\divxlc]+|[a-z]|one|two|three|four|five|six|seven|eight|nine|ten)\b[\s:.–—-]*/i;
const COUNT = /^(\d{1,2}(?:\.\d{1,2}){0,3})\.?\s+(?=\p{L}|["“(])/u;
const kindLevel = (label: string): number | null => (/^(?:part|book|volume)\b/i.test(label) ? 0 : /^[a-z]/i.test(label) ? 1 : /^\d+$/.test(label) ? 1 : /^\d+(?:\.\d+)+$/.test(label) ? label.split('.').length : null);

/** the contents pages of a book, and which pages of the file they are on */
export function readContents(pages: PageLines[]): { entries: Entry[]; pages: Set<number> } | null {
  const front = pages.slice(0, Math.min(45, Math.ceil(pages.length * 0.15) + 12));
  const used = new Set<number>();
  const raw: Raw[] = [];
  let at = 0;
  for (const p of front) {
    const lines = [...p.lines].filter((l) => !l.pic).map((l) => ({ l, t: plainCuts(l.text).replace(/[\s.·…‥_]{3,}/g, ' … ').replace(/\s+/g, ' ').trim() })).filter((x) => x.t);
    const own: Raw[] = [];
    let numbered = 0;
    for (const { l, t } of lines) {
      // "CHAPTER 3" is a label, not page 3
      const only = LABEL.exec(t)?.[0].length === t.length || /^(?:part|chapter|unit|module|appendix)\s+\S{1,5}$/i.test(t);
      const m = only ? null : /^(.*?\p{L}.*?)[\s,.…–—-]+(\d{1,4}|[ivxlc]{1,6})$/u.exec(t);
      const page = m ? (/^\d/.test(m[2]) ? Number(m[2]) : roman(m[2])) : null;
      const text = m && page !== null ? m[1].trim() : t;
      if (page !== null && letterCount(text) >= 3) numbered++;
      const lab = LABEL.exec(text) ?? COUNT.exec(text);
      own.push({ label: lab ? lab[0].replace(/[\s:.–—-]+$/, '') : '', title: (lab ? text.slice(lab[0].length) : text).trim(), page: page !== null && letterCount(text) >= 3 ? page : null, ...(m && page !== null && !/^\d/.test(m[2]) ? { front: true } : {}), x: l.x, strong: l.bold, at: at++ });
    }
    // a contents page: nearly every line ends in a page number, and the numbers go up
    const nums = own.flatMap((r) => (r.page !== null ? [r.page] : []));
    const rising = nums.filter((n, i) => !i || n >= nums[i - 1]).length;
    const says = lines.slice(0, 3).some((x) => /^(?:table of )?contents$|^(?:mga )?nilalaman$/i.test(x.t));
    const ok = numbered >= (says ? 3 : 5) && numbered >= lines.length * (says ? 0.3 : 0.45) && rising >= nums.length * 0.8;
    if (ok && (!used.size || used.has(p.page - 1))) { used.add(p.page); raw.push(...own.filter((r) => !/^(?:table of )?contents$/i.test(r.title))); } else if (used.size) break;
  }
  if (!used.size) return null;

  // a label with its title on the next line; titles that go on over two lines
  const list: Raw[] = [];
  let wait: Raw | null = null;
  for (const r of raw) {
    // "APPLICATIONS" above "CHAPTER 6" is the name of a part
    if (wait && !wait.label && wait.title && r.label && !r.title && kindLevel(r.label) === 1) { list.push({ ...wait, part: true }); wait = r; continue; }
    if (wait) {
      const joins = r.at === wait.at + 1 && (!r.label || !wait.label);
      if (joins && !(wait.title && kindLevel(wait.label) === 0)) { wait = { ...r, label: wait.label || r.label, title: [wait.title, r.title].filter(Boolean).join(' '), x: wait.x, strong: wait.strong || r.strong }; if (wait.page !== null || kindLevel(wait.label) === 0) { list.push(wait); wait = null; } continue; }
      if (wait.title || wait.label) list.push(wait);
      wait = null;
    }
    if (r.page === null) wait = r; else list.push(r);
  }
  // what has no number of its own starts with what follows
  for (let i = list.length - 1; i >= 0; i--) if (list[i].page === null) list[i].page = list[i + 1]?.page ?? null;
  const got = list.filter((r) => r.page !== null && letterCount(r.title || r.label) >= 3);
  if (got.length < 3) return null;
  // the place of a line says how high it stands, learnt from the ones that have a label
  const left = Math.min(...got.map((r) => r.x));
  const known = got.map((r) => ({ x: r.x - left, level: kindLevel(r.label), strong: r.strong })).filter((r) => r.level !== null) as { x: number; level: number; strong: boolean }[];
  const steps = [...new Set(got.map((r) => Math.round((r.x - left) / 12)))].sort((a, b) => a - b);
  const levelOf = (r: Raw): number => {
    if (r.part) return 0;
    const k = kindLevel(r.label);
    if (k !== null) return k;
    const near = known.filter((q) => q.strong === r.strong && q.level > 0).sort((a, b) => Math.abs(a.x - (r.x - left)) - Math.abs(b.x - (r.x - left)))[0];
    if (near && Math.abs(near.x - (r.x - left)) < 22) return near.level;
    return known.length ? (r.strong ? 1 : 2) : Math.min(3, steps.indexOf(Math.round((r.x - left) / 12)) + 1);
  };
  const entries = got.filter((r) => !r.front).map((r): Entry => ({ label: r.label, title: r.title.replace(/[\s,.…]+$/, ''), page: r.page!, level: levelOf(r) }));
  // "0.2" after "6.1" is 6.2
  entries.forEach((e, i) => {
    const m = /^(\d+)\.(\d+)$/.exec(e.label), b = /^(\d+)\.(\d+)$/.exec(entries[i - 1]?.label ?? '');
    if (m && b && m[1] !== b[1] && Number(m[2]) === Number(b[2]) + 1) e.label = `${b[1]}.${m[2]}`;
  });
  return { entries, pages: used };
}

const SKIP = /^(?:preface|foreword|acknowledge?ments?|copyright|dedication|about (?:the|this) (?:authors?|book)|(?:table of )?contents|list of .*|index|subject index|author index|bibliography|references|further reading|suggested readings?|credits|photo credits|colophon|notes on .*|to the (?:student|teacher|instructor|reader))$/i;

/** the title as it should be shown: "FORMALISM" → "Formalism" */
const nice = (e: Entry, seen: string, names: string[]) => {
  const own = calmCaps(e.title), inText = plainCuts(seen).replace(LABEL, '').replace(COUNT, '').trim();
  const loud = (t: string) => t === t.toUpperCase();
  const as = [inText, ...names].filter((t) => t && !loud(t)).map((t) => ({ t, s: alike(own, t) })).sort((a, b) => b.s - a.s)[0];
  const title = loud(e.title) && as && as.s > 0.9 ? as.t : own;
  const label = /^[a-z]/i.test(e.label) ? `${calmCaps(e.label.toUpperCase()).replace(/\b([ivxlc]+)$/i, (x) => x.toUpperCase())}` : e.label;
  return { label, title };
};

/** Marks the headings the contents pages name, and leaves out what is not for studying (preface, index). */
export function applyContents(paras: Para[], all: Entry[], offset: number | null, last: number, names: string[] = []): Para[] {
  const at = offset ?? findOffset(paras, all);
  if (at === null) return paras;
  // "PART II: APPLICATIONS" only groups the chapters
  const parts = all.filter((e) => e.level === 0), entries = all.filter((e) => e.level > 0).length >= 3 ? all.filter((e) => e.level > 0) : all;
  const by = new Map<number, number[]>();
  paras.forEach((p, i) => { const u = p.unit ?? 0; if (!by.has(u)) by.set(u, []); by.get(u)!.push(i); });
  const marks = new Map<number, Para>();
  const gone = new Set<number>();
  const starts: { entry: Entry; page: number; index: number }[] = [];
  const least = Math.min(...entries.filter((e) => e.level > 0).map((e) => e.level));
  for (const e of entries) {
    const page = e.page + at;
    if (page < 1 || page > last) continue;
    const want = e.label && /^[a-z]/i.test(e.label) ? [`${e.label} ${e.title}`, e.title] : [e.title, `${e.label} ${e.title}`];
    let best = null as { from: number; to: number; score: number } | null;
    for (const u of [page, page + 1, page - 1]) {
      const ids = by.get(u) ?? [];
      for (let a = 0; a < ids.length; a++) {
        if (gone.has(ids[a]) || marks.has(ids[a])) continue;
        let text = '';
        for (let b = a; b < Math.min(ids.length, a + 3); b++) {
          const p = paras[ids[b]];
          if (p.block || wordCount(p.text) > 24) break;
          text = `${text} ${p.text}`;
          // "2.2 The Infinite Square Well" in running text is not the heading: numbers in front must agree
          const n = COUNT.exec(plainCuts(p.text))?.[1];
          if (b === a && n && /^\d/.test(e.label) && n !== e.label && n.split('.').at(-1) !== e.label.split('.').at(-1)) break;
          const score = Math.max(...want.map((w) => alike(w, text))) + (p.bold || (p.size ?? 0) > 0 && p.level !== undefined ? 0.04 : 0) - (u === page ? 0 : 0.06) - (a > 6 ? 0.01 : 0);
          if (score > 0.76 && (!best || score > best.score)) best = { from: a, to: b, score };
        }
      }
      if (best) {
        const { label, title } = nice(e, plainCuts(paras[ids[best.to]].text), names);
        for (let k = best.from; k <= best.to; k++) gone.add(ids[k]);
        // "CHAPTER 3" on a line above the title
        for (let k = best.from - 1; k >= 0 && k >= best.from - 2; k--) if (!paras[ids[k]].block && e.label && alike(plainCuts(paras[ids[k]].text), e.label) > 0.7 && letterCount(paras[ids[k]].text) < 14) { gone.add(ids[k]); best.from = k; }
        const index = ids[best.from];
        marks.set(index, { text: [label, title].filter(Boolean).join(' '), level: Math.max(1, e.level - least + 1), unit: paras[index].unit });
        starts.push({ entry: e, page, index });
        break;
      }
    }
    if (!best) {
      // not found: the page itself is where it starts
      const first = (by.get(page) ?? []).find((i) => !gone.has(i) && !marks.has(i));
      const { label, title } = nice(e, '', names);
      if (first === undefined || e.level > least + 1) continue;
      const own = paras[first];
      marks.set(first, { ...own, text: '\n' });
      starts.push({ entry: e, page, index: first });
      extra.set(marks.get(first)!, { head: { text: [label, title].filter(Boolean).join(' '), level: Math.max(1, e.level - least + 1), unit: page }, own });
    }
  }
  if (entries !== all) for (const e of parts) for (const i of [e.page + at - 1, e.page + at - 2, e.page + at].flatMap((u) => by.get(u) ?? [])) {
    const p = paras[i];
    if (!p.block && !marks.has(i) && wordCount(p.text) <= 12 && (alike(p.text, e.title) > 0.85 || (/^part\b/i.test(p.text) && alike(p.text, e.label) > 0.85) || alike(p.text, `${e.label} ${e.title}`) > 0.85)) gone.add(i);
  }
  starts.sort((a, b) => a.index - b.index);
  // the cover, the preface and the index are not for studying
  const main = starts.filter((s) => s.entry.level <= least);
  const begin = main.find((s) => !SKIP.test(s.entry.title.trim()));
  const drop: [number, number][] = [];
  const chapters = entries.filter((e) => e.level <= least);
  // (while a scan is still being read there may be a single chapter so far)
  if (begin && (main.length >= 2 || (chapters.length >= 2 && begin.entry === chapters.find((e) => !SKIP.test(e.title.trim()))))) drop.push([0, begin.index]);
  main.forEach((s, i) => { if (SKIP.test(s.entry.title.trim())) drop.push([s.index, main[i + 1]?.index ?? paras.length]); });
  const out: Para[] = [];
  paras.forEach((p, i) => {
    if (drop.some(([a, b]) => i >= a && i < b)) return;
    const m = marks.get(i);
    if (m) { const x = extra.get(m); if (x) out.push(x.head, x.own); else out.push(m); return; }
    if (!gone.has(i)) out.push(p);
  });
  return out;
}
const extra = new WeakMap<Para, { head: Para; own: Para }>();

/** Without page numbers: how far the titles in the text are from where the contents put them. */
function findOffset(paras: Para[], entries: Entry[]): number | null {
  const votes = new Map<number, number>();
  const heads = paras.filter((p) => !p.block && wordCount(p.text) <= 16 && letterCount(p.text) >= 5);
  for (const e of entries.slice(0, 80)) for (const p of heads) if (alike(e.title, p.text.replace(COUNT, '')) > 0.86) { const o = (p.unit ?? 0) - e.page; votes.set(o, (votes.get(o) ?? 0) + 1); }
  const best = [...votes].sort((a, b) => b[1] - a[1])[0];
  return best && best[1] >= Math.max(3, Math.min(entries.length, 80) * 0.2) ? best[0] : null;
}

/** "A.1 The EPR Paradox", "A.2 Bell's Theorem": sections of an appendix that the contents do not list */
export function appendixHeads(paras: Para[]): void {
  const runs = new Map<string, Para[]>();
  for (const p of paras) {
    if (p.block || p.level !== undefined || p.note || p.task || p.list) continue;
    const t = plainCuts(p.text).replace(/\s+/g, ' ').trim(), m = /^([A-Z])\.(\d{1,2})\.?\s+(\p{Lu}.*)$/u.exec(t);
    if (!m || wordCount(m[3]) > 10 || /[.;:,]$/.test(m[3])) continue;
    const run = runs.get(m[1]) ?? [];
    if (Number(m[2]) !== run.length + 1) continue;
    run.push(p);
    runs.set(m[1], run);
  }
  for (const run of runs.values()) if (run.length >= 2) for (const p of run) { p.text = plainCuts(p.text).replace(/\s+/g, ' ').trim(); p.level = 2; p.keys = []; }
}

// ---------- exercises ----------
/** the stars for hard ones may be read as letters: "*** Problem 4.45" → "s+xx Problem 4.45" */
const TASK = /^(?:[*+×x∗⋆★☆«»wsk#.,-]{1,7}\s*(?=P|E))?(?:problem|exercise)\s+(\d+[.-]\d+)\b/i;
/**
 * "Problem 2.4 Solve the …" with its parts and formulas: tasks for the student. They stand in the middle of the chapters, and
 * nothing in them is a fact to learn ("Suppose the wave function is …"). Most books close them with a rule across the page.
 */
export function markTasks(paras: Para[]): void {
  const starts = paras.flatMap((p, i) => (!p.block && !p.note && p.level === undefined && TASK.test(plainCuts(p.text)) ? [i] : []));
  if (starts.length < 3) return;
  const to = starts.map((i, k) => {
    let j = i;
    const stop = Math.min(starts[k + 1] ?? paras.length, i + 45);
    while (j + 1 < stop && paras[j + 1].level === undefined && !paras[j].closed) j++;
    return j;
  });
  // rules under most of them: the ones without a rule are cut where the text goes on
  const ruled = to.filter((j) => paras[j].closed).length >= starts.length * 0.5;
  starts.forEach((i, k) => {
    const n = TASK.exec(plainCuts(paras[i].text))![1].replace('-', '.');
    let end = to[k];
    if (!paras[end].closed) {
      const next = starts[k + 1] === end + 1 || paras[end + 1]?.level !== undefined || end === paras.length - 1;
      if (!(ruled && next)) {
        end = i;
        while (end < to[k]) {
          const p = paras[end + 1], t = plainCuts(p.text), before = paras[end];
          const part = !!p.block || !!p.list || /^\(?[a-z][.)]\s/i.test(t) || /^[\p{Ll}([]/u.test(t) || /^(?:hint|answer|note|partial answer|comment|caution|warning)\b/i.test(t);
          if (part || before.block?.t === 'pic' && t.length < 160 && /\?\s*$|\b(?:show|find|what|calculate|compute|prove|check|you)\b/i.test(t)) end++; else break;
        }
      }
    }
    for (let j = i; j <= end; j++) paras[j].task = n;
  });
}

// ---------- index ----------
/** The words of the index at the end of a book with the pages of the file they stand on. */
/** The entries of an index page, column after column. Two entries on the same height may stand in one line: "Gap, 201-2    Heisenberg, Werner, 18". */
function entryLines(p: PageLines): { t: string; x: number; size: number }[] {
  const out: { t: string; x: number; y: number; size: number }[] = [];
  for (const l of p.lines) {
    if (l.pic) continue;
    const segs = l.segs?.length ? l.segs : l.cells;
    let cur: { t: string; x: number; end: number } | null = null;
    const close = () => { const t = cur && plainCuts(cur.t).replace(/\s+/g, ' ').trim(); if (cur && t) out.push({ t, x: cur.x, y: l.y, size: l.size }); cur = null; };
    for (const s of segs) {
      const w = s.text.trim();
      if (!w) continue;
      // the next entry begins behind the page numbers of this one, or far away from it
      if (cur && /^["“‘'(]?\p{L}/u.test(plainCuts(w)) && ((/[,.:;]\s*\d[\d\s,.;–-]*$/.test(cur.t) && s.x - cur.end > l.size * 0.6) || s.x - cur.end > l.size * 3)) close();
      if (cur) { cur.t += (/^\s/.test(s.text) || s.x - cur.end > l.size * 0.12 ? ' ' : '') + w; cur.end = s.x2; } else cur = { t: w, x: s.x, end: s.x2 };
    }
    close();
  }
  // the right column comes after the left one, when both have a clear edge
  const xs = out.map((e) => e.x).sort((a, b) => a - b);
  let edge = 0, gap = 0;
  for (let i = 1; i < xs.length; i++) if (xs[i] > p.width * 0.3 && xs[i] < p.width * 0.75 && xs[i] - xs[i - 1] > gap) { gap = xs[i] - xs[i - 1]; edge = xs[i]; }
  const right = gap > (out[0]?.size ?? 10) * 3 ? out.filter((e) => e.x >= edge) : [];
  return right.length >= 6 && out.length - right.length >= 6 ? [...out.filter((e) => e.x < edge), ...right] : out;
}

export function readIndex(pages: PageLines[], offset: number | null, entries: Entry[]): { terms: BookTerm[]; pages: Set<number> } | null {
  const last = pages.length;
  const said = entries.find((e) => /^(?:subject )?index$/i.test(e.title.trim()));
  const from = said && offset !== null ? said.page + offset : null;
  const found = new Set<number>();
  const looks = (p: PageLines) => {
    const ls = p.lines.filter((l) => !l.pic);
    const n = ls.filter((l) => /\p{L}.*[,\s]\s*\d{1,4}(?:[-–]\d{1,4})?(?:,\s*\d{1,4}(?:[-–]\d{1,4})?)*\W{0,2}$/u.test(plainCuts(l.text)) && wordCount(plainCuts(l.text)) < 14).length;
    return ls.length >= 8 && n >= ls.length * 0.55;
  };
  for (const p of pages) if (p.page > last * 0.75 && (from === null || p.page >= from) && looks(p)) found.add(p.page);
  if (from !== null) for (const p of pages) if (p.page >= from && found.size && p.page >= Math.min(...found) - 1) found.add(p.page);
  if (!found.size || found.size > Math.max(40, last * 0.12)) return null;
  const terms: BookTerm[] = [];
  const shift = offset ?? 0;
  for (const p of pages) {
    if (!found.has(p.page)) continue;
    let head = '', hx = 0;
    for (const { t, x, size } of entryLines(p)) {
      const m = /^(.*?\p{L}[^\d]*?)[,:.]?\s*((?:\d{1,4}(?:[-–]\d{1,4})?[,;.\s]*)*)$/u.exec(t);
      if (!m) continue;
      const name = m[1].replace(/[\s,:;.]+$/, '').replace(/^[“"'‘]+(?=\p{L}+[^“”"'’]*$)/u, '').trim();
      const nums = [...m[2].matchAll(/\d{1,4}(?:[-–](\d{1,4}))?/g)].map((x) => Number(x[0].split(/[-–]/)[0]) + shift).filter((n) => n > 0 && n <= last);
      const inner = head && x > hx + size * 0.5 && x < hx + size * 4;
      if (!inner) { head = name; hx = x; }
      if (!nums.length || name.length < 3 || name.length > 60) continue;
      terms.push(inner ? { term: name, of: head, pages: nums } : { term: name, pages: nums });
    }
  }
  return terms.length >= 12 ? { terms, pages: found } : null;
}
