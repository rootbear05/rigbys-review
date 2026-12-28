// Anki decks (.apkg, .colpkg): notes become flashcards, "cloze" notes become fill-in-the-blank cards.
import type { Block, Card, ParsedDoc, Unit } from '../types';
import { CannotRead } from '../types';
import { clean } from '../textKit';
import { texToText } from '../mathText';
import { openSqlite } from '@/database/db';
import { DAMAGED, openZip } from '../zip';
import { inlineOf, parseHtml } from './html';

const LIMIT = 4000;

/** Card text: HTML, sounds and pictures out, formulas readable. */
export function ankiText(html: string): string {
  const s = html.replace(/\[sound:[^\]]*\]/g, '').replace(/\[(?:latex|\$\$?)\]([\s\S]*?)\[\/(?:latex|\$\$?)\]/g, (_m, x: string) => ` ${texToText(x)} `)
    .replace(/\\\(([\s\S]+?)\\\)|\\\[([\s\S]+?)\\\]/g, (_m, a: string, b: string) => ` ${texToText((a ?? b).replace(/<[^>]+>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'))} `);
  return clean(inlineOf(parseHtml(s.replace(/<\/(div|p|li|tr)>|<br\s*\/?>/gi, '$& ')).body).text.replace(/\n/g, ' '));
}

/** "{{c1::Manila::city}} is the capital" → front with ___ and the hidden words. */
export function clozeCards(text: string, extra: string, tag?: string): Card[] {
  const plain = ankiText(text);
  const nums = [...new Set([...plain.matchAll(/\{\{c(\d+)::/g)].map((m) => m[1]))].slice(0, 8);
  return nums.map((n) => {
    const blanks: string[] = [];
    const front = plain.replace(/\{\{c(\d+)::([\s\S]*?)(?:::([\s\S]*?))?\}\}/g, (_m, k: string, a: string, hint?: string) => { if (k !== n) return a; blanks.push(clean(a)); return `___${hint ? ` (${clean(hint)})` : ''}`; });
    return { front: clean(front), back: blanks.join(', ') + (extra ? `. ${extra}` : ''), blanks, tag };
  }).filter((c) => c.blanks.length && c.blanks.every(Boolean));
}

export async function readAnki(bytes: Uint8Array): Promise<ParsedDoc> {
  let raw = bytes;
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const zip = await openZip(bytes);
    const packed = await zip.bytes('collection.anki21b');
    // the older collection next to it only says "please update Anki"
    if (!packed && zip.has('collection.anki21b')) throw new CannotRead(DAMAGED, 'damaged');
    if (packed) { const { decompress } = await import('fzstd'); try { raw = decompress(packed); } catch { throw new CannotRead(DAMAGED, 'damaged'); } } else raw = (await zip.bytes('collection.anki21')) ?? (await zip.bytes('collection.anki2')) ?? new Uint8Array();
  }
  if (!raw.length) throw new CannotRead('This Anki file has no cards in it.', 'empty');
  let db: Awaited<ReturnType<typeof openSqlite>>;
  try { db = await openSqlite(raw); } catch { throw new CannotRead('This Anki file is damaged and could not be opened.', 'damaged'); }
  try {
    const rows = (sql: string): unknown[][] => { try { return (db.exec(sql)[0]?.values ?? []) as unknown[][]; } catch { return []; } };
    const decks = new Map<string, string>();
    const fields = new Map<string, string[]>();
    const [col] = rows('SELECT decks, models FROM col LIMIT 1');
    try {
      for (const [id, d] of Object.entries(JSON.parse(String(col?.[0] || '{}')) as Record<string, any>)) decks.set(id, String(d.name).replace(/\u001f/g, '::'));
      for (const [id, m] of Object.entries(JSON.parse(String(col?.[1] || '{}')) as Record<string, any>)) fields.set(id, (m.flds as any[]).map((f) => String(f.name)));
    } catch { /* newer format: tables below */ }
    for (const [id, name] of rows('SELECT id, name FROM decks')) decks.set(String(id), String(name).replace(/\u001f/g, '::'));
    for (const [id, , name] of rows('SELECT ntid, ord, name FROM fields')) fields.set(String(id), [...(fields.get(String(id)) ?? []), String(name)]);
    const deckOf = new Map(rows('SELECT nid, MIN(did) FROM cards GROUP BY nid').map(([n, d]) => [String(n), String(d)]));
    const notes = rows(`SELECT id, mid, flds FROM notes ORDER BY id LIMIT ${LIMIT + 1}`);
    if (!notes.length) throw new CannotRead('This Anki file has no cards in it.', 'empty');
    const cards: Card[] = [];
    for (const [id, mid, flds] of notes.slice(0, LIMIT)) {
      const parts = String(flds).split('\u001f');
      const names = fields.get(String(mid)) ?? [];
      const deck = (decks.get(deckOf.get(String(id)) ?? '') ?? '').split('::').pop() ?? '';
      const tag = deck && !/^default$/i.test(deck) ? deck : undefined;
      if (/\{\{c\d+::/.test(parts[0])) { cards.push(...clozeCards(parts[0], ankiText(parts[1] ?? ''), tag)); continue; }
      const text = parts.map(ankiText);
      const f = Math.max(0, names.findIndex((n) => /^(front|question|term|word|expression|vocab)/i.test(n)));
      let b = names.findIndex((n, i) => i !== f && /^(back|answer|definition|meaning)/i.test(n));
      if (b < 0 || !text[b]) b = text.findIndex((t, i) => i !== f && t.length > 0);
      if (text[f] && b >= 0 && text[b]) cards.push({ front: text[f], back: text[b], tag });
    }
    if (!cards.length) throw new CannotRead('The cards in this Anki file only have pictures or sounds, so there is no text to study.', 'empty');
    const units: Unit[] = [];
    const groups = new Map<string, Card[]>();
    for (const c of cards) groups.set(c.tag ?? '', [...(groups.get(c.tag ?? '') ?? []), c]);
    for (const [tag, list] of groups) {
      const n = units.length + 1;
      const blocks: Block[] = tag ? [{ t: 'h', level: 1, text: tag }] : [];
      for (const c of list) { c.unit = n; blocks.push(c.blanks ? { t: 'p', text: c.front.replace(/___(?: \([^)]*\))?/g, () => c.blanks!.length === 1 ? c.blanks![0] : '…') } : { t: 'li', text: `${c.front}${/[?:.]$/.test(c.front) ? ' ' : ': '}${c.back}`, depth: 0, keys: [c.front] }); }
      units.push({ n, label: tag || undefined, blocks });
    }
    const top = [...decks.values()].filter((d) => !/^default$/i.test(d)).map((d) => d.split('::')[0]);
    return { title: top.length && top.every((t) => t === top[0]) ? top[0] : null, unitName: 'part', units, cards, warnings: notes.length > LIMIT ? [`This deck is very big; the first ${LIMIT.toLocaleString()} notes were read.`] : [] };
  } finally { db.close(); }
}
