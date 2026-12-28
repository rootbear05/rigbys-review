// Web pages, saved pages and e-book chapters → headings, paragraphs, lists and tables.
import type { Block, Card, ParsedDoc } from '../types';
import { noBlank, starred, startsExamLine } from '../exam';
import { listMark } from '../structure';
import { BULLET, NUMBERED, clean, cleanLines, decodeText, letterCount, stripBullet, toSub, toSuper } from '../textKit';
import { mathmlToText, texToText } from '../mathText';

const BLOCKS = new Set((
  'address article aside blockquote body center dd details dir div dl dt fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hgroup hr li main menu ol p pre '
  + 'section summary table tbody thead tfoot tr td th ul'
).split(' '));
const SKIP = new Set('script style noscript template iframe object embed head title nav button select input textarea canvas audio video dialog link meta'.split(' '));
const SKIP_CLASS = /(^|\s)(mw-editsection|reference|navbox|noprint|sr-only|visually-hidden|breadcrumb|cookie|advert|sidebar|site-footer|site-header|share|social|mw-jump-link|katex-html|MathJax_Preview|MJX_Assistive_MathML)(\s|$)/i;

export const parseHtml = (html: string): Document => new DOMParser().parseFromString(html, 'text/html');

const tag = (n: Element) => n.localName.toLowerCase();

function skipped(el: Element, page: boolean): boolean {
  const t = tag(el);
  if (SKIP.has(t)) return true;
  if (el.hasAttribute('hidden') || SKIP_CLASS.test(el.getAttribute('class') ?? '')) return true;
  const style = el.getAttribute('style') ?? '';
  if (/display\s*:\s*none|visibility\s*:\s*hidden/i.test(style)) return true;
  if (page && (t === 'footer' || /^(navigation|banner|contentinfo|search|complementary)$/i.test(el.getAttribute('role') ?? ''))) return true;
  return false;
}

interface Inline { text: string; keys: string[]; under: string[]; hot: string[] }
const FMT: Record<string, string> = { a: 'lowerLetter', A: 'upperLetter', i: 'lowerRoman', I: 'upperRoman' };
/** the number or letter in front of an item of a numbered list */
function markOf(ol: Element, li: Element): string {
  const items = Array.from(ol.children).filter((x) => tag(x) === 'li');
  let n = Number(ol.getAttribute('start') ?? (ol.hasAttribute('reversed') ? items.length : 1)) || 1;
  for (const x of items) {
    const v = x.getAttribute('value');
    if (v !== null && Number.isFinite(Number(v)) && v.trim()) n = Number(v);
    if (x === li) break;
    n += ol.hasAttribute('reversed') ? -1 : 1;
  }
  const css = `${ol.getAttribute('style') ?? ''} ${li.getAttribute('style') ?? ''}`.match(/list-style(?:-type)?\s*:[^;]*\b(lower|upper)-(alpha|latin|roman)/i);
  const fmt = css ? `${css[1].toLowerCase()}${/roman/i.test(css[2]) ? 'Roman' : 'Letter'}` : FMT[ol.getAttribute('type') ?? ''] ?? '';
  return n > 0 ? listMark(n, fmt) : '';
}

/** Text of an element with its inline formatting: powers, subscripts, equations, emphasised words. */
export function inlineOf(root: Node, page = false): Inline {
  const keys: string[] = [], under: string[] = [], hot: string[] = [];
  const walk = (n: Node): string => {
    if (n.nodeType === 3) return (n.nodeValue ?? '').replace(/[\r\n]+/g, ' ');
    if (n.nodeType !== 1) return '';
    const el = n as Element;
    if (skipped(el, page)) {
      // MathJax keeps the formula in a script tag
      if (tag(el) === 'script' && /math\/tex/i.test(el.getAttribute('type') ?? '')) return ` ${texToText(el.textContent ?? '')} `;
      return '';
    }
    const t = tag(el);
    const inner = () => Array.from(el.childNodes).map(walk).join('');
    if (t === 'br') return '\n';
    if (t === 'math') return ` ${mathmlToText(el)} `;
    if (t === 'svg') return '';
    if (t === 'img') { const alt = el.getAttribute('alt') ?? ''; return /tex|math|equation|latex/i.test(el.getAttribute('class') ?? '') && alt ? ` ${texToText(alt)} ` : ''; }
    if (t === 'sup') { const x = inner(); return /^\s*\[?\d+\]?\s*$/.test(x) && el.querySelector('a') ? '' : toSuper(clean(x)); }
    if (t === 'sub') return toSub(clean(inner()));
    if (t === 'q') return `“${inner()}”`;
    const css = el.getAttribute('style') ?? '';
    const lined = t === 'u' || /text-decoration[^;]*:\s*[^;]*underline/i.test(css);
    if (lined || t === 'mark' || t === 'strong' || t === 'b' || /(?:^|;)\s*(?:background(?:-color)?|color)\s*:\s*(?!(?:inherit|initial|black|transparent|white|#0{3,6}\b|#f{3,6}\b|rgb\(\s*0,\s*0,\s*0))/i.test(css) || t === 'font') {
      const x = clean(el.textContent ?? '');
      if (x && lined && t !== 'a') under.push(x);
      if (x) hot.push(x);
    }
    if (['b', 'strong', 'mark', 'dfn', 'em', 'i', 'u'].includes(t) || /font-weight\s*:\s*(bold|[6-9]00)/i.test(css)) {
      const x = inner();
      const k = clean(x).replace(/[:;,.]+$/, '');
      if (!['em', 'i', 'u'].includes(t) && k.length > 2 && k.length < 60 && letterCount(k) > 2) keys.push(k);
      return x;
    }
    if (BLOCKS.has(t)) return ` ${inner()} `;
    return inner();
  };
  return { text: walk(root), keys, under, hot };
}
/** underlined words, and whether the whole line stands out */
const extras = (text: string, x: Inline) => {
  const under = x.under.filter((u) => text.includes(u) && u.length < text.length * 0.7);
  const bare = text.replace(/^\(?[a-hA-H][.)]\s*/, '');
  return { ...(under.length ? { under } : {}), ...(x.hot.some((h) => h === text || h.replace(/^\(?[a-hA-H][.)]\s*/, '') === bare) ? { hot: true } : {}) };
};

/** Lines split by <br>: kept apart when they look like separate items, joined when it is just wrapping. */
function splitBreaks(text: string): string[] {
  const parts = text.split('\n').map((l) => noBlank(starred(clean(l))));
  const out: string[] = [];
  let gap = true;
  for (const p of parts) {
    if (!p) { gap = true; continue; }
    const prev = out[out.length - 1];
    if (!gap && prev && !BULLET.test(p) && !NUMBERED.test(p) && !startsExamLine(p) && !/[.:;?!)]$/.test(prev) && /^[\p{Ll}(]/u.test(p)) out[out.length - 1] = `${prev} ${p}`;
    else out.push(p);
    gap = false;
  }
  return out;
}

function tableRows(table: Element, page: boolean): string[][] {
  const rows: string[][] = [];
  for (const tr of Array.from(table.querySelectorAll('tr'))) {
    if (tr.closest('table') !== table) continue;
    const cells = Array.from(tr.children).filter((c) => /^(td|th)$/.test(tag(c))).map((c) => clean(inlineOf(c, page).text.replace(/\n/g, ' / ')));
    if (cells.some(Boolean)) rows.push(cells);
  }
  return rows;
}

const isLayoutTable = (table: Element, rows: string[][]) =>
  !!table.querySelector('table') || rows.every((r) => r.length <= 1) || rows.flat().some((c) => c.length > 700);

export function htmlToBlocks(root: Element, page = false): { blocks: Block[]; cards: Card[] } {
  const out: Block[] = [];
  const cards: Card[] = [];
  const none = (): Inline => ({ text: '', keys: [], under: [], hot: [] });
  let buf = none();
  const flush = () => {
    const lines = splitBreaks(buf.text);
    for (const l of lines) {
      const keys = buf.keys.filter((k) => l.includes(k));
      const extra = { ...(keys.length ? { keys } : {}), ...extras(l, buf) };
      if (BULLET.test(l) && l.length > 2) out.push({ t: 'li', text: stripBullet(l), depth: 0, ...extra });
      else out.push({ t: 'p', text: l, ...extra });
    }
    buf = none();
  };
  const walk = (el: Element, depth: number) => {
    for (const n of Array.from(el.childNodes)) {
      if (n.nodeType === 3) { buf.text += (n.nodeValue ?? '').replace(/[\r\n]+/g, ' '); continue; }
      if (n.nodeType !== 1) continue;
      const c = n as Element;
      const t = tag(c);
      if (skipped(c, page)) {
        if (t === 'script' && /math\/tex/i.test(c.getAttribute('type') ?? '')) buf.text += ` ${texToText(c.textContent ?? '')} `;
        continue;
      }
      if (!BLOCKS.has(t)) {
        // an inline element that wraps whole blocks (<a><div>…, custom tags)
        if (c.querySelector('p,div,ul,ol,table,h1,h2,h3,h4,li,blockquote,pre')) { flush(); walk(c, depth); flush(); } else {
          const x = inlineOf(c, page);
          buf.text += x.text; buf.keys.push(...x.keys); buf.under.push(...x.under); buf.hot.push(...x.hot);
        }
        continue;
      }
      flush();
      if (/^h[1-6]$/.test(t)) {
        const text = clean(inlineOf(c, page).text.replace(/\n/g, ' '));
        if (text) out.push({ t: 'h', level: Number(t[1]), text });
      } else if (t === 'pre') {
        const text = cleanLines(c.textContent ?? '');
        if (text) out.push({ t: 'code', text, lang: (c.querySelector('code')?.getAttribute('class') ?? '').match(/lang(?:uage)?-(\w+)/)?.[1] });
      } else if (t === 'ul' || t === 'ol' || t === 'menu' || t === 'dir') {
        for (const li of Array.from(c.children)) {
          if (tag(li) !== 'li') { if (!skipped(li, page)) walk(li, depth + 1); continue; }
          // the item's own text first, then the lists nested in it
          const own = li.cloneNode(true) as Element;
          own.querySelectorAll('ul,ol,table').forEach((x) => x.remove());
          const x = inlineOf(own, page);
          const lines = splitBreaks(x.text);
          lines.forEach((text, i) => {
            const keys = x.keys.filter((k) => text.includes(k));
            const extra = { ...(keys.length ? { keys } : {}), ...extras(text, x) };
            const mark = t === 'ol' ? markOf(c, li) : '';
            if (i === 0) out.push({ t: 'li', text: stripBullet(text), depth, num: t === 'ol', ...(mark ? { mark } : {}), ...extra });
            else out.push({ t: 'p', text, ...extra });
          });
          for (const nested of Array.from(li.querySelectorAll('ul,ol,table'))) {
            if (nested.parentElement?.closest('ul,ol,table') !== c) continue;
            const holder = c.ownerDocument.createElement('div');
            holder.appendChild(nested.cloneNode(true));
            walk(holder, depth + 1);
          }
        }
      } else if (t === 'dl') {
        let term = '';
        for (const d of Array.from(c.querySelectorAll('dt,dd'))) {
          const text = clean(inlineOf(d, page).text.replace(/\n/g, ' '));
          if (!text) continue;
          if (tag(d) === 'dt') term = text;
          else { out.push({ t: 'li', text: term ? `${term}: ${text}` : text, depth, ...(term ? { keys: [term] } : {}) }); if (term) cards.push({ front: term, back: text }); term = ''; }
        }
      } else if (t === 'table') {
        const rows = tableRows(c, page);
        if (isLayoutTable(c, rows)) { for (const cell of Array.from(c.querySelectorAll('td,th'))) if (cell.closest('table') === c) { walk(cell, depth); flush(); } } else if (rows.length) out.push({ t: 'table', rows });
      } else if (t !== 'hr') {
        walk(c, depth);
      }
      flush();
    }
  };
  walk(root, 0);
  flush();
  return { blocks: tidy(out), cards };
}

/** Bold one-line paragraphs act as headings when a page has no real ones; empty and repeated lines go. */
function tidy(blocks: Block[]): Block[] {
  const out: Block[] = [];
  const hasHeads = blocks.filter((b) => b.t === 'h').length >= 2;
  for (const b of blocks) {
    if (b.t === 'p' && !b.text) continue;
    const prev = out[out.length - 1];
    if (prev && prev.t === b.t && 'text' in prev && 'text' in b && prev.text === b.text) continue;
    if (!hasHeads && b.t === 'p' && b.keys?.length === 1 && b.text.replace(/[:.]+$/, '') === b.keys[0] && b.text.length < 90) { out.push({ t: 'h', level: 3, text: b.text.replace(/[:.]+$/, '') }); continue; }
    out.push(b);
  }
  return out;
}

/** The part of a web page with the article, when the page marks it. */
function mainPart(doc: Document): Element {
  const body = doc.body ?? doc.documentElement;
  const size = (e: Element | null) => (e ? (e.textContent ?? '').length : 0);
  const total = size(body);
  const marked = [doc.querySelector('main'), doc.querySelector('[role=main]'), doc.querySelector('#mw-content-text'), ...Array.from(doc.querySelectorAll('article'))].filter(Boolean) as Element[];
  const best = marked.sort((a, b) => size(b) - size(a))[0];
  return best && size(best) > total * 0.35 ? best : body;
}

export function readHtmlString(html: string): ParsedDoc {
  const doc = parseHtml(html);
  const { blocks, cards } = htmlToBlocks(mainPart(doc), true);
  const title = clean(doc.querySelector('title')?.textContent ?? '') || (blocks.find((b) => b.t === 'h') as { text: string } | undefined)?.text || null;
  return { title: title?.replace(/\s+[-|–—]\s+(Wikipedia|Google Docs).*$/i, '') ?? null, unitName: 'section', units: [{ n: 1, blocks }], cards, warnings: [] };
}

export function readHtml(bytes: Uint8Array): ParsedDoc {
  const head = decodeText(bytes.subarray(0, 2048));
  const charset = head.match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1] ?? null;
  return readHtmlString(decodeText(bytes, charset));
}
