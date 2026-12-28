// How a place in a file is written: "Notes.pdf, p. 4", "Week 2.pptx, slide 7", "Grades.xlsx, sheet 2".
import type { DocMeta } from '@/types';
import { parseJson } from './index';

const SHORT: Record<string, string> = { page: 'p.', slide: 'slide', sheet: 'sheet', chapter: 'chapter', section: 'section', part: 'part', message: 'message' };

/** "p. 4"; nothing when the file has a single part */
export function placeLabel(unit: string | undefined, page: number | null | undefined): string {
  if (!page || unit === '') return '';
  return `${SHORT[unit ?? 'page'] ?? unit} ${page}`;
}
export function citeLabel(name: string, unit: string | undefined, page: number | null | undefined): string {
  const place = placeLabel(unit, page);
  return place ? `${name}, ${place}` : name;
}
export const metaOf = (d: { meta?: string | null } | null | undefined): DocMeta => parseJson<DocMeta>(d?.meta, {});
