import { describe, it, expect } from 'vitest';
import { searchGuide, GUIDE, GUIDE_SUGGESTIONS, guideById } from '@/features/companion/guide';
import { SECTION_LINES } from '@/features/companion/sectionLines';
import { sentences, keyPoints, lessonKeyTerms, sectionTips, pointLine } from '@/features/study/lessonCoach';
import { APPS } from '@/app/registry';
import type { LessonSection } from '@/types';

describe('Ask Rigby guide', () => {
  it('finds the right feature for everyday questions', () => {
    const top = (q: string) => searchGuide(q)[0]?.id;
    expect(top('how do I unlock the games')).toBe('unlock-games');
    expect(top('where are my pdfs')).toBe('library');
    expect(top('pomodoro')).toBe('timer');
    expect(top('chess')).toBe('chess');
    expect(top('rubiks cube arrows')).toBe('rubiks');
    expect(top('backup my progress')).toBe('backup');
    expect(top('tell me a joke')).toBe('joke');
    expect(top('cassette skin')).toBe('skins');
    expect(top('highlights in lessons')).toBe('highlights');
  });
  it('returns nothing for empty or nonsense queries', () => {
    expect(searchGuide('')).toEqual([]);
    expect(searchGuide('zzqx')).toEqual([]);
  });
  it('only links to apps that exist, and has unique ids', () => {
    const ids = new Set(APPS.map((a) => a.id));
    for (const e of GUIDE) if (e.appId) expect(ids.has(e.appId), e.id).toBe(true);
    expect(new Set(GUIDE.map((e) => e.id)).size).toBe(GUIDE.length);
    for (const id of GUIDE_SUGGESTIONS) expect(guideById(id), id).toBeTruthy();
  });
  it('has page lines only for real apps', () => {
    const ids = new Set(APPS.map((a) => a.id));
    for (const k of Object.keys(SECTION_LINES)) expect(ids.has(k), k).toBe(true);
  });
});

describe('lesson coach', () => {
  it('splits sentences without losing any text', () => {
    const t = 'Pi is about 3.14. It is irrational!\nNext line? Yes. "Quoted." End';
    expect(sentences(t).join('')).toBe(t);
    expect(sentences(t).length).toBeGreaterThan(3);
  });
  const sec: LessonSection = {
    id: 's1', title: 'Limits',
    items: [
      { kind: 'definition', title: 'Limit', text: 'A limit is the value a function approaches as x approaches a number.' },
      { kind: 'text', text: 'Some background words here that are fine. Note that the limit must be the same from both sides for it to exist. The weather is nice today and long enough.' },
    ],
  };
  it('marks definition titles as key terms and picks the important lines', () => {
    const terms = lessonKeyTerms([sec]);
    expect(terms).toContain('Limit');
    const pts = keyPoints(sec, terms);
    expect(pts.length).toBeGreaterThan(0);
    expect(pts.some((p) => p.text.startsWith('Note that the limit must'))).toBe(true);
    expect(pts.some((p) => p.text.startsWith('The weather'))).toBe(false);
    expect(pointLine(pts[0], 0, 1)).toContain(pts[0].text.slice(0, 20));
  });
  it('always has a tip', () => {
    expect(sectionTips(sec, ['Limit']).length).toBeGreaterThan(2);
    expect(sectionTips({ id: 'x', title: 'x', items: [] }, []).length).toBeGreaterThan(0);
  });
});
