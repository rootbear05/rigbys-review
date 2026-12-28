// OpenDocument text (.odt) and slides (.odp), used by LibreOffice and Google Docs exports.
import type { Block, ParsedDoc, ReadOptions } from '../types';
import { CannotRead } from '../types';
import { clean, letterCount, toSub, toSuper } from '../textKit';
import { mathmlToText } from '../mathText';
import { listMark, parasToUnits, type Para } from '../structure';
import { openZip, type ZipFile } from '../zip';
import { SHOWN, addPics, type FoundPic } from '../pics';
import { parseXml } from './office';

const ln = (n: Element) => n.localName;
const kids = (n: Element) => Array.from(n.children);
const deep = (n: Element | Document, name: string) => Array.from(n.getElementsByTagNameNS('*', name));
const at = (n: Element | undefined | null, name: string): string | null => {
  if (!n) return null;
  for (const a of Array.from(n.attributes)) if (a.localName === name) return a.value;
  return null;
};

interface Style { bold: boolean; hot?: boolean; lined?: boolean; size?: number; pos?: 'super' | 'sub'; parent: string | null; breakBefore: boolean; level?: number }

function stylesOf(docs: Document[]): (name: string | null) => Style {
  const map = new Map<string, Style>();
  for (const d of docs) {
    for (const s of deep(d, 'style')) {
      const tp = deep(s, 'text-properties')[0], pp = deep(s, 'paragraph-properties')[0];
      const size = at(tp, 'font-size');
      const pos = at(tp, 'text-position') ?? '';
      const lvl = at(s, 'default-outline-level');
      const name = at(s, 'name') ?? '';
      const shown = at(s, 'display-name') ?? name;
      map.set(name, {
        bold: /^(bold|[6-9]00)$/.test(at(tp, 'font-weight') ?? ''),
        hot: (/^#/.test(at(tp, 'color') ?? '') && !/^#(?:0{6}|f{6}|[0-3]{6})$/i.test(at(tp, 'color')!)) || (/^#/.test(at(tp, 'background-color') ?? '') && !/^#f{6}$/i.test(at(tp, 'background-color')!)),
        lined: !!at(tp, 'text-underline-style') && at(tp, 'text-underline-style') !== 'none', size: size && /pt$/.test(size) ? parseFloat(size) : undefined,
        pos: /^(super|[1-9]\d*%)/.test(pos) ? 'super' : /^(sub|-)/.test(pos) ? 'sub' : undefined,
        parent: at(s, 'parent-style-name'), breakBefore: at(pp, 'break-before') === 'page' || !!at(s, 'master-page-name'),
        level: lvl ? Number(lvl) : /^title$/i.test(shown) ? 1 : undefined,
      });
    }
  }
  return (name) => {
    const out: Style = { bold: false, parent: null, breakBefore: false };
    let g = 0;
    let first = true;
    while (name && map.has(name) && g++ < 10) {
      const s = map.get(name)!;
      out.bold ||= s.bold; out.hot ||= s.hot; out.lined ||= s.lined; out.size ??= s.size; out.pos ??= s.pos; out.level ??= s.level;
      if (first) { out.breakBefore = s.breakBefore; first = false; }
      name = s.parent;
    }
    return out;
  };
}

/** list style and level → its kind of number (null: bullets) */
type Lists = Map<string, ({ fmt: string; start: number } | null)[]>;
function listsOf(docs: Document[]): Lists {
  const FMT: Record<string, string> = { a: 'lowerLetter', A: 'upperLetter', i: 'lowerRoman', I: 'upperRoman' };
  const out: Lists = new Map();
  for (const d of docs) for (const s of deep(d, 'list-style')) {
    const levels: ({ fmt: string; start: number } | null)[] = [];
    for (const l of kids(s)) {
      const n = Number(at(l, 'level') ?? 1) - 1, f = at(l, 'num-format') ?? '';
      levels[n] = ln(l) === 'list-level-style-number' && f ? { fmt: FMT[f] ?? '', start: Number(at(l, 'start-value') ?? 1) || 1 } : null;
    }
    out.set(at(s, 'name') ?? '', levels);
  }
  return out;
}

async function readOdf(bytes: Uint8Array): Promise<{ zip: ZipFile; lists: Lists; doc: Document; style: (n: string | null) => Style; math: Map<string, string>; title: string }> {
  const zip = await openZip(bytes);
  const xml = await zip.text('content.xml');
  if (!xml) throw new CannotRead('This document is damaged: its text is missing.', 'damaged');
  if (/<manifest:encryption-data/.test(await zip.text('META-INF/manifest.xml'))) throw new CannotRead('This document is locked with a password. Open it, save a copy without the password, then import that copy.', 'locked');
  const doc = parseXml(xml);
  const st = await zip.text('styles.xml');
  const math = new Map<string, string>();
  for (const n of zip.names) {
    const m = /^([^/]*Object[^/]*)\/content\.xml$/.exec(n);
    if (!m) continue;
    const x = await zip.text(n);
    if (/<(math:)?math/.test(x)) { const root = parseXml(x).documentElement; math.set(m[1], mathmlToText(root)); }
  }
  const meta = await zip.text('meta.xml');
  const title = meta ? clean(deep(parseXml(meta), 'title')[0]?.textContent ?? '') : '';
  const docs = st ? [parseXml(st), doc] : [doc];
  return { zip, doc, style: stylesOf(docs), lists: listsOf(docs), math, title };
}

type Ctx = Awaited<ReturnType<typeof readOdf>>;

const inches = (v: string | null | undefined) => { const m = /^([\d.]+)(cm|mm|in|pt)?$/.exec(v ?? ''); return m ? Number(m[1]) * ({ cm: 0.3937, mm: 0.03937, pt: 0.01389 } as Record<string, number>)[m[2] ?? 'in'] || Number(m[1]) : 0; };

/** A frame together with itself, so its own size counts too. */
const wrapOf = (f: Element): Element => { const w = f.ownerDocument.createElement('w'); w.appendChild(f.cloneNode(true)); return w; };

/** Pictures of a page or slide that are big enough to matter. */
function picturesIn(el: Element): string[] {
  return deep(el, 'frame').filter((f) => inches(at(f, 'width')) > 1.2 && inches(at(f, 'height')) > 0.8).flatMap((f) => deep(f, 'image').slice(0, 1).map((i) => (at(i, 'href') ?? '').replace(/^\.\//, ''))).filter((p) => SHOWN.test(p));
}

function inline(p: Element, ctx: Ctx, onBreak?: () => void) {
  let text = '', bold = 0, chars = 0, hot = 0, size = 0;
  const keys: string[] = [], under: string[] = [];
  const boxes: Element[] = [];
  const walk = (n: Node, st: Style) => {
    if (n.nodeType === 3) {
      let t = (n.nodeValue ?? '').replace(/\s+/g, ' ');
      if (!t) return;
      if (st.pos === 'super') t = toSuper(t); else if (st.pos === 'sub') t = toSub(t);
      const letters = letterCount(t);
      chars += letters; if (st.bold) bold += letters;
      if (st.hot || st.lined) hot += letters;
      if (st.lined && t.trim()) under.push(under.length && text.endsWith(under[under.length - 1]) ? under.pop()! + t : t);
      size = Math.max(size, st.size ?? 0);
      if (st.bold && letters > 1) keys.push(keys.length && text.endsWith(keys[keys.length - 1]) ? keys.pop()! + t : t);
      text += t;
      return;
    }
    if (n.nodeType !== 1) return;
    const e = n as Element;
    switch (ln(e)) {
      case 's': text += ' '.repeat(Number(at(e, 'c') ?? 1)); return;
      case 'tab': text += ' '; return;
      case 'line-break': text += '\n'; return;
      case 'soft-page-break': onBreak?.(); return;
      case 'note': case 'annotation': case 'tracked-changes': case 'page-number': case 'date': case 'time': return;
      case 'frame': {
        const obj = deep(e, 'object')[0];
        const ref = (at(obj, 'href') ?? '').replace(/^\.\//, '');
        if (ref && ctx.math.has(ref)) { text += ` ${ctx.math.get(ref)} `; return; }
        boxes.push(...deep(e, 'text-box'));
        return;
      }
      default: {
        const own = ln(e) === 'span' ? ctx.style(at(e, 'style-name')) : null;
        const next: Style = own ? { ...st, bold: own.bold || st.bold, hot: own.hot || st.hot, lined: own.lined || st.lined, pos: own.pos ?? st.pos, size: own.size ?? st.size } : st;
        for (const c of Array.from(e.childNodes)) walk(c, next);
      }
    }
  };
  const base = ctx.style(at(p, 'style-name'));
  for (const c of Array.from(p.childNodes)) walk(c, base);
  const whole = chars > 0 && bold >= chars * 0.95;
  const allHot = chars > 0 && hot >= chars * 0.95;
  return { text, bold: whole, hot: allHot, under: allHot ? [] : under.map(clean).filter((k) => letterCount(k) > 1), keys: whole ? [] : keys.map((k) => clean(k).replace(/[:;,.]+$/, '')).filter((k) => k.length > 2 && k.length < 60), size: size || base.size, boxes, base };
}

const cellsOf = (row: Element, ctx: Ctx): string[] => {
  const out: string[] = [];
  for (const c of kids(row)) {
    if (!/^(table-cell|covered-table-cell)$/.test(ln(c))) continue;
    const t = clean(deep(c, 'p').map((p) => inline(p, ctx).text).join(' / '));
    const times = Math.min(20, Number(at(c, 'number-columns-repeated') ?? 1));
    for (let i = 0; i < times; i++) out.push(t);
  }
  while (out.length && !out[out.length - 1]) out.pop();
  return out;
};

export async function readOdt(bytes: Uint8Array, _opts: ReadOptions = {}): Promise<ParsedDoc> {
  const ctx = await readOdf(bytes);
  const body = deep(ctx.doc, 'text').find((e) => ln(e.parentElement ?? e) === 'body') ?? ctx.doc.documentElement;
  const paras: Para[] = [];
  const shown: FoundPic[] = [];
  let page = 1;
  let paged = false;
  const turn = () => { page++; paged = true; };
  const counts = new Map<string, number>(); // how far each numbered list has counted
  const walk = (el: Element, list?: { depth: number; num?: boolean; mark?: string }, style = '') => {
    for (const c of kids(el)) {
      const n = ln(c);
      if (n === 'h' || n === 'p') {
        const st = ctx.style(at(c, 'style-name'));
        if (st.breakBefore && paras.length) turn();
        const x = inline(c, ctx, turn);
        const level = n === 'h' ? Number(at(c, 'outline-level') ?? 1) : st.level;
        x.text.split('\n').map((t) => clean(t)).filter(Boolean).forEach((text, i) => paras.push({ text, keys: x.keys.filter((k) => text.includes(k)), bold: x.bold, ...(x.hot ? { hot: true } : {}), under: x.under.filter((k) => text.includes(k)), size: x.size, level: i === 0 ? level : undefined, list: i === 0 ? list : undefined, unit: page }));
        if (list?.mark) list = { depth: list.depth, num: list.num }; // only the first paragraph of an item has its number
        for (const p of picturesIn(c)) shown.push({ unit: page, ref: `zip:${p}`, after: paras.filter((q) => q.unit === page).length });
        for (const b of x.boxes) walk(b);
      } else if (n === 'list') {
        const name = at(c, 'style-name') ?? style;
        const depth = list ? list.depth + 1 : 0;
        const kind = ctx.lists.get(name)?.[depth] ?? null;
        const id = `${name}|${depth}`;
        let n = kind && (at(c, 'continue-numbering') === 'true' || at(c, 'continue-list')) && counts.has(id) ? counts.get(id)! : (kind?.start ?? 1) - 1;
        for (const li of kids(c)) if (/^list-(item|header)$/.test(ln(li))) {
          if (ln(li) === 'list-item') n = at(li, 'start-value') ? Number(at(li, 'start-value')) : n + 1;
          walk(li, { depth, ...(kind && ln(li) === 'list-item' ? { num: true, mark: listMark(n, kind.fmt) } : {}) }, name);
        }
        counts.set(id, n);
      } else if (n === 'table') {
        const rows = deep(c, 'table-row').filter((r) => { let p = r.parentElement; while (p && ln(p) !== 'table') p = p.parentElement; return p === c; }).map((r) => cellsOf(r, ctx)).filter((r) => r.some(Boolean));
        if (rows.length) paras.push({ text: '', block: { t: 'table', rows }, unit: page });
      } else if (n === 'soft-page-break') turn();
      else if (n === 'table-of-content' || n === 'tracked-changes' || n === 'sequence-decls') continue;
      else walk(c, list, style);
    }
  };
  walk(body);
  const units = parasToUnits(paras);
  return { title: ctx.title || null, unitName: paged ? 'page' : 'section', units: addPics([...units.entries()].sort((a, b) => a[0] - b[0]).map(([n, blocks]) => ({ n, blocks })), shown), warnings: [] };
}

export async function readOdp(bytes: Uint8Array): Promise<ParsedDoc> {
  const ctx = await readOdf(bytes);
  const pages = deep(ctx.doc, 'page').filter((p) => ln(p.parentElement ?? p) === 'presentation');
  if (!pages.length) throw new CannotRead('This presentation has no slides.', 'empty');
  let deck = '';
  const shown: FoundPic[] = [];
  const units = pages.map((pg, i) => {
    const blocks: Block[] = [];
    let title = '';
    const lines = (el: Element, depth: number, inList: boolean) => {
      for (const c of kids(el)) {
        const n = ln(c);
        if (n === 'list') { for (const li of kids(c)) lines(li, inList ? depth + 1 : 0, true); } else if (n === 'p' || n === 'h') {
          const x = inline(c, ctx);
          for (const raw of x.text.split('\n')) {
            const text = clean(raw);
            if (!text) continue;
            const extra = x.keys.length ? { keys: x.keys.filter((k) => text.includes(k)) } : {};
            blocks.push(inList ? { t: 'li', text, depth, ...extra } : { t: 'p', text, ...extra });
          }
        } else lines(c, depth, inList);
      }
    };
    const frame = (f: Element) => {
      const cls = at(f, 'class') ?? '';
      if (/^(notes|page-number|date-time|footer|header)$/.test(cls)) return;
      if (cls === 'title') { title = clean(deep(f, 'p').map((p) => inline(p, ctx).text).join(' ')); return; }
      const tbl = deep(f, 'table')[0];
      if (tbl) { const rows = deep(tbl, 'table-row').map((r) => cellsOf(r, ctx)).filter((r) => r.some(Boolean)); if (rows.length) blocks.push({ t: 'table', rows }); return; }
      for (const b of [...deep(f, 'text-box'), ...(ln(f) !== 'frame' ? [f] : [])]) lines(b, 0, false);
    };
    const walk = (el: Element) => { for (const c of kids(el)) { const n = ln(c); if (n === 'notes') { for (const p of deep(c, 'p')) { const t = clean(inline(p, ctx).text); if (letterCount(t) > 3) blocks.push({ t: 'p', text: t }); } } else if (n === 'g') walk(c); else if (['frame', 'custom-shape', 'rect', 'ellipse'].includes(n)) frame(c); } };
    walk(pg);
    for (const p of kids(pg).filter((c) => ln(c) !== 'notes').flatMap((c) => (ln(c) === 'frame' ? picturesIn(c.parentElement === pg ? wrapOf(c) : c) : picturesIn(c)))) shown.push({ unit: i + 1, ref: `zip:${p}`, after: 999 });
    if (title) { if (i === 0) deck = title; blocks.unshift({ t: 'h', level: i === 0 ? 1 : 2, text: title }); }
    return { n: i + 1, blocks };
  });
  return { title: ctx.title || deck || null, unitName: 'slide', deck: true, units: addPics(units, shown), warnings: [] };
}
