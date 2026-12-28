// Collects files from a drop, a folder, the clipboard or a file dialog, and guesses the subject they belong to.
import { titleFromName } from './textKit';

export interface Incoming {
  name: string;
  /** folders in front of the name, "Biology/Week 1/cells.pdf" */
  rel: string;
  size: number;
  mtime: number;
  load: () => Promise<Uint8Array>;
}

/** Files that come along with folders but are nothing to study. */
export const IGNORED = /^(\.|~\$|thumbs\.db$|desktop\.ini$|readme(\.(md|txt))?$)|\.(tmp|part|crdownload|lnk|ini|ds_store)$/i;

export const fromFile = (file: File, rel = file.webkitRelativePath || file.name): Incoming => ({
  name: file.name, rel, size: file.size, mtime: file.lastModified, load: async () => new Uint8Array(await file.arrayBuffer()),
});
export const fromBytes = (name: string, bytes: Uint8Array): Incoming => ({ name, rel: name, size: bytes.length, mtime: Date.now(), load: async () => bytes });

type Entry = { isFile: boolean; isDirectory: boolean; name: string; file?: (ok: (f: File) => void, no: (e: unknown) => void) => void; createReader?: () => { readEntries: (ok: (e: Entry[]) => void, no: (e: unknown) => void) => void } };

/** Everything that was dropped, folders included. Call it right in the drop event: the list is empty afterwards. */
export function fromDrop(data: DataTransfer): Promise<Incoming[]> {
  const roots: (Entry | File)[] = [];
  for (const item of Array.from(data.items ?? [])) {
    if (item.kind !== 'file') continue;
    const entry = (item as any).webkitGetAsEntry?.() as Entry | null;
    const file = entry?.isDirectory ? null : item.getAsFile();
    if (entry?.isDirectory) roots.push(entry); else if (file) roots.push(file);
  }
  if (!roots.length) roots.push(...Array.from(data.files ?? []));
  return (async () => {
    const out: Incoming[] = [];
    const walk = async (e: Entry, path: string): Promise<void> => {
      if (out.length > 2000) return;
      if (e.isFile) { if (!IGNORED.test(e.name)) { const f = await new Promise<File>((ok, no) => e.file!(ok, no)); out.push(fromFile(f, `${path}${e.name}`)); } return; }
      const reader = e.createReader!();
      // a folder is handed over in parts of 100 entries
      for (;;) {
        const part = await new Promise<Entry[]>((ok, no) => reader.readEntries(ok, no));
        if (!part.length) break;
        for (const x of part) if (!x.isDirectory || !/^(\.|__MACOSX$|node_modules$)/.test(x.name)) await walk(x, `${path}${e.name}/`);
      }
    };
    for (const r of roots) if (r instanceof File) out.push(fromFile(r, r.name)); else await walk(r, '');
    return out;
  })();
}

/** folder names that say which part of a subject it is, not which subject */
export const PART = /^(\W*\d+\W*|(week|wk|module|mod|unit|lesson|chapter|chap|part|lecture|lec|topic|day|session|quarter|term|semester|sem|quiz|quizzes|exam|exams|midterms?|finals?|prelims?|test|tests)\b.*|pdfs?|docs?|documents|slides?|ppts?|pptx|powerpoints?|notes|readings?|handouts?|references?|materials?|modules|lessons|lectures|activities|assignments?|homework|images?|pictures|photos|scans?|files|new folder.*|downloads?|desktop)$/i;

/** The subject of each file, from the folders it was in. Nothing for files that were added by themselves. */
export function subjectsOf(files: { rel: string }[]): (string | null)[] {
  const parts = files.map((f) => f.rel.split('/').filter(Boolean).slice(0, -1));
  // "School/Biology/…" and "School/Chemistry/…": the second level names the subjects
  const under = new Map<string, string[][]>();
  for (const p of parts) if (p.length) under.set(p[0], [...(under.get(p[0]) ?? []), p]);
  return parts.map((p) => {
    if (!p.length) return null;
    const all = under.get(p[0])!;
    const seconds = new Set(all.map((x) => x[1]).filter(Boolean));
    const second = all.every((x) => x.length > 1) && [...seconds].every((x) => !PART.test(x)) && (seconds.size > 1 || PART.test(p[0]));
    const name = second ? p[1] : p[0];
    return PART.test(name) ? null : cleanSubject(name);
  });
}
export const cleanSubject = (s: string) => s.replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);

/** a first name for the subject of a single file: "BIO101_Cell_Notes_v2.pdf" → "Cell Notes" is better than nothing */
export function subjectFromName(name: string): string {
  const t = titleFromName(name)
    .replace(/\b(answer keys?|long (test|quiz|exam)|short (test|quiz)|study guide|pagsusulit( sa)?|with answers?|final|finals|midterms?|prelims?|draft|copy|v\d+|notes?|handouts?|slides?|ppt|reviewers?|review|modules?|lessons?|lectures?|chapters?|units?|weeks?|day|quiz(zes)?|exams?|examination|test|tests|answers?|answered|matching|worksheets?|exercises?|activity|activities|part|kabanata|aralin|yunit|modyul)\b[\s.:#-]*(?:\d{1,3}(?:\.\d+)*(?![\p{L}\d])|(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|i{1,3}|iv|vi{0,3}|ix|x|isa|dalawa|tatlo|apat|lima|anim|pito|walo|siyam|sampu)\b)?/giu, ' ')
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N})]+$/gu, '').replace(/^(?!1\d{3}\b)\d+(?![\p{L}\d])[^\p{L}]*/u, '').replace(/^(with|and|for|in|on|of|to|sa|ng)\s+/i, '').replace(/\s+/g, ' ').trim();
  const s = cleanSubject(t.length >= 3 ? t : titleFromName(name));
  return s && s === s.toLowerCase() ? s[0].toUpperCase() + s.slice(1) : s;
}
