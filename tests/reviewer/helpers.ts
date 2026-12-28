import fs from 'node:fs';
import path from 'node:path';
import { readFile } from '@/features/importer/read';
import { buildReviewer, type Built, type BuiltTopic } from '@/features/reviewer/build';
import type { Made } from '@/features/reviewer/questions';
import type { FileInfo } from '@/features/reviewer/save';
import { bytes } from '../importer/helpers';

export const fixture = (name: string) => new Uint8Array(fs.readFileSync(path.join(__dirname, 'fixtures', name)));

/** file → reviewer, the way the app does it; `text` replaces the file on disk */
export async function reviewer(name: string, text?: string): Promise<Built> {
  const { doc } = await readFile(name, text === undefined ? fixture(name) : bytes(text));
  return buildReviewer(doc!, name, '');
}
export const allTopics = (b: Built): BuiltTopic[] => b.topics.flatMap((t) => [t, ...t.subs]);
export const allQuestions = (b: Built): Made[] => allTopics(b).flatMap((t) => t.questions);

/** the questions the file itself asks, as "type | question | answer" */
export function asked(b: Built): string[] {
  return allQuestions(b).filter((q) => q.own).map((q) => {
    const d = q.data as Record<string, any>;
    const answer = q.type === 'multiple_choice' ? d.choices[d.answer]
      : q.type === 'true_false' ? String(d.answer)
      : q.type === 'modified_true_false' ? (d.answer ? 'true' : `false: ${d.correction}`)
      : q.type === 'enumeration' ? d.answers.join(', ')
      : q.type === 'fill_blank' ? d.blanks.map((x: string[]) => x[0]).join(', ')
      : q.type === 'matching' ? d.left.map((x: string, i: number) => `${x}=${d.right[d.pairs[i]]}`).join(', ')
      : q.type === 'problem_solving' ? `${d.answer}${d.unit ? ` ${d.unit}` : ''}`
      : q.type === 'short_answer' ? d.model : d.answer;
    return `${q.type} | ${q.prompt.replace(/\n/g, ' / ')} | ${answer}`;
  });
}

let time = 1;
export const fileInfo = (name: string, hash = name): FileInfo => ({ path: `import:${hash}/${name}`, name, ext: name.split('.').pop()!, size: 100, mtime: time++, hash, label: 'File' });
