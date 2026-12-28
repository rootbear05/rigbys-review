import { describe, it, expect, beforeEach } from 'vitest';
import { useCompanion } from '@/stores/companionStore';
import { randomChatter, FUN_FACTS, JOKES } from '@/features/companion/chatter';

const c = () => useCompanion.getState();

describe('Rigby only talks about the page you are on', () => {
  beforeEach(() => { c().dismiss(); c().setLocation('board'); });

  it('drops lesson narration when you leave the lesson', () => {
    c().setLocation('app:study');
    c().say([{ expression: 'studying', text: 'Section 1: limits' }, { expression: 'studying', text: 'Section 2: continuity' }]);
    expect(c().current?.text).toBe('Section 1: limits');
    c().setLocation('board');
    expect(c().current).toBeNull();
    expect(c().queue).toHaveLength(0);
  });

  it('keeps global lines (achievements) when you move', () => {
    c().setLocation('app:practice');
    c().say({ expression: 'happy', text: 'Correct!' }, 'correct');
    c().say({ expression: 'celebrating', text: 'Achievement unlocked!' }, 'achievement');
    c().setLocation('board');
    expect(c().current?.text).toBe('Achievement unlocked!');
  });

  it('board chatter is cleared when you open a page', () => {
    c().say({ expression: 'happy', text: 'A joke' }, 'chatter', 'board');
    c().setLocation('app:study');
    expect(c().current).toBeNull();
  });

  it('has plenty of facts and jokes, all non-empty', () => {
    expect(FUN_FACTS.length).toBeGreaterThanOrEqual(30);
    expect(JOKES.length).toBeGreaterThanOrEqual(30);
    for (let i = 0; i < 20; i++) expect(randomChatter().text.length).toBeGreaterThan(10);
  });
});

describe('switching lessons', () => {
  beforeEach(() => { c().dismiss(); c().setLocation('app:study'); });
  it('forgets the previous lesson narration but keeps other lines', () => {
    c().say({ expression: 'studying', text: 'Okay, Types of Solids' }, 'lesson_start');
    c().say({ expression: 'happy', text: 'Achievement unlocked' }, 'achievement');
    c().say({ expression: 'studying', text: 'Section 2 of solids' }, 'lesson');
    c().forget(['lesson', 'lesson_start']);
    expect(c().current?.text).toBe('Achievement unlocked');
    expect(c().queue).toHaveLength(0);
  });
});
