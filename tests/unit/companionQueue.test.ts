// What Rigby says first when several things happen at once.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCompanion } from '@/stores/companionStore';

const c = () => useCompanion.getState();
const say = (text: string, context: string) => c().say({ expression: 'happy', text }, context);
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: 1_000_000 }); c().dismiss(); c().setLocation('app:practice'); });
afterEach(() => vi.useRealTimers());
const later = (ms: number) => vi.setSystemTime(Date.now() + ms);

describe('Rigby’s lines', () => {
  it('small talk makes room for what the student is doing', () => {
    say('Did you know…', 'chatter');
    later(3000);
    say('Correct!', 'correct');
    expect(c().current?.text).toBe('Correct!');
    expect(c().queue).toEqual([]);
  });
  it('but a line that just came up can be read first', () => {
    say('Did you know…', 'chatter');
    later(500);
    say('Lesson time', 'lesson_start');
    expect(c().current?.text).toBe('Did you know…');
    c().next();
    expect(c().current?.text).toBe('Lesson time');
  });
  it('small talk never pushes anything away', () => {
    say('Section 1', 'lesson');
    later(60_000);
    say('A joke', 'chatter');
    expect(c().current?.text).toBe('Section 1');
  });
  it('an achievement is not lost behind the next answer', () => {
    say('Achievement unlocked!', 'achievement');
    later(1000);
    c().react('correct');
    expect(c().current?.text).toBe('Achievement unlocked!');
    c().next();
    expect(c().current).not.toBeNull();
    // seen long enough: the next reaction takes its place
    c().dismiss();
    say('Achievement unlocked!', 'achievement');
    later(9000);
    c().react('correct');
    expect(c().current?.context).toBe('correct');
  });
  it('reactions replace each other instead of piling up', () => {
    for (let i = 0; i < 6; i++) { c().react('correct'); later(200); }
    expect(c().queue).toEqual([]);
    expect(c().current?.context).toBe('correct');
  });
  it('keeps the queue short and ignores empty lines', () => {
    for (let i = 0; i < 9; i++) say(`line ${i}`, 'lesson');
    expect(c().queue).toHaveLength(4);
    c().dismiss();
    say('   ', 'lesson');
    expect(c().current).toBeNull();
  });
  it('the old lesson can be forgotten, the rest goes on', () => {
    say('Section 1', 'lesson'); say('Break time', 'break'); say('Section 2', 'lesson');
    c().forget(['lesson']);
    expect(c().current?.text).toBe('Break time');
    expect(c().queue).toEqual([]);
  });
});
