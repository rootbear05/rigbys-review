// Text with the searched words marked. `words` come from tokenize(): "theory" also marks "theories", "nino" marks "niño".
import { useMemo } from 'react';
import { sayWith } from './Say';
import { NO_SPACES } from '@/features/reference_library/search';
import { escapeRegExp } from '@/utils';

const ACCENTS: Record<string, string> = { a: 'aàáâãäå', e: 'eèéêë', i: 'iìíîï', o: 'oòóôõö', u: 'uùúûü', n: 'nñ', c: 'cç', y: 'yýÿ' };
const loose = (w: string) => [...w].map((c) => (ACCENTS[c] ? `[${ACCENTS[c]}]` : escapeRegExp(c))).join('');

export function wordsRegExp(words: string[]): RegExp | null {
  const list = [...new Set(words)].filter(Boolean).sort((a, b) => b.length - a.length);
  if (!list.length) return null;
  const spaced = list.filter((w) => !NO_SPACES.test(w)).map((w) => (w.length > 3 && w.endsWith('y') ? `${loose(w.slice(0, -1))}(?:y|ie)` : loose(w)));
  const joined = list.filter((w) => NO_SPACES.test(w)).map(escapeRegExp);
  return new RegExp(`(${[...(spaced.length ? [`(?<![\\p{L}\\p{N}])(?:${spaced.join('|')})[\\p{L}\\p{N}]*`] : []), ...joined].join('|')})`, 'giu');
}

export function MarkWords({ text, words }: { text: string; words: string[] }) {
  const key = words.join('\n');
  const re = useMemo(() => wordsRegExp(words), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return <>{sayWith(text, (part) => (re ? part.split(re).map((p, i) => (i % 2 ? <mark key={i}>{p}</mark> : p)) : part))}</>;
}
