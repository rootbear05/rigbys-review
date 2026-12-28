// One door for every file: finds out what it is and hands it to the right reader.
import type { Block, Detected, InnerFile, ParsedDoc, ReadOptions } from './types';
import { CannotRead, throwIfAborted } from './types';
import { detectFile } from './detect';
import { decodeText, letterCount } from './textKit';
import { cutLong } from './structure';
import { DAMAGED, partsLost } from './zip';

export interface ReadResult { type: Detected; doc?: ParsedDoc; inner?: InnerFile[]; /** files of a very full folder that were not taken */ left?: number }

/** Everything the "add files" window should offer first (any other file can be picked too). */
export const ACCEPT = [
  '.pdf', '.docx', '.doc', '.pptx', '.ppt', '.xlsx', '.xls', '.odt', '.odp', '.ods', '.rtf', '.txt', '.md', '.html', '.htm', '.mhtml', '.epub', '.mobi', '.azw3', '.fb2', '.csv', '.tsv',
  '.json', '.ipynb', '.tex', '.xml', '.srt', '.vtt', '.eml', '.msg', '.apkg', '.zip', '.rar', '.7z', '.png', '.jpg', '.jpeg', '.webp', '.heic', '.tif', '.tiff', '.bmp', '.gif',
];

export const textOfBlock = (b: Block): string => (b.t === 'pic' ? '' : 'text' in b ? b.text : b.rows.map((r) => r.join(' | ')).join('\n'));
export const lettersIn = (d: ParsedDoc) => d.units.reduce((n, u) => n + u.blocks.reduce((m, b) => m + letterCount(textOfBlock(b)), 0), 0) + (d.questions ?? []).reduce((n, q) => n + letterCount(q.prompt), 0);

/** Photos of notes: every picture becomes one page of the same document. */
export async function readPictures(files: InnerFile[], opts: ReadOptions = {}): Promise<ParsedDoc> {
  const { readImage } = await import('./readers/image');
  const units: ParsedDoc['units'] = [];
  let unread = 0;
  for (const [i, f] of files.entries()) {
    throwIfAborted(opts.signal);
    const tell = (x: number) => opts.onProgress?.((i + x) / files.length, `Reading picture ${i + 1} of ${files.length}`);
    tell(0);
    try {
      const type = await detectFile(f.name, f.bytes);
      const d = await readImage(f.bytes, type.kind, { ...opts, onProgress: tell });
      for (const u of d.units) units.push({ ...u, n: units.length + 1, pics: [{ ref: `zip:${f.name}`, after: u.blocks.length }] });
      if (!d.units.some((u) => u.blocks.length)) unread++;
    } catch (e) { if (e instanceof CannotRead && e.reason === 'cancelled') throw e; unread++; }
  }
  if (!units.length) throw new CannotRead('None of these pictures could be opened. Save them as JPG or PNG and try again.', 'damaged');
  const warnings = [unread === files.length ? 'No readable text was found, so these are only kept as pictures. Straight, sharp photos of printed text work best.' : unread ? `${unread} of ${files.length} pictures could not be read (handwriting, a drawing or a blurry photo), so they are only shown as pictures.` : 'The text was read from pictures, so check for small mistakes.'];
  return { title: null, unitName: 'page', units, warnings };
}

const EXPORT = 'Open it there, export it as PDF or Word, then import that file.';

export async function readFile(name: string, bytes: Uint8Array, opts: ReadOptions = {}): Promise<ReadResult> {
  try { return await readAny(name, bytes, opts); } catch (e) {
    if (e instanceof RangeError && /call stack/i.test(e.message)) throw new CannotRead('This file is put together in an unusual way (parts inside parts, thousands of levels deep), so it could not be read.', 'damaged');
    throw e;
  }
}

async function readAny(name: string, bytes: Uint8Array, given: ReadOptions): Promise<ReadResult> {
  const type = await detectFile(name, bytes);
  const opts: ReadOptions = given.onPart ? { ...given, onPart: (d, done, total) => given.onPart!(cutLong(d), done, total, type) } : given;
  const doc = async (d: ParsedDoc | Promise<ParsedDoc>): Promise<ReadResult> => {
    const r = cutLong(await d);
    const lost = partsLost(bytes);
    // pages that cannot be read as text can still be shown as pictures
    if (lettersIn(r) < 3 && !r.cards?.length && !r.questions?.length && !r.units.some((u) => u.pics?.length)) throw lost ? new CannotRead(DAMAGED, 'damaged') : new CannotRead(r.warnings.find((w) => /picture/i.test(w)) ?? 'No text was found in this file.', 'empty');
    return { type, doc: lost ? { ...r, warnings: [...r.warnings, 'A part of this file is damaged and could not be read, so something may be missing. Compare it with the original.'] } : r };
  };
  switch (type.kind) {
    case 'pdf': return doc((await import('./readers/pdf')).readPdf(bytes, opts));
    case 'docx': return doc((await import('./readers/office')).readDocx(bytes, opts));
    case 'pptx': return doc((await import('./readers/office')).readPptx(bytes, opts));
    case 'doc': return doc((await import('./readers/legacy')).readDoc(bytes));
    case 'ppt': return doc((await import('./readers/legacy')).readPpt(bytes));
    case 'odt': return doc((await import('./readers/odf')).readOdt(bytes, opts));
    case 'odp': return doc((await import('./readers/odf')).readOdp(bytes));
    case 'rtf': return doc((await import('./readers/rtf')).readRtf(bytes));
    case 'sheet': return doc((await import('./readers/sheet')).readSheet(bytes, type.ext));
    case 'csv': return doc((await import('./readers/sheet')).readCsv(bytes));
    case 'text': return doc((await import('./readers/text')).readText(bytes));
    case 'markdown': return doc((await import('./readers/text')).readMarkdown(bytes));
    case 'latex': return doc((await import('./readers/text')).readLatex(bytes));
    case 'subtitle': return doc((await import('./readers/text')).readSubtitles(bytes));
    case 'code': return doc((await import('./readers/text')).readCode(bytes, type.ext));
    case 'json': return doc((await import('./readers/text')).readJson(bytes));
    case 'notebook': return doc((await import('./readers/text')).readNotebook(bytes));
    case 'xml': {
      const { fromFlatPackage, openZip } = await import('./zip');
      const flat = await fromFlatPackage(decodeText(bytes));
      if (flat) { const o = await import('./readers/office'); return doc((await openZip(flat)).has('ppt/presentation.xml') ? o.readPptx(flat, opts) : o.readDocx(flat, opts)); }
      const { htmlToBlocks, parseHtml } = await import('./readers/html');
      return doc((await import('./readers/text')).readXml(bytes, (h) => htmlToBlocks(parseHtml(h).body)));
    }
    case 'html': return doc((await import('./readers/html')).readHtml(bytes));
    case 'mhtml': return doc((await import('./readers/email')).readMhtml(bytes));
    case 'epub': return doc((await import('./readers/ebook')).readEpub(bytes));
    case 'fb2': return doc((await import('./readers/ebook')).readFb2(bytes));
    case 'mobi': return doc((await import('./readers/ebook')).readMobi(bytes));
    case 'xps': return doc((await import('./readers/ebook')).readXps(bytes));
    case 'anki': return doc((await import('./readers/anki')).readAnki(bytes));
    case 'eml': case 'msg': {
      const m = await import('./readers/email');
      const r = type.kind === 'eml' ? m.readEml(bytes) : await m.readMsg(bytes);
      const enough = lettersIn(r.doc) >= 40;
      if (!enough && !r.inner.length) throw new CannotRead('This email has no readable text.', 'empty');
      return { type, doc: enough ? cutLong(r.doc) : undefined, inner: r.inner };
    }
    case 'image': case 'heic': case 'tiff': return doc((await import('./readers/image')).readImage(bytes, type.kind, opts));
    case 'svg': {
      const texts = Array.from(new DOMParser().parseFromString(decodeText(bytes), 'image/svg+xml').getElementsByTagNameNS('*', 'text')).map((t) => (t.textContent ?? '').trim()).filter(Boolean);
      if (letterCount(texts.join(' ')) > 20) return doc({ title: null, unitName: 'section', units: [{ n: 1, blocks: texts.map((t) => ({ t: 'p', text: t })) }], warnings: [] });
      return doc((await import('./readers/image')).readImage(bytes, 'svg', opts));
    }
    case 'zip': case 'archive': case 'gzip': {
      const { MAX_FILES, unpack } = await import('./readers/archive');
      const inner = await unpack(bytes, type.kind, name.split('/').pop() ?? name, opts.password);
      return { type, inner: inner.slice(0, MAX_FILES), ...(inner.length > MAX_FILES ? { left: inner.length - MAX_FILES } : {}) };
    }
    case 'pages': case 'keynote': {
      // Apple files carry a PDF or picture preview of themselves
      const { openZip } = await import('./zip');
      const zip = await openZip(bytes);
      const pdf = zip.names.find((n) => /preview\.pdf$/i.test(n));
      if (pdf) return doc((await import('./readers/pdf')).readPdf((await zip.bytes(pdf))!, opts));
      throw new CannotRead(`${type.label} files keep their text in a private Apple format. ${EXPORT}`);
    }
    case 'onenote': throw new CannotRead(`OneNote pages can only be opened by OneNote. ${EXPORT}`);
    case 'locked': throw new CannotRead('This file is locked with a password. Open it, save a copy without the password, then import that copy.', 'locked');
    case 'link': throw new CannotRead('This is only a shortcut, not the document itself. Open it, download the document (PDF or Word), then import that.');
    case 'audio': case 'video': throw new CannotRead(`${type.label === 'Video' ? 'Videos' : 'Recordings'} have no text to read. Import the transcript or the subtitles (.srt, .vtt or .txt) instead.`);
    case 'program': throw new CannotRead('This is a program, not something to study.');
    case 'empty': throw new CannotRead('This file is empty (0 bytes). Try downloading it again.', 'empty');
    default:
      if (type.ext === 'sqlite') throw new CannotRead('This looks like a backup of this app. Restore it in Settings › Data & backup.', 'empty');
      if (ACCEPT.includes(`.${type.ext}`)) throw new CannotRead(`This file is damaged: what is inside is not a .${type.ext} file. Try downloading or saving it again.`, 'damaged');
      throw new CannotRead(`Nothing readable was found in this type of file${type.ext ? ` (.${type.ext})` : ''}. If you can open it, save it as PDF, Word or text and import that.`);
  }
}
