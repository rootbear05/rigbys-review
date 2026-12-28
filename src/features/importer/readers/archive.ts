// ZIP, RAR, 7z, TAR and GZ folders: unpacked here, and every file inside is imported by itself.
import type { FileKind, InnerFile } from '../types';
import { CannotRead } from '../types';
import { asciiAt, clean, decodeText } from '../textKit';
import { openZip, zipIsLocked } from '../zip';

/** Files that come along with folders but hold nothing to study. */
const JUNK = /(^|\/)(__MACOSX|\.git|node_modules|\.idea|\.vscode)(\/|$)|(^|\/)(\.[^/]+|thumbs\.db|desktop\.ini|~\$[^/]*)$|\.(exe|dll|msi|class|pyc|o|obj|lib|so|dylib|ttf|otf|woff2?|ico|lnk|css|map|lock)$/i;
/** more files than this are not taken out of one folder at once (the import window says so) */
export const MAX_FILES = 300;

export function untar(b: Uint8Array): InnerFile[] {
  const out: InnerFile[] = [];
  let p = 0, longName = '';
  while (p + 512 <= b.length && b[p]) {
    const text = (i: number, n: number) => decodeText(b.subarray(p + i, p + i + n)).replace(/\0[\s\S]*$/, '');
    const size = parseInt(text(124, 12).trim(), 8) || 0;
    const type = String.fromCharCode(b[p + 156] || 48);
    const prefix = asciiAt(b, p + 257, 5) === 'ustar' ? text(345, 155) : '';
    const data = b.subarray(p + 512, p + 512 + size);
    if (type === 'L') longName = decodeText(data).replace(/\0[\s\S]*$/, '');
    else if (type === 'x') longName = /\d+ path=(.+)\n/.exec(decodeText(data))?.[1] ?? longName;
    else { if (type === '0') out.push({ name: longName || (prefix ? `${prefix}/${text(0, 100)}` : text(0, 100)), bytes: data.slice() }); longName = ''; }
    p += 512 + Math.ceil(size / 512) * 512;
  }
  return out;
}

export async function gunzip(b: Uint8Array): Promise<Uint8Array> {
  try { return new Uint8Array(await new Response(new Blob([b as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); } catch { throw new CannotRead('This compressed file is damaged and could not be opened.', 'damaged'); }
}

const LOCKED = 'This folder is locked with a password. Unpack it on your computer first, then import the files inside.';

/** RAR, 7z, bz2, xz and locked ZIPs: opened by a small engine shipped with the app (public/engines/archive). */
async function otherArchive(bytes: Uint8Array, name: string, locked: boolean, password?: (r: 'needed' | 'wrong') => Promise<string | null>): Promise<InnerFile[]> {
  if (!locked) return withEngine(bytes, name, null);
  for (let tries = 0; ; tries++) {
    const p = password ? await password(tries ? 'wrong' : 'needed') : null;
    if (p === null) throw new CannotRead(LOCKED, 'locked');
    try { return await withEngine(bytes, name, p); } catch (e) { if (tries >= 4) throw e; }
  }
}

async function withEngine(bytes: Uint8Array, name: string, password: string | null): Promise<InnerFile[]> {
  const { Archive } = await import('libarchive.js');
  Archive.init({ workerUrl: new URL(`${import.meta.env.BASE_URL}engines/archive/worker-bundle.js`, document.baseURI).href });
  let ar: Awaited<ReturnType<typeof Archive.open>> | null = null;
  try {
    ar = await Archive.open(new File([bytes as BlobPart], name));
    if (password !== null) await ar.usePassword(password);
    const list = (await ar.getFilesArray()) as { file: { name: string; extract: () => Promise<File> }; path: string }[];
    // RAR and 7z hide even the names of their files behind the password
    if (!list.length) throw new CannotRead('This folder is empty, damaged or locked with a password. Unpack it on your computer first, then import the files inside.', 'locked');
    const out: InnerFile[] = [];
    let last: unknown = null;
    for (const e of list) {
      const path = `${e.path ?? ''}${e.file.name}`;
      if (JUNK.test(path)) continue;
      if (out.length >= MAX_FILES) { out.push({ name: path, bytes: new Uint8Array(), broken: true }); continue; }
      // one damaged file must not cost the others
      try { out.push({ name: path, bytes: new Uint8Array(await (await e.file.extract()).arrayBuffer()) }); } catch (x) { last = x; out.push({ name: path, bytes: new Uint8Array(), broken: true }); }
    }
    if (last && out.every((f) => f.broken)) throw last;
    return out;
  } catch (e) {
    if (e instanceof CannotRead) throw e;
    throw new CannotRead('This compressed folder could not be opened. Unpack it on your computer, then import the files inside.', 'damaged');
  } finally { await ar?.close().catch(() => undefined); }
}

export async function unpack(bytes: Uint8Array, kind: FileKind, name: string, password?: (r: 'needed' | 'wrong') => Promise<string | null>): Promise<InnerFile[]> {
  let files: InnerFile[];
  if (kind === 'gzip') {
    const inner = await gunzip(bytes);
    files = asciiAt(inner, 257, 5) === 'ustar' ? untar(inner) : [{ name: name.replace(/\.(gz|gzip)$/i, '').replace(/\.tgz$/i, '.tar') || 'file', bytes: inner }];
  } else if (kind === 'zip' && zipIsLocked(bytes)) files = await otherArchive(bytes, name, true, password);
  else if (kind === 'zip') {
    const zip = await openZip(bytes);
    files = [];
    for (const n of zip.names) {
      if (JUNK.test(n)) continue;
      const b = files.length < MAX_FILES ? await zip.bytes(n) : null;
      if (!b) files.push({ name: n, bytes: new Uint8Array(), broken: true }); else if (b.length) files.push({ name: n, bytes: b });
    }
  } else if (asciiAt(bytes, 257, 5) === 'ustar') files = untar(bytes);
  else files = await otherArchive(bytes, name, false);
  files = files.filter((f) => (f.bytes.length || f.broken) && !JUNK.test(f.name)).map((f) => ({ ...f, name: f.name.replace(/\\/g, '/').split('/').map(clean).filter(Boolean).join('/') }));
  if (!files.length) throw new CannotRead('There are no files to study inside this folder.', 'empty');
  return files;
}
