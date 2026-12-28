// Works out what a file really is from its contents first and its name second, so a renamed or
// extension-less file is still read correctly.
import { asciiAt, decodeText, looksLikeText } from './textKit';
import type { Detected, FileKind } from './types';
import { oleNames } from './ole';

const LABELS: Record<FileKind, string> = {
  pdf: 'PDF', docx: 'Word document', doc: 'Word document', odt: 'OpenDocument text', rtf: 'Rich text', pages: 'Pages document',
  pptx: 'PowerPoint slides', ppt: 'PowerPoint slides', odp: 'OpenDocument slides', keynote: 'Keynote slides',
  sheet: 'Spreadsheet', csv: 'Table (CSV)',
  text: 'Text', markdown: 'Markdown notes', html: 'Web page', mhtml: 'Saved web page', latex: 'LaTeX', code: 'Source code', xml: 'XML',
  json: 'JSON data', notebook: 'Jupyter notebook', subtitle: 'Subtitles',
  epub: 'E-book', fb2: 'E-book', mobi: 'Kindle book', xps: 'XPS document',
  eml: 'Email', msg: 'Outlook email',
  image: 'Picture', heic: 'iPhone photo', tiff: 'Scanned picture', svg: 'Drawing (SVG)',
  anki: 'Anki flashcards',
  zip: 'ZIP folder', archive: 'Compressed folder', gzip: 'Compressed file',
  audio: 'Audio recording', video: 'Video', link: 'Shortcut', onenote: 'OneNote page', locked: 'Locked Office file',
  program: 'Program', empty: 'Empty file', unknown: 'Unknown file',
};

const CODE_EXTS = new Set((
  'c h cpp hpp cc cxx hh cs java kt kts js mjs cjs ts tsx jsx py pyw rb php go rs swift m mm scala sh bash zsh ps1 psm1 bat cmd sql r jl lua pl pm '
  + 'dart vb vbs bas pas asm s v sv vhd vhdl css scss less yaml yml toml ini cfg conf cmake gradle groovy hs ml clj ex exs erl f f90 f95 proto graphql vue svelte gd ino tcl awk'
).split(' '));

const TEXT_KINDS: Record<string, FileKind> = {
  txt: 'text', text: 'text', log: 'text', asc: 'text', nfo: 'text', srt: 'subtitle', vtt: 'subtitle', sbv: 'subtitle', ass: 'subtitle', ssa: 'subtitle', lrc: 'subtitle',
  md: 'markdown', markdown: 'markdown', mdx: 'markdown', mkd: 'markdown', rmd: 'markdown', qmd: 'markdown',
  html: 'html', htm: 'html', xhtml: 'html', shtml: 'html', mht: 'mhtml', mhtml: 'mhtml',
  tex: 'latex', ltx: 'latex', latex: 'latex',
  csv: 'csv', tsv: 'csv', tab: 'csv', psv: 'csv',
  json: 'json', jsonl: 'json', ndjson: 'json', ipynb: 'notebook',
  xml: 'xml', opml: 'xml', rss: 'xml', atom: 'xml', fb2: 'fb2', ttml: 'xml', eml: 'eml', emlx: 'eml', rtf: 'rtf', svg: 'svg',
  gdoc: 'link', gsheet: 'link', gslides: 'link', gform: 'link', url: 'link', webloc: 'link', desktop: 'link',
};

const BY_EXT_BINARY: Record<string, FileKind> = {
  one: 'onenote', onepkg: 'onenote', gdoc: 'link', gsheet: 'link', gslides: 'link', lnk: 'link',
  mp3: 'audio', wav: 'audio', m4a: 'audio', aac: 'audio', ogg: 'audio', opus: 'audio', flac: 'audio', wma: 'audio', amr: 'audio',
  mp4: 'video', mov: 'video', mkv: 'video', avi: 'video', webm: 'video', wmv: 'video', m4v: 'video', '3gp': 'video', mpg: 'video', mpeg: 'video',
  exe: 'program', msi: 'program', dll: 'program', apk: 'program', dmg: 'program', iso: 'program', jar: 'program',
};

export const extOf = (name: string): string => name.toLowerCase().match(/\.([a-z0-9]{1,10})$/)?.[1] ?? '';

const made = (kind: FileKind, ext: string): Detected => ({ kind, ext, label: LABELS[kind] });
export const kindLabel = (kind: FileKind) => LABELS[kind];

/** ZIP files hold many formats; the names inside tell them apart. */
function fromZipNames(names: string[], ext: string): Detected {
  const has = (re: RegExp) => names.some((n) => re.test(n));
  if (has(/^word\/document\d*\.xml$/i) || (has(/^word\//i) && has(/^\[content_types\]\.xml$/i))) return made('docx', 'docx');
  if (has(/^ppt\/presentation\.xml$/i) || (has(/^ppt\//i) && has(/^\[content_types\]\.xml$/i))) return made('pptx', 'pptx');
  if (has(/^xl\/workbook\.(xml|bin)$/i)) return made('sheet', names.some((n) => /workbook\.bin$/i.test(n)) ? 'xlsb' : 'xlsx');
  if (has(/^META-INF\/container\.xml$/i) && has(/\.opf$/i)) return made('epub', 'epub');
  if (has(/^collection\.(anki2|anki21|anki21b)$/i)) return made('anki', 'apkg');
  if (has(/\.fpage$/i)) return made('xps', 'xps');
  if (has(/^(Index\.zip|Index\/.+\.iwa|index\.apxl|index\.xml)$/i) && (has(/\.iwa$/i) || has(/^Index\.zip$/i) || ['pages', 'key', 'numbers'].includes(ext))) {
    if (ext === 'numbers' || has(/^Index\/Tables\//i)) return ext === 'key' ? made('keynote', 'key') : ext === 'pages' ? made('pages', 'pages') : made('sheet', 'numbers');
    return ext === 'key' || has(/^Index\/Slide/i) ? made('keynote', 'key') : made('pages', 'pages');
  }
  if (has(/^content\.xml$/i)) {
    if (['ods', 'ots', 'fods'].includes(ext)) return made('sheet', 'ods');
    if (['odp', 'otp'].includes(ext)) return made('odp', 'odp');
    if (['odt', 'ott'].includes(ext)) return made('odt', 'odt');
  }
  if (names.filter((n) => !n.endsWith('/')).length === 1 && has(/\.fb2$/i)) return made('fb2', 'fb2');
  return made('zip', 'zip');
}

function fromOle(names: string[], ext: string): Detected {
  const has = (n: string) => names.some((x) => x.replace(/^.*\//, '').toLowerCase() === n.toLowerCase());
  if (has('EncryptedPackage')) return made('locked', ext || 'docx');
  if (has('WordDocument')) return made('doc', 'doc');
  if (has('PowerPoint Document')) return made('ppt', 'ppt');
  if (has('Workbook') || has('Book')) return made('sheet', 'xls');
  if (has('__properties_version1.0')) return made('msg', 'msg');
  return made('unknown', ext);
}

function fromMagic(b: Uint8Array, ext: string): Detected | null {
  const at = (i: number, ...v: number[]) => v.every((x, k) => b[i + k] === x);
  const s = (i: number, n: number) => asciiAt(b, i, n);
  if (s(0, 1024).includes('%PDF-')) return made('pdf', 'pdf');
  if (at(0, 0x89, 0x50, 0x4e, 0x47)) return made('image', 'png');
  if (at(0, 0xff, 0xd8, 0xff)) return made('image', 'jpg');
  if (s(0, 4) === 'GIF8') return made('image', 'gif');
  if (s(0, 4) === 'RIFF') {
    const k = s(8, 4);
    if (k === 'WEBP') return made('image', 'webp');
    if (k === 'WAVE') return made('audio', 'wav');
    if (k === 'AVI ') return made('video', 'avi');
  }
  if (s(0, 2) === 'BM' && b.length > 54 && at(6, 0, 0, 0, 0)) return made('image', 'bmp');
  if (at(0, 0x49, 0x49, 0x2a, 0) || at(0, 0x4d, 0x4d, 0, 0x2a)) return made('tiff', 'tif');
  if (s(4, 4) === 'ftyp') {
    const brand = s(8, 4).toLowerCase();
    if (/^(heic|heix|hevc|hevx|heim|heis|mif1|msf1)$/.test(brand)) return made(s(8, 40).toLowerCase().includes('avif') ? 'image' : 'heic', 'heic');
    if (/^avi[fs]$/.test(brand)) return made('image', 'avif');
    if (/^(m4a |m4b |m4p )$/.test(brand)) return made('audio', 'm4a');
    return made('video', ext || 'mp4');
  }
  if (at(0, 0x1a, 0x45, 0xdf, 0xa3)) return made('video', 'mkv');
  if (s(0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe6) === 0xe2 && ['mp3', 'mp2', ''].includes(ext))) return made('audio', 'mp3');
  if (s(0, 4) === 'OggS') return made('audio', 'ogg');
  if (s(0, 4) === 'fLaC') return made('audio', 'flac');
  if (s(0, 5) === '#!AMR') return made('audio', 'amr');
  if (at(0, 0x30, 0x26, 0xb2, 0x75, 0x8e, 0x66, 0xcf, 0x11)) return made(['wma'].includes(ext) ? 'audio' : 'video', ext || 'wmv');
  if (at(0, 0, 0, 1, 0xba) || at(0, 0, 0, 1, 0xb3)) return made('video', 'mpg');
  if (at(0, 0x1f, 0x8b)) return made('gzip', 'gz');
  if (at(0, 0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c)) return made('archive', '7z');
  if (s(0, 4) === 'Rar!') return made('archive', 'rar');
  if (s(0, 3) === 'BZh') return made('archive', 'bz2');
  if (at(0, 0xfd, 0x37, 0x7a, 0x58, 0x5a, 0)) return made('archive', 'xz');
  if (s(257, 5) === 'ustar') return made('archive', 'tar');
  if (s(60, 8) === 'BOOKMOBI' || s(60, 8) === 'TEXtREAd') return made('mobi', 'mobi');
  if (at(0, 0xe4, 0x52, 0x5c, 0x7b, 0x8c, 0xd8, 0xa7, 0x4d)) return made('onenote', 'one');
  if (at(0, 0x4c, 0, 0, 0, 1, 0x14, 2, 0)) return made('link', 'lnk');
  if (s(0, 15) === 'SQLite format 3') return made(['anki2', 'anki21'].includes(ext) ? 'anki' : 'unknown', 'sqlite');
  if (s(0, 2) === 'MZ' && !looksLikeText(b)) return made('program', ext || 'exe');
  return null;
}

/** Plain text can still be a web page, an email, subtitles… */
function fromText(b: Uint8Array, ext: string): Detected {
  const head = decodeText(b.subarray(0, 6000)).trimStart();
  const low = head.slice(0, 3000).toLowerCase();
  if (low.startsWith('{\\rtf')) return made('rtf', 'rtf');
  const byExt = TEXT_KINDS[ext];
  if (byExt === 'eml' || (/^(from|received|return-path|delivered-to|mime-version|message-id|date|subject|to|x-[\w-]+):\s/i.test(head) && /^(mime-version|content-type|message-id):\s/im.test(head))) {
    if (byExt === 'mhtml' || (/content-type:\s*multipart\/related/i.test(head) && /snapshot-content-location|<saved by|text\/html/i.test(head) && byExt !== 'eml')) return made('mhtml', 'mhtml');
    return made('eml', 'eml');
  }
  if (byExt) return byExt === 'xml' && low.includes('<fictionbook') ? made('fb2', 'fb2') : made(byExt, ext);
  if (CODE_EXTS.has(ext)) return made('code', ext);
  if (/^<!doctype html|^<html[\s>]/.test(low) || (/<(body|head|div|p|h1|table)[\s>]/.test(low) && low.startsWith('<') && !low.startsWith('<?xml'))) return made('html', 'html');
  if (low.startsWith('<?xml') || /^<[a-z][\w:-]*(\s[^>]*)?>/.test(low)) {
    if (low.includes('<fictionbook')) return made('fb2', 'fb2');
    if (low.includes('<svg')) return made('svg', 'svg');
    if (low.includes('<html')) return made('html', 'html');
    return made('xml', 'xml');
  }
  if (low.startsWith('webvtt') || /^\d+\r?\n\d{1,2}:\d{2}:\d{2}[,.]\d{3}\s*-->/.test(low)) return made('subtitle', 'srt');
  if (/\\documentclass|\\begin\{document\}/.test(head)) return made('latex', 'tex');
  if (/^[[{]/.test(head)) {
    try {
      const j = JSON.parse(decodeText(b));
      return made(j && typeof j === 'object' && Array.isArray((j as any).cells) && 'nbformat' in j ? 'notebook' : 'json', 'json');
    } catch { /* not JSON */ }
  }
  if (/^\[internetshortcut\]/.test(low)) return made('link', 'url');
  if (/^#{1,4} \S/m.test(head) && /(\*\*|^[-*] |^\d+\. |```)/m.test(head)) return made('markdown', 'md');
  return made('text', ext || 'txt');
}

/** The names of the entries inside a ZIP or old Office file, read without unpacking it. */
export async function detectFile(name: string, bytes: Uint8Array): Promise<Detected> {
  const ext = extOf(name);
  if (!bytes.length) return made('empty', ext);
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 3 || bytes[2] === 5 || bytes[2] === 7)) {
    const { zipNames } = await import('./zip');
    const names = await zipNames(bytes);
    if (names) {
      const d = fromZipNames(names, ext);
      // OpenDocument files say what they are in a small "mimetype" entry
      if (d.kind === 'zip' && names.includes('mimetype') && names.includes('content.xml')) {
        const { openZip } = await import('./zip');
        const mt = await (await openZip(bytes)).text('mimetype');
        if (/spreadsheet/.test(mt)) return made('sheet', 'ods');
        if (/presentation/.test(mt)) return made('odp', 'odp');
        if (/text/.test(mt)) return made('odt', 'odt');
      }
      if (d.kind === 'zip' && ext === 'apk') return made('program', 'apk');
      return d;
    }
    return made('zip', 'zip');
  }
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) {
    const names = oleNames(bytes);
    return fromOle(names, ext);
  }
  const magic = fromMagic(bytes, ext);
  if (magic) return magic;
  if (looksLikeText(bytes)) return fromText(bytes, ext);
  if (BY_EXT_BINARY[ext]) return made(BY_EXT_BINARY[ext], ext);
  // spreadsheets in old binary formats without a container (dBase, Lotus, SYLK)
  if (['wk1', 'wk3', 'wk4', 'wks', 'dbf', 'xls', 'xlw', 'qpw', 'wb1', 'wb2'].includes(ext)) return made('sheet', ext);
  return made('unknown', ext);
}

/** Icon name (components/PixelIcon) for a file type. */
export function kindIcon(ext: string): string {
  const e = ext.toLowerCase();
  return ICON[e] ?? 'doc';
}
const ICON: Record<string, string> = Object.fromEntries(Object.entries({
  pdf: 'pdf xps oxps',
  slides: 'pptx ppt pptm ppsx pps potx odp otp key',
  sheet: 'xlsx xls xlsm xlsb xltx ods ots numbers csv tsv tab dbf',
  image: 'png jpg jpeg jfif gif webp bmp avif heic heif tif tiff svg',
  cards: 'apkg colpkg anki2 anki21 sqlite',
  library: 'epub mobi azw azw3 fb2 prc',
  web: 'html htm xhtml mhtml mht xml',
  mail: 'eml msg emlx',
  zip: 'zip rar 7z gz tgz tar bz2 xz',
  music: 'mp3 wav m4a ogg flac aac opus wma mp4 mov mkv avi webm',
}).flatMap(([icon, list]) => list.split(' ').map((x) => [x, icon])));
