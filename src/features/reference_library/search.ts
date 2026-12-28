// Offline search (BM25) over the text of the student's files.
import { chunksForSubject, chunksForDocuments, chunksStamp, type ChunkWithDoc } from '@/database/repos/documents';
import { dropCuts, withCuts } from '@/utils/cuts';

const STOP = new Set(('a an and are as at be by for from has have in is it its of on or that the this to was were will with ' +
  'which what when where who how why can do does did not no yes if then than so such these those into about also may ' +
  'their there them they we you your our i he she his her one two using use used ' +
  // Filipino
  'ang ng mga sa na ay at ito iyon ano sino saan kailan bakit paano kung para may nang si ni kay ka ko mo siya sila kami tayo ba po').split(' '));

/** writing without spaces between words: matched in pairs of characters */
export const NO_SPACES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;

/** the words of a text in their search form: small letters, no accents, plural endings removed */
export function tokenize(s: string): string[] {
  const words = dropCuts(s).normalize('NFD').replace(/(\p{Script=Latin})\p{M}+/gu, '$1').normalize('NFC').toLowerCase().match(/[\p{L}\p{N}\p{M}]+/gu) ?? [];
  return words.flatMap((w) => {
    if (NO_SPACES.test(w)) { const c = [...w]; return c.length < 3 ? [w] : c.slice(1).map((x, i) => c[i] + x); }
    return w.length > 1 && !STOP.has(w) ? [stem(w)] : [];
  });
}

/** Very light stemmer: enough to match "derivatives"/"derivative", "functions"/"function". */
function stem(t: string): string {
  if (t.length > 5 && t.endsWith('ies')) return t.slice(0, -3) + 'y';
  if (t.length > 4 && /(?:ch|sh|x|z|ss)es$/.test(t)) return t.slice(0, -2);
  if (t.length > 3 && t.endsWith('s') && !/(?:ss|us|is)$/.test(t)) return t.slice(0, -1);
  return t;
}

interface Index {
  chunks: ChunkWithDoc[];
  tf: Map<string, number>[];
  len: number[];
  df: Map<string, number>;
  avg: number;
}

const cache = new Map<string, { stamp: string; idx: Index }>();

function build(chunks: ChunkWithDoc[]): Index {
  const tf: Map<string, number>[] = [];
  const len: number[] = [];
  const df = new Map<string, number>();
  for (const c of chunks) {
    const toks = tokenize(`${c.section ?? ''} ${c.text}`);
    const m = new Map<string, number>();
    for (const t of toks) m.set(t, (m.get(t) ?? 0) + 1);
    for (const t of m.keys()) df.set(t, (df.get(t) ?? 0) + 1);
    tf.push(m);
    len.push(toks.length);
  }
  const avg = len.reduce((a, b) => a + b, 0) / Math.max(1, len.length);
  return { chunks, tf, len, df, avg };
}

/** kept until the files change, not only until anything is saved */
function getIndex(key: string, stamp: string, load: () => ChunkWithDoc[]): Index {
  const hit = cache.get(key);
  if (hit?.stamp === stamp) return hit.idx;
  const idx = build(load());
  cache.delete(key);
  cache.set(key, { stamp, idx });
  if (cache.size > 4) cache.delete(cache.keys().next().value!);
  return idx;
}

export interface SearchHit { chunk: ChunkWithDoc; score: number }

function bm25(idx: Index, query: string, limit: number): SearchHit[] {
  const q = [...new Set(tokenize(query))];
  if (!q.length) return [];
  const N = idx.chunks.length;
  const k1 = 1.4, b = 0.75;
  const phrase = query.trim().toLowerCase();
  const hits: SearchHit[] = [];
  for (let i = 0; i < N; i++) {
    let s = 0, found = 0;
    const tf = idx.tf[i];
    for (const t of q) {
      const f = tf.get(t);
      if (!f) continue;
      found++;
      const n = idx.df.get(t) ?? 0;
      const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
      s += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * idx.len[i]) / (idx.avg || 1))));
    }
    if (s <= 0) continue;
    // a passage with all of the words beats one that repeats a single word
    s *= 0.5 + 0.5 * (found / q.length);
    if (phrase.length > 4 && idx.chunks[i].text.toLowerCase().includes(phrase)) s *= 1.5;
    hits.push({ chunk: idx.chunks[i], score: s });
  }
  return hits.sort((x, y) => y.score - x.score).slice(0, limit);
}

export function searchSubject(subjectId: number | null, query: string, limit = 10): SearchHit[] {
  return bm25(getIndex(`s:${subjectId}`, chunksStamp({ subjectId }), () => chunksForSubject(subjectId)), query, limit);
}

/** how many passages of a subject have a word, and how many passages there are */
export function wordCounts(subjectId: number | null): { n: number; df: Map<string, number> } {
  const idx = getIndex(`s:${subjectId}`, chunksStamp({ subjectId }), () => chunksForSubject(subjectId));
  return { n: idx.chunks.length, df: idx.df };
}

export function searchDocuments(docIds: number[], query: string, limit = 10): SearchHit[] {
  if (!docIds.length) return [];
  return bm25(getIndex(`d:${docIds.join(',')}`, chunksStamp({ ids: docIds }), () => chunksForDocuments(docIds)), query, limit);
}

/** The part of a passage around the words that were searched for. */
export const snippet = (text: string, query: string, max = 320): string => withCuts(text, (t) => around(t, query, max));
function around(text: string, query: string, max: number): string {
  const flat = text.normalize('NFC').replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  const lower = flat.replace(/[\u00C0-\u024F]/g, (c) => c.normalize('NFD')[0]).toLowerCase();
  const at = tokenize(query).map((t) => lower.indexOf(t)).filter((i) => i >= 0);
  let start = Math.max(0, (at.length ? Math.min(...at) : 0) - 80);
  if (start > 0) { const gap = flat.indexOf(' ', start); if (gap > 0 && gap - start < 30) start = gap + 1; }
  let end = Math.min(flat.length, start + max);
  if (end < flat.length) { const gap = flat.lastIndexOf(' ', end); if (gap > start + max / 2) end = gap; }
  return `${start > 0 ? '…' : ''}${flat.slice(start, end)}${end < flat.length ? '…' : ''}`;
}
