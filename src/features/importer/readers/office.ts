// Word (.docx) and PowerPoint (.pptx) files, read directly from their XML: headings, lists with their
// numbers, tables, equations, bold key terms, page numbers, text boxes, SmartArt and speaker notes.
import type { Block, ParsedDoc, ReadOptions, Unit } from '../types';
import { CannotRead, throwIfAborted } from '../types';
import { NUMBERED, clean, letterCount, toSub, toSuper } from '../textKit';
import { noBlank, starred } from '../exam';
import { ommlToText } from '../mathText';
import { listMark, parasToUnits, type Para } from '../structure';
import { openZip, resolvePath, type ZipFile } from '../zip';
import { SHOWN, addPics, type FoundPic } from '../pics';

const R_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

export function parseXml(text: string): Document {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length && !doc.documentElement?.children.length) throw new CannotRead('This file is damaged: part of it could not be read.', 'damaged');
  return doc;
}

const ln = (n: Element) => n.localName;
const kids = (n: Element | undefined | null, name?: string) => (n ? Array.from(n.children).filter((c) => !name || ln(c) === name) : []);
const kid = (n: Element | undefined | null, name: string) => kids(n, name)[0] as Element | undefined;
const deep = (n: Element | Document, name: string) => Array.from(n.getElementsByTagNameNS('*', name));
/** attribute by local name, whatever prefix the file uses */
const at = (n: Element | undefined | null, name: string): string | null => {
  if (!n) return null;
  for (const a of Array.from(n.attributes)) if (a.localName === name || a.name === name) return a.value;
  return null;
};
const isOn = (n: Element | undefined) => !!n && !/^(0|false|off|none)$/i.test(at(n, 'val') ?? 'true');

async function relations(zip: ZipFile, part: string): Promise<Map<string, { type: string; target: string }>> {
  const slash = part.lastIndexOf('/');
  const path = `${part.slice(0, slash + 1)}_rels/${part.slice(slash + 1)}.rels`;
  const xml = await zip.text(path);
  const map = new Map<string, { type: string; target: string }>();
  if (!xml) return map;
  for (const r of deep(parseXml(xml), 'Relationship')) {
    if ((r.getAttribute('TargetMode') ?? '') === 'External') continue;
    map.set(r.getAttribute('Id') ?? '', { type: (r.getAttribute('Type') ?? '').split('/').pop() ?? '', target: resolvePath(part, r.getAttribute('Target') ?? '') });
  }
  return map;
}

const IMAGE = /\.(png|jpe?g|gif|bmp|webp|tiff?|jfif)$/i;

/** Pictures of pages pasted into a document hold no text of their own; read them with text recognition. */
async function readPictures(zip: ZipFile, pics: { unit: number; path: string }[], units: Map<number, Block[]>, opts: ReadOptions, warnings: string[], what: string): Promise<Set<number>> {
  const done = new Set<number>();
  const need = pics.filter((p) => IMAGE.test(p.path) && letterCount((units.get(p.unit) ?? []).map((b) => (b.t === 'pic' ? '' : 'text' in b ? b.text : b.rows.flat().join(' '))).join(' ')) < 60);
  if (!need.length) return done;
  if (!opts.ocr) { warnings.push(`${need.length} picture${need.length > 1 ? 's' : ''} in this file may contain text. Turn on "Read text in pictures" to include ${need.length > 1 ? 'them' : 'it'}.`); return done; }
  const { ocrImage } = await import('./image');
  const seen = new Set<string>();
  let i = 0;
  for (const p of need.slice(0, 80)) {
    throwIfAborted(opts.signal);
    i++;
    if (seen.has(p.path)) continue; // logos repeat on every page
    seen.add(p.path);
    const bytes = await zip.bytes(p.path);
    if (!bytes || bytes.length < 6000) continue; // icons and lines
    opts.onProgress?.(0.5 + (0.5 * i) / need.length, `Reading picture ${i} of ${need.length}`);
    try {
      const blocks = await ocrImage(bytes, p.path);
      if (blocks.length) { units.set(p.unit, [...(units.get(p.unit) ?? []), ...blocks]); done.add(p.unit); }
    } catch (e) { console.warn('picture not read', p.path, e); }
  }
  if (done.size) warnings.push(`Text in pictures was read automatically on ${done.size} ${what}${done.size > 1 ? 's' : ''}; check for small mistakes.`);
  return done;
}

// ==================================================================== Word
interface WStyle { name: string; based: string | null; outline: number | null; bold: boolean; num: { id: string; lvl: number } | null; size: number | null }

async function wordStyles(zip: ZipFile, path: string) {
  const styles = new Map<string, WStyle>();
  const xml = await zip.text(path);
  let size = 22;
  if (xml) {
    const doc = parseXml(xml);
    const def = deep(doc, 'rPrDefault')[0];
    size = Number(at(def && deep(def, 'sz')[0], 'val') ?? 22) || 22;
    for (const s of deep(doc, 'style')) {
      const pPr = kid(s, 'pPr'), rPr = kid(s, 'rPr');
      const numPr = kid(pPr, 'numPr');
      styles.set(at(s, 'styleId') ?? '', {
        name: at(kid(s, 'name'), 'val') ?? '', based: at(kid(s, 'basedOn'), 'val'),
        outline: kid(pPr, 'outlineLvl') ? Number(at(kid(pPr, 'outlineLvl'), 'val')) : null,
        bold: isOn(kid(rPr, 'b')),
        num: numPr ? { id: at(kid(numPr, 'numId'), 'val') ?? '0', lvl: Number(at(kid(numPr, 'ilvl'), 'val') ?? 0) } : null,
        size: kid(rPr, 'sz') ? Number(at(kid(rPr, 'sz'), 'val')) : null,
      });
    }
  }
  const chain = (id: string | null) => { const out: WStyle[] = []; let g = 0; while (id && styles.has(id) && g++ < 12) { const s = styles.get(id)!; out.push(s); id = s.based; } return out; };
  return {
    size,
    of(id: string | null) {
      const c = chain(id);
      let level: number | undefined;
      for (const s of c) {
        const m = /^(?:heading|overskrift|titre|titulo|título|überschrift)\s*(\d)/i.exec(s.name);
        if (m) { level = Number(m[1]); break; }
        if (/^title$/i.test(s.name)) { level = 1; break; }
        if (/^subtitle$/i.test(s.name)) { level = 2; break; }
        if (s.outline !== null && s.outline >= 0 && s.outline < 9) { level = s.outline + 1; break; }
      }
      return { level, bold: c.some((s) => s.bold), num: c.find((s) => s.num)?.num ?? null, size: c.find((s) => s.size)?.size ?? size, list: c.some((s) => /list/i.test(s.name)), toc: c.some((s) => /^(toc|table of figures|header|footer)/i.test(s.name)) };
    },
  };
}

async function wordNumbers(zip: ZipFile, path: string) {
  const xml = await zip.text(path);
  const levels = new Map<string, { fmt: string; start: number }[]>();
  const nums = new Map<string, { abs: string; start: Map<number, number> }>();
  if (xml) {
    const doc = parseXml(xml);
    for (const a of deep(doc, 'abstractNum')) {
      levels.set(at(a, 'abstractNumId') ?? '', kids(a, 'lvl').map((l) => ({ fmt: at(kid(l, 'numFmt'), 'val') ?? 'decimal', start: Number(at(kid(l, 'start'), 'val') ?? 1) })));
    }
    for (const n of deep(doc, 'num')) {
      const start = new Map<number, number>();
      for (const o of kids(n, 'lvlOverride')) if (kid(o, 'startOverride')) start.set(Number(at(o, 'ilvl')), Number(at(kid(o, 'startOverride'), 'val')));
      nums.set(at(n, 'numId') ?? '', { abs: at(kid(n, 'abstractNumId'), 'val') ?? '', start });
    }
  }
  const counters = new Map<string, number[]>();
  const started = new Set<string>();
  return (id: string, lvl: number): { num: boolean; mark?: string } => {
    const n = nums.get(id);
    const spec = n && levels.get(n.abs)?.[lvl];
    if (!n || !spec) return { num: false };
    if (spec.fmt === 'bullet' || spec.fmt === 'none') return { num: false };
    const c = counters.get(n.abs) ?? [];
    if (n.start.has(lvl) && !started.has(`${id}:${lvl}`)) { c[lvl] = n.start.get(lvl)! - 1; started.add(`${id}:${lvl}`); }
    c[lvl] = (c[lvl] ?? spec.start - 1) + 1;
    c.length = lvl + 1; // deeper levels start over
    counters.set(n.abs, c);
    return { num: true, mark: listMark(c[lvl], spec.fmt) };
  };
}

export async function readDocx(bytes: Uint8Array, opts: ReadOptions = {}): Promise<ParsedDoc> {
  const zip = await openZip(bytes);
  const main = zip.names.find((n) => /^word\/document\d*\.xml$/i.test(n));
  if (!main) throw new CannotRead('This Word file is damaged: its text is missing.', 'damaged');
  const rels = await relations(zip, main);
  const byType = (t: string) => [...rels.values()].find((r) => r.type === t)?.target ?? '';
  const styles = await wordStyles(zip, byType('styles') || 'word/styles.xml');
  const number = await wordNumbers(zip, byType('numbering') || 'word/numbering.xml');
  const doc = parseXml(await zip.text(main));
  const body = deep(doc, 'body')[0];
  if (!body) throw new CannotRead('This Word file has no readable text.', 'empty');

  const paras: Para[] = [];
  const pics: { unit: number; path: string }[] = [];
  const shown: FoundPic[] = [];
  let page = 1;
  let paged = false;

  interface RunOut { text: string; keys: string[]; bold: number; chars: number; hot: number; under: string[]; sizes: Map<number, number>; boxes: Element[] }
  const fresh = (): RunOut => ({ text: '', keys: [], bold: 0, chars: 0, hot: 0, under: [], sizes: new Map(), boxes: [] });
  const runs = (el: Element, o: RunOut, baseBold: boolean, baseSize: number) => {
    for (const c of kids(el)) {
      switch (ln(c)) {
        case 'r': {
          const pr = kid(c, 'rPr');
          if (isOn(kid(pr, 'vanish'))) break;
          const bold = kid(pr, 'b') ? isOn(kid(pr, 'b')) : baseBold;
          const mark = !!kid(pr, 'highlight') || (kid(pr, 'shd') && !/^(auto|ffffff|clear)?$/i.test(at(kid(pr, 'shd'), 'fill') ?? ''));
          const vert = at(kid(pr, 'vertAlign'), 'val');
          const size = kid(pr, 'sz') ? Number(at(kid(pr, 'sz'), 'val')) : baseSize;
          let t = '';
          for (const x of kids(c)) {
            switch (ln(x)) {
              case 't': t += x.textContent ?? ''; break;
              case 'tab': t += '\t'; break;
              case 'noBreakHyphen': t += '-'; break;
              case 'cr': t += '\n'; break;
              case 'br': if (at(x, 'type') === 'page') { page++; paged = true; } else t += '\n'; break;
              case 'lastRenderedPageBreak': page++; paged = true; break;
              case 'sym': { const code = parseInt(at(x, 'char') ?? '', 16); if (code) t += String.fromCharCode(code < 0xf000 && /wingdings|symbol/i.test(at(x, 'font') ?? '') ? 0xf000 + code : code); break; }
              case 'drawing': case 'pict': case 'object': case 'AlternateContent': inside(x, o); break;
            }
          }
          if (!t) break;
          if (vert === 'superscript') t = toSuper(t); else if (vert === 'subscript') t = toSub(t);
          const letters = letterCount(t);
          o.chars += letters; if (bold) o.bold += letters;
          const color = at(kid(pr, 'color'), 'val') ?? '';
          const lined = !!kid(pr, 'u') && at(kid(pr, 'u'), 'val') !== 'none';
          if (mark || lined || (/^[\da-f]{6}$/i.test(color) && !/^(0{6}|[0-3]{6})$/.test(color))) o.hot += letters;
          if (lined && t.trim()) o.under.push(o.under.length && o.text.endsWith(o.under[o.under.length - 1]) ? o.under.pop()! + t : t);
          o.sizes.set(size, (o.sizes.get(size) ?? 0) + Math.max(1, letters));
          if ((bold || mark) && letters > 1) {
            // neighbouring bold runs belong together ("cell " + "wall")
            const joined = o.keys.length && o.text.endsWith(o.keys[o.keys.length - 1]) ? o.keys.pop()! + t : t;
            o.keys.push(joined);
          }
          o.text += t;
          break;
        }
        case 'hyperlink': case 'ins': case 'smartTag': case 'fldSimple': case 'dir': case 'bdo': case 'customXml': runs(c, o, baseBold, baseSize); break;
        case 'sdt': runs(kid(c, 'sdtContent') ?? c, o, baseBold, baseSize); break;
        case 'oMath': o.text += ` ${ommlToText(c)} `; break;
        case 'oMathPara': for (const m of kids(c, 'oMath')) o.text += ` ${ommlToText(m)} `; break;
        case 'AlternateContent': inside(c, o); break;
      }
    }
  };
  /** pictures and text boxes that sit inside a run */
  const inside = (x: Element, o: RunOut) => {
    const pickOne = ln(x) === 'AlternateContent' ? (kid(x, 'Choice') ?? kid(x, 'Fallback')) : x;
    if (!pickOne) return;
    for (const b of deep(pickOne, 'blip')) { const r = rels.get(b.getAttributeNS(R_NS, 'embed') ?? at(b, 'embed') ?? ''); if (r) {
      pics.push({ unit: page, path: r.target });
      // sizes are in 914,400ths of an inch: small ones are icons
      const box = deep(pickOne, 'extent')[0] ?? deep(pickOne, 'ext')[0];
      if (SHOWN.test(r.target) && Number(at(box, 'cx') ?? 0) > 1_100_000 && Number(at(box, 'cy') ?? 0) > 700_000) shown.push({ unit: page, ref: `zip:${r.target}`, after: paras.filter((p) => p.unit === page && (p.block || clean(p.text))).length, alt: clean(at(deep(pickOne, 'docPr')[0], 'descr') ?? '').slice(0, 160) || undefined });
    } }
    for (const b of deep(pickOne, 'imagedata')) { const r = rels.get(b.getAttributeNS(R_NS, 'id') ?? at(b, 'id') ?? ''); if (r) pics.push({ unit: page, path: r.target }); }
    o.boxes.push(...deep(pickOne, 'txbxContent').filter((t) => !t.parentElement || !deepParent(t.parentElement, 'txbxContent', pickOne)));
  };
  const deepParent = (n: Element, name: string, stop: Element): boolean => { let p: Element | null = n; while (p && p !== stop) { if (ln(p) === name) return true; p = p.parentElement; } return false; };

  const cellText = (tc: Element): string => {
    const parts: string[] = [];
    for (const p of deep(tc, 'p')) { const o = fresh(); runs(p, o, false, styles.size); const t = clean(o.text.replace(/[\n\t]/g, ' ')); if (t) parts.push(t); }
    return parts.join(' / ');
  };

  const walk = (el: Element, inBox = false) => {
    for (const c of kids(el)) {
      const name = ln(c);
      if (name === 'p') {
        const pPr = kid(c, 'pPr');
        const st = styles.of(at(kid(pPr, 'pStyle'), 'val'));
        if (st.toc) continue;
        const before = page;
        const o = fresh();
        runs(c, o, st.bold, st.size);
        const numPr = kid(pPr, 'numPr');
        const num = numPr ? { id: at(kid(numPr, 'numId'), 'val') ?? '0', lvl: Number(at(kid(numPr, 'ilvl'), 'val') ?? 0) } : st.num;
        const outline = kid(pPr, 'outlineLvl') ? Number(at(kid(pPr, 'outlineLvl'), 'val')) + 1 : undefined;
        const level = st.level ?? (outline && outline < 10 ? outline : undefined);
        const size = [...o.sizes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? st.size;
        const allBold = o.chars > 0 && o.bold >= o.chars * 0.95;
        const hot = o.chars > 0 && o.hot >= o.chars * 0.95;
        // a page break in front of the text moves the text to the next page, one after it does not
        const unit = o.text.trim() && page > before && /^\s*$/.test(o.text.split(/\S/)[0] ?? '') ? page : before;
        const lines = o.text.split('\n').map((t) => t.replace(/\t+/g, '\t').trim()).filter(Boolean);
        const list = num && num.id !== '0' ? { depth: num.lvl, ...number(num.id, num.lvl) } : st.list && !level ? { depth: 0, num: false } : undefined;
        lines.forEach((raw, i) => {
          const text = raw.replace(/\t/g, raw.split('\t').length === 2 && raw.indexOf('\t') < 60 && !/[.:–—-]\s*\t/.test(raw) && raw.indexOf('\t') > 2 ? ' – ' : ' ');
          const keys = allBold ? undefined : o.keys.map((k) => clean(k).replace(/[:;,.]+$/, '')).filter((k) => k.length > 2 && k.length < 60 && letterCount(k) > 2 && text.includes(k));
          const under = hot ? [] : o.under.map((k) => clean(k)).filter((k) => letterCount(k) > 1 && text.includes(k));
          paras.push({ text, keys, size, bold: allBold, ...(hot ? { hot } : {}), ...(under.length ? { under } : {}), level: i === 0 ? level : undefined, list: i === 0 ? list : undefined, unit });
        });
        for (const b of o.boxes) walk(b, true);
        if (kid(pPr, 'sectPr') && !inBox && at(kid(kid(pPr, 'sectPr'), 'type'), 'val') !== 'continuous' && !paged) { /* section breaks move to a new page only when Word stored page breaks */ }
      } else if (name === 'tbl') {
        const rows = kids(c, 'tr').map((tr) => kids(tr, 'tc').concat(kids(tr, 'sdt').flatMap((s) => deep(s, 'tc'))).map(cellText)).filter((r) => r.some(Boolean));
        if (!rows.length) continue;
        // a one-column table is only a frame around text
        if (rows.every((r) => r.filter(Boolean).length <= 1)) { for (const tc of deep(c, 'tc')) if (!deepParent(tc.parentElement!, 'tc', c)) walk(tc, true); continue; }
        paras.push({ text: '', block: { t: 'table', rows }, unit: page });
      } else if (name === 'sdt') {
        const gallery = deep(c, 'docPartGallery')[0];
        if (/table of contents/i.test(at(gallery, 'val') ?? '')) continue;
        walk(kid(c, 'sdtContent') ?? c, inBox);
      } else if (['ins', 'customXml', 'smartTag', 'txbxContent', 'body'].includes(name)) walk(c, inBox);
      else if (name === 'oMathPara' || name === 'oMath') { const t = ommlToText(c); if (t) paras.push({ text: '', block: { t: 'math', text: t }, unit: page }); }
      else if (name === 'AlternateContent') { const o = fresh(); inside(c, o); for (const b of o.boxes) walk(b, true); }
    }
  };
  walk(body);

  const units = parasToUnits(paras);
  const warnings: string[] = [];
  const ocr = await readPictures(zip, pics, units, opts, warnings, 'page');
  const list: Unit[] = [...units.entries()].sort((a, b) => a[0] - b[0]).map(([n, blocks]) => ({ n, blocks, ...(ocr.has(n) ? { ocr: true } : {}) }));
  addPics(list, shown);
  const core = await zip.text('docProps/core.xml');
  const title = core ? clean(deep(parseXml(core), 'title')[0]?.textContent ?? '') : '';
  return { title: title || null, unitName: paged || list.length > 1 ? 'page' : 'section', units: list, warnings };
}

// ==================================================================== PowerPoint
/** Text of one DrawingML paragraph. */
function slidePara(p: Element): { text: string; keys: string[]; bold: boolean; hot: boolean; size?: number } {
  let text = '', bold = 0, chars = 0, hot = 0, size = 0;
  const keys: string[] = [];
  const walk = (el: Element) => {
    for (const c of kids(el)) {
      const n = ln(c);
      if (n === 'r' || n === 'fld') {
        if (n === 'fld' && /slidenum|datetime/i.test(at(c, 'type') ?? '')) continue;
        const pr = kid(c, 'rPr');
        let t = kid(c, 't')?.textContent ?? '';
        const base = Number(at(pr, 'baseline') ?? 0);
        if (base > 0) t = toSuper(t); else if (base < 0) t = toSub(t);
        const isBold = /^(1|true)$/.test(at(pr, 'b') ?? '');
        const letters = letterCount(t);
        chars += letters; if (isBold) bold += letters;
        size = Math.max(size, Number(at(pr, 'sz') ?? 0));
        if (isBold || /^(sng|dbl|heavy)$/.test(at(pr, 'u') ?? '') || (kid(pr, 'solidFill') ? deep(kid(pr, 'solidFill')!, 'srgbClr') : []).some((k) => !/^(0{6}|f{6})$/i.test(at(k, 'val') ?? '')) || kid(pr, 'highlight')) hot += letters;
        if (isBold && letters > 1) keys.push(keys.length && text.endsWith(keys[keys.length - 1]) ? keys.pop()! + t : t);
        text += t;
      } else if (n === 'br') text += '\n';
      else if (n === 'tab') text += ' ';
      else if (n === 'm' || n === 'oMathPara' || n === 'oMath') text += ` ${ommlToText(c)} `;
      else if (n === 'AlternateContent') { const o = kid(c, 'Choice') ?? kid(c, 'Fallback'); if (o) walk(o); }
    }
  };
  walk(p);
  const whole = chars > 0 && bold >= chars * 0.95;
  return { text, keys: whole ? [] : keys.map((k) => clean(k).replace(/[:;,.]+$/, '')).filter((k) => k.length > 2 && k.length < 60), bold: whole, hot: chars > 0 && hot >= chars * 0.95, size: size || undefined };
}

export async function readPptx(bytes: Uint8Array, opts: ReadOptions = {}): Promise<ParsedDoc> {
  const zip = await openZip(bytes);
  const pres = zip.names.find((n) => /^ppt\/presentation\.xml$/i.test(n));
  let order: string[] = [];
  let slideArea = 12_192_000 * 6_858_000;
  const sectionAt = new Map<number, string>();
  if (pres) {
    const doc = parseXml(await zip.text(pres));
    const rels = await relations(zip, pres);
    const ids: string[] = [];
    const size = deep(doc, 'sldSz')[0];
    if (Number(at(size, 'cx'))) slideArea = Number(at(size, 'cx')) * Number(at(size, 'cy'));
    for (const s of deep(doc, 'sldId')) {
      const rid = s.getAttributeNS(R_NS, 'id') || Array.from(s.attributes).find((a) => a.localName === 'id' && a.prefix)?.value || '';
      const t = rels.get(rid)?.target;
      if (t) { order.push(t); ids.push(s.getAttribute('id') ?? ''); }
    }
    // PowerPoint "sections" group the slides
    for (const s of deep(doc, 'section')) {
      const firstId = at(deep(s, 'sldId')[0], 'id');
      const i = ids.indexOf(firstId ?? '');
      const name = clean(at(s, 'name') ?? '');
      if (i >= 0 && name && !/^(default section|untitled section)$/i.test(name)) sectionAt.set(i, name);
    }
  }
  if (!order.length) order = zip.names.filter((n) => /^ppt\/slides\/slide\d+\.xml$/i.test(n)).sort((a, b) => Number(a.match(/(\d+)\.xml/)![1]) - Number(b.match(/(\d+)\.xml/)![1]));
  if (!order.length) throw new CannotRead('This PowerPoint file has no slides.', 'empty');

  const units = new Map<number, Block[]>();
  const pics: { unit: number; path: string }[] = [];
  const shown: FoundPic[] = [];

  const layoutType = new Map<string, string>();
  let deckTitle = '';
  for (let i = 0; i < order.length; i++) {
    throwIfAborted(opts.signal);
    opts.onProgress?.((i / order.length) * 0.5, `Slide ${i + 1} of ${order.length}`);
    const n = i + 1;
    const xml = await zip.text(order[i]);
    if (!xml) continue;
    const doc = parseXml(xml);
    const rels = await relations(zip, order[i]);
    const layout = [...rels.values()].find((r) => r.type === 'slideLayout')?.target ?? '';
    if (layout && !layoutType.has(layout)) layoutType.set(layout, at(parseXml(await zip.text(layout) || '<x/>').documentElement, 'type') ?? '');
    const kind = layoutType.get(layout) ?? '';
    const blocks: Block[] = [];
    let title = '';
    const tree = deep(doc, 'spTree')[0];

    const smartArt: string[] = [];
    const shape = async (el: Element): Promise<void> => {
      for (const s of kids(el)) {
        const name = ln(s);
        if (name === 'grpSp') { await shape(s); continue; }
        if (name === 'AlternateContent') { const c = kid(s, 'Choice') ?? kid(s, 'Fallback'); if (c) await shape(c); continue; }
        if (name === 'pic') {
          const r = rels.get(deep(s, 'blip').map((b) => at(b, 'embed')).find(Boolean) ?? '');
          if (r) {
            pics.push({ unit: n, path: r.target });
            const box = deep(s, 'ext').find((e) => at(e, 'cx'));
            const share = (Number(at(box, 'cx') ?? 0) * Number(at(box, 'cy') ?? 0)) / slideArea;
            // a picture as big as the slide next to text is the background
            const alt = clean(at(deep(s, 'cNvPr')[0], 'descr') ?? '');
            if (SHOWN.test(r.target) && (share > 0.05 || !box) && !(share > 0.92 && order.length > 3 && blocks.length > 1)) shown.push({ unit: n, ref: `zip:${r.target}`, after: 999, alt: /generated by|automatically|^picture \d+$/i.test(alt) ? undefined : alt.slice(0, 160) || undefined });
          }
          continue;
        }
        if (name === 'graphicFrame') {
          const tbl = deep(s, 'tbl')[0];
          if (tbl) {
            const rows = kids(tbl, 'tr').map((tr) => kids(tr, 'tc').map((tc) => deep(tc, 'p').map((p) => clean(slidePara(p).text)).filter(Boolean).join(' / '))).filter((r) => r.some(Boolean));
            if (rows.length) blocks.push({ t: 'table', rows });
          }
          const dm = rels.get(at(deep(s, 'relIds')[0], 'dm') ?? '')?.target;
          if (dm && !smartArt.includes(dm)) { smartArt.push(dm); blocks.push(...diagramBlocks(await zip.text(dm))); }
          continue;
        }
        if (name !== 'sp') continue;
        const ph = deep(kid(s, 'nvSpPr') ?? s, 'ph')[0];
        const type = ph ? at(ph, 'type') ?? 'body' : '';
        if (/^(sldNum|dt|ftr|hdr)$/.test(type)) continue;
        const body = kid(s, 'txBody');
        if (!body) continue;
        const ps = kids(body, 'p').map((p) => ({ p, ...slidePara(p) })).filter((x) => x.text.trim());
        if (!ps.length) continue;
        if (/^(title|ctrTitle)$/.test(type)) { title = clean(ps.map((x) => x.text.replace(/\n/g, ' ')).join(' ')); continue; }
        const isBody = !!ph && !/^(subTitle)$/.test(type);
        let auto = 0;
        ps.forEach((x, k) => {
          const pPr = kid(x.p, 'pPr');
          const depth = Number(at(pPr, 'lvl') ?? 0);
          const autoNum = kid(pPr, 'buAutoNum');
          const bullet = autoNum || kid(pPr, 'buChar') || (isBody && !kid(pPr, 'buNone'));
          auto = autoNum ? auto + 1 : 0;
          for (const raw of x.text.split('\n')) {
            const text = noBlank(starred(clean(raw)));
            if (!text) continue;
            const keys = x.keys.filter((q) => text.includes(q));
            const extra = { ...(keys.length ? { keys } : {}), ...(x.hot ? { hot: true } : {}) };
            // a bold line over normal text is a small heading inside the slide
            if (x.bold && !autoNum && text.length < 80 && !NUMBERED.test(text) && ps[k + 1] && !ps[k + 1].bold && !/[.;,]$/.test(text)) { blocks.push({ t: 'h', level: 4, text: text.replace(/:$/, '') }); continue; }
            if (bullet) blocks.push({ t: 'li', text, depth, num: !!autoNum, ...(autoNum ? { mark: listMark(Number(at(autoNum, 'startAt') ?? 1) + auto - 1, at(autoNum, 'type') ?? '') } : {}), ...extra });
            else blocks.push({ t: 'p', text, ...extra });
          }
        });
      }
    };
    if (tree) await shape(tree);

    const notesPath = [...rels.values()].find((r) => r.type === 'notesSlide')?.target;
    if (notesPath) {
      const notes = parseXml(await zip.text(notesPath) || '<x/>');
      for (const s of deep(notes, 'sp')) {
        if (at(deep(s, 'ph')[0], 'type') !== 'body') continue;
        for (const p of deep(s, 'p')) { const x = slidePara(p); for (const raw of x.text.split('\n')) { const text = clean(raw); if (letterCount(text) > 3) blocks.push({ t: 'p', text, ...(x.keys.length ? { keys: x.keys } : {}) }); } }
      }
    }
    if (sectionAt.has(i)) blocks.unshift({ t: 'h', level: 1, text: sectionAt.get(i)! });
    if (title) {
      const cover = kind === 'title' || kind === 'secHead' || (i === 0 && blocks.length <= 2);
      if (cover && i === 0) deckTitle = title;
      const head: Block = { t: 'h', level: cover ? 1 : 2, text: title };
      if (sectionAt.has(i)) blocks.splice(1, 0, head); else blocks.unshift(head);
    }
    units.set(n, blocks);
  }

  const warnings: string[] = [];
  const ocr = await readPictures(zip, pics, units, opts, warnings, 'slide');
  const core = await zip.text('docProps/core.xml');
  const meta = core ? clean(deep(parseXml(core), 'title')[0]?.textContent ?? '') : '';
  return {
    title: deckTitle || (/^(powerpoint presentation|slide 1|presentation\d*)$/i.test(meta) ? '' : meta) || null,
    unitName: 'slide', deck: true, units: addPics([...units.entries()].map(([n, blocks]): Unit => ({ n, blocks, ...(ocr.has(n) ? { ocr: true } : {}) })), shown), warnings,
  };
}

/** SmartArt: the boxes of a diagram as a nested list, in reading order. */
function diagramBlocks(xml: string): Block[] {
  if (!xml) return [];
  const doc = parseXml(xml);
  const text = new Map<string, string>();
  let rootId = '';
  for (const p of deep(doc, 'pt')) {
    const id = at(p, 'modelId') ?? '';
    const type = at(p, 'type') ?? 'node';
    if (type === 'doc') rootId = id;
    if (type !== 'node' && type !== 'asst') continue;
    text.set(id, clean(deep(p, 'p').map((x) => slidePara(x).text).join(' ')));
  }
  const childrenOf = new Map<string, { id: string; ord: number }[]>();
  for (const c of deep(doc, 'cxn')) {
    if ((at(c, 'type') ?? 'parOf') !== 'parOf') continue;
    const src = at(c, 'srcId') ?? '';
    childrenOf.set(src, [...(childrenOf.get(src) ?? []), { id: at(c, 'destId') ?? '', ord: Number(at(c, 'srcOrd') ?? 0) }]);
  }
  const out: Block[] = [];
  const seen = new Set<string>();
  const visit = (id: string, depth: number) => {
    for (const { id: k } of (childrenOf.get(id) ?? []).sort((a, b) => a.ord - b.ord)) {
      if (seen.has(k)) continue;
      seen.add(k);
      const t = text.get(k);
      if (t) out.push({ t: 'li', text: t, depth });
      visit(k, t ? depth + 1 : depth);
    }
  };
  visit(rootId, 0);
  for (const [id, t] of text) if (t && !seen.has(id)) out.push({ t: 'li', text: t, depth: 0 });
  return out;
}
