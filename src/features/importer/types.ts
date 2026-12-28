// What every file reader produces: the same simple outline of headings, paragraphs, lists and tables,
// no matter if the file was a PDF, a slide deck, a spreadsheet or a photo of notes.

/** Goes up when the readers learn to read what they could not read before. 2: scanned books with fax, JBIG2 and JPEG 2000 pages. */
export const READER = 2;

export type Block =
  | { t: 'h'; level: number; text: string }
  /** keys: words the author emphasised inside the paragraph (bold, highlighted): likely key terms */
  | { t: 'p'; text: string; keys?: string[]; under?: string[]; hot?: boolean; /** a footnote */ note?: boolean; /** the number of the exercise of a textbook this belongs to ("2.4") */ task?: string }
  /** mark: the number or letter in front of an item ("1.", "B.") when it is not part of the text;
   *  under: underlined words; hot: the whole line stands out (bold, colour, underline), as the right choice of a quiz often does */
  | { t: 'li'; text: string; depth: number; num?: boolean; mark?: string; keys?: string[]; under?: string[]; hot?: boolean; task?: string }
  | { t: 'table'; rows: string[][]; task?: string }
  | { t: 'code'; text: string; lang?: string }
  | { t: 'math'; text: string }
  /** a piece of the page that stands here: a formula on its own line (eq: its number, or '') or a figure (alt: its caption) */
  | { t: 'pic'; ref: string; alt?: string; eq?: string; task?: string; /** what the recognition made of a formula: only good for comparing */ say?: string; /** its sign while a reviewer is made (see utils/cuts) */ sign?: string };

/** A picture inside the file. ref: "page:12" (the whole page) or "zip:word/media/image1.png". */
export interface Pic {
  ref: string;
  /** how many blocks of the page come before it */
  after: number;
  alt?: string;
}

/** One page, slide, sheet, chapter or part of a file. */
export interface Unit {
  /** 1-based number shown in citations */
  n: number;
  /** name of a sheet or chapter, when it has one */
  label?: string;
  blocks: Block[];
  /** read with text recognition, so it may contain small mistakes */
  ocr?: boolean;
  pics?: Pic[];
}

/** A ready-made question/answer pair found in the file (flashcard decks, "term | definition" sheets). */
export interface Card {
  front: string;
  back: string;
  unit?: number;
  /** a cloze card: the front has ___ blanks and these are the hidden words */
  blanks?: string[];
  tag?: string;
}

/** A complete question found in the file (a quiz with choices, true/false, an exported question bank). */
export interface FoundQuestion {
  type: 'multiple_choice' | 'true_false' | 'identification' | 'enumeration' | 'fill_blank' | 'short_answer' | 'problem_solving';
  prompt: string;
  choices?: string[];
  /** index of the right choice, or the answer text; undefined when the file has no answer key for it */
  answer?: number | boolean | string | string[];
  accept?: string[];
  explanation?: string;
  unit?: number;
  tag?: string;
}

/** A word from the index of a book, with the pages of the file it stands on. */
export interface BookTerm { term: string; /** the entry it belongs to ("energy" under "Conservation laws") */ of?: string; pages: number[] }

export type UnitName = 'page' | 'slide' | 'sheet' | 'chapter' | 'section' | 'part' | 'message';

export interface ParsedDoc {
  title: string | null;
  unitName: UnitName;
  units: Unit[];
  /** how many pages the file has; some of them may be empty and are not in `units` */
  pages?: number;
  /** made like slides: every page has its own title */
  deck?: boolean;
  cards?: Card[];
  questions?: FoundQuestion[];
  /** the index of a book */
  terms?: BookTerm[];
  /** the headings come from the contents pages of the book: none has to be guessed */
  sure?: boolean;
  /** only the beginning of a long scan, the rest is still being read; book: its contents pages promise more chapters */
  part?: { book: boolean };
  warnings: string[];
}

/** A file found inside another file (a ZIP, an email attachment). */
export interface InnerFile { name: string; bytes: Uint8Array; /** it is in the folder, but could not be unpacked */ broken?: boolean }

export interface ReadOptions {
  /** read text inside pictures and scanned pages (on this device) */
  ocr?: boolean;
  onProgress?: (fraction: number, note?: string) => void;
  /** asked when a file is locked; return null to give up */
  password?: (reason: 'needed' | 'wrong') => Promise<string | null>;
  signal?: AbortSignal;
  /** identifies the content of the file: scanned pages that were read before need not be read again */
  hash?: string;
  /** a long scan: called now and then with everything up to the page that was read last, so that studying can begin early */
  onPart?: (doc: ParsedDoc, done: number, total: number, type?: Detected) => Promise<void>;
  /** before a scanned page is read, with the number of pages that are left: a chance to read a shorter file first */
  between?: (left: number) => Promise<void>;
}

export type FileKind =
  | 'pdf' | 'docx' | 'doc' | 'odt' | 'rtf' | 'pages'
  | 'pptx' | 'ppt' | 'odp' | 'keynote'
  | 'sheet' | 'csv'
  | 'text' | 'markdown' | 'html' | 'mhtml' | 'latex' | 'code' | 'xml' | 'json' | 'notebook' | 'subtitle'
  | 'epub' | 'fb2' | 'mobi' | 'xps'
  | 'eml' | 'msg'
  | 'image' | 'heic' | 'tiff' | 'svg'
  | 'anki'
  | 'zip' | 'archive' | 'gzip'
  | 'audio' | 'video' | 'link' | 'onenote' | 'locked' | 'program' | 'empty' | 'unknown';

export interface Detected {
  kind: FileKind;
  /** the extension the content really has (a renamed file is still read correctly) */
  ext: string;
  /** what to call this file type on screen */
  label: string;
}

/** Thrown for files that cannot be read; the message is shown to the student as it is. */
export class CannotRead extends Error {
  constructor(message: string, readonly reason: 'unsupported' | 'locked' | 'empty' | 'damaged' | 'cancelled' = 'unsupported') {
    super(message);
    this.name = 'CannotRead';
  }
}

export function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw new CannotRead('Import cancelled.', 'cancelled');
}
