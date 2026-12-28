// Emails (.eml, Outlook .msg) with their attachments, and web pages saved as one file (.mhtml).
import type { Block, InnerFile, ParsedDoc } from '../types';
import { CannotRead } from '../types';
import { clean, decodeText, letterCount } from '../textKit';
import { openOle } from '../ole';
import { htmlToBlocks, parseHtml, readHtmlString } from './html';
import { splitUnits, textToBlocks } from './text';

interface Part { headers: Map<string, string>; body: Uint8Array; parts: Part[]; type: string }

const latin = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return s; };
const toBytes = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 255);

function fromBase64(s: string): Uint8Array {
  try { return toBytes(atob(s.replace(/[^A-Za-z0-9+/=]/g, ''))); } catch { return new Uint8Array(); }
}
const fromQuoted = (s: string) => toBytes(s.replace(/=\r?\n/g, '').replace(/=([0-9A-Fa-f]{2})/g, (_m, h: string) => String.fromCharCode(parseInt(h, 16))));

/** "=?UTF-8?B?…?=" → text */
function headerText(s: string): string {
  return clean(s.replace(/(=\?[^?]+\?[bq]\?[^?]*\?=)\s+(?==\?)/gi, '$1').replace(/=\?([^?*]+)(?:\*[^?]*)?\?([bq])\?([^?]*)\?=/gi, (_m, cs: string, enc: string, t: string) => decodeText(enc.toLowerCase() === 'b' ? fromBase64(t) : fromQuoted(t.replace(/_/g, ' ')), cs)));
}

const param = (v: string, name: string) => {
  const m = new RegExp(`${name}\\*?=(?:"([^"]*)"|([^;\\s]+))`, 'i').exec(v);
  const x = m?.[1] ?? m?.[2] ?? '';
  const ext = /^([\w-]+)'[^']*'(.*)$/.exec(x);
  if (ext) { try { return decodeURIComponent(ext[2]); } catch { return ext[2]; } }
  return x;
};

function parsePart(src: string, depth = 0): Part {
  const cut = /\r?\n\r?\n/.exec(src);
  const head = cut ? src.slice(0, cut.index) : src;
  const raw = cut ? src.slice(cut.index + cut[0].length) : '';
  const headers = new Map<string, string>();
  for (const l of head.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/)) { const i = l.indexOf(':'); if (i > 0 && !headers.has(l.slice(0, i).toLowerCase())) headers.set(l.slice(0, i).toLowerCase(), l.slice(i + 1).trim()); }
  const ct = headers.get('content-type') ?? 'text/plain';
  const type = ct.split(';')[0].trim().toLowerCase();
  const boundary = param(ct, 'boundary');
  if (type.startsWith('multipart/') && boundary && depth < 8) {
    const parts = raw.split(`--${boundary}`).slice(1).filter((p) => !p.startsWith('--')).map((p) => parsePart(p.replace(/^\r?\n/, '').replace(/\r?\n$/, ''), depth + 1));
    return { headers, body: new Uint8Array(), parts, type };
  }
  const enc = (headers.get('content-transfer-encoding') ?? '').toLowerCase();
  const body = enc.includes('base64') ? fromBase64(raw) : enc.includes('quoted-printable') ? fromQuoted(raw) : toBytes(raw);
  return { headers, body, parts: [], type };
}

const flat = (p: Part): Part[] => [p, ...p.parts.flatMap(flat)];
const partText = (p: Part) => decodeText(p.body, param(p.headers.get('content-type') ?? '', 'charset') || null);

function message(subject: string, blocks: Block[], inner: InnerFile[]): { doc: ParsedDoc; inner: InnerFile[] } {
  const all: Block[] = subject ? [{ t: 'h', level: 1, text: subject }, ...blocks] : blocks;
  return { doc: { title: subject || null, unitName: 'message', units: splitUnits(all).slice(0, 400), warnings: [] }, inner };
}

export function readEml(bytes: Uint8Array): { doc: ParsedDoc; inner: InnerFile[] } {
  const parts = flat(parsePart(latin(bytes)));
  const top = parts[0];
  const isFile = (p: Part) => /attachment/i.test(p.headers.get('content-disposition') ?? '') || !!param(p.headers.get('content-type') ?? '', 'name') || !!param(p.headers.get('content-disposition') ?? '', 'filename');
  const html = parts.find((p) => p.type === 'text/html' && !isFile(p));
  const text = parts.find((p) => p.type === 'text/plain' && !isFile(p));
  const blocks = html ? htmlToBlocks(parseHtml(partText(html)).body, true).blocks : text ? textToBlocks(partText(text)).blocks : [];
  const inner = parts.filter((p) => isFile(p) && p.body.length && !p.type.startsWith('multipart/') && !/^image\//.test(p.type) || (isFile(p) && /^image\//.test(p.type) && /attachment/i.test(p.headers.get('content-disposition') ?? '')))
    .map((p) => ({ name: headerText(param(p.headers.get('content-disposition') ?? '', 'filename') || param(p.headers.get('content-type') ?? '', 'name')) || 'attachment', bytes: p.body }));
  return message(headerText(top.headers.get('subject') ?? ''), blocks, inner);
}

export function readMhtml(bytes: Uint8Array): ParsedDoc {
  const parts = flat(parsePart(latin(bytes)));
  const html = parts.find((p) => p.type === 'text/html') ?? parts.find((p) => /<html/i.test(latin(p.body.subarray(0, 2000))));
  if (!html) throw new CannotRead('No page was found inside this saved web page.', 'empty');
  const doc = readHtmlString(partText(html));
  const subject = headerText(parts[0].headers.get('subject') ?? '');
  return { ...doc, title: doc.title ?? (subject || null) };
}

export async function readMsg(bytes: Uint8Array): Promise<{ doc: ParsedDoc; inner: InnerFile[] }> {
  const ole = openOle(bytes);
  const wide = new TextDecoder('utf-16le');
  const own = (id: string): string => {
    const u = ole.stream(`Root Entry/__substg1.0_${id}001F`);
    if (u) return wide.decode(u);
    const a = ole.stream(`Root Entry/__substg1.0_${id}001E`);
    return a ? decodeText(a) : '';
  };
  const htmlBytes = ole.stream('Root Entry/__substg1.0_10130102');
  const html = htmlBytes ? decodeText(htmlBytes, /charset=["']?([\w-]+)/i.exec(decodeText(htmlBytes.subarray(0, 1500)))?.[1]) : own('1013');
  const text = own('1000');
  const blocks = html ? htmlToBlocks(parseHtml(html).body, true).blocks : textToBlocks(text).blocks;
  const inner: InnerFile[] = [];
  const boxes = new Set(ole.names.map((n) => /^Root Entry\/(__attach_version1\.0_#[0-9A-F]+)/i.exec(n)?.[1]).filter(Boolean) as string[]);
  for (const b of boxes) {
    const data = ole.stream(`Root Entry/${b}/__substg1.0_37010102`);
    const n = ole.stream(`Root Entry/${b}/__substg1.0_3707001F`) ?? ole.stream(`Root Entry/${b}/__substg1.0_3704001F`);
    const n8 = ole.stream(`Root Entry/${b}/__substg1.0_3707001E`);
    if (data?.length) inner.push({ name: clean(n ? wide.decode(n) : n8 ? decodeText(n8) : 'attachment'), bytes: data });
  }
  if (!blocks.some((x) => letterCount('text' in x ? x.text : '') > 3) && !inner.length) throw new CannotRead('This email has no readable text.', 'empty');
  return message(clean(own('0037')), blocks, inner);
}
