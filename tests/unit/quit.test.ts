import { describe, expect, it } from 'vitest';
import { canQuit, quitMessage } from '@/services/quit';

const none = { lost: 0, goesOn: [] };
describe('quit to desktop', () => {
  it('says what would be lost, and only then', () => {
    expect(quitMessage({ quiz: false, files: none })).toBe('Your progress is saved.');
    expect(quitMessage({ quiz: true, files: none })).toMatch(/unfinished quiz.*Everything else is saved/);
    expect(quitMessage({ quiz: true, files: { lost: 2, goesOn: [] } })).toMatch(/2 are not ready.*added again.*quiz/);
    expect(quitMessage({ quiz: false, files: { lost: 0, goesOn: ['Physics.pdf'] } })).toMatch(/“Physics\.pdf” is still being read\. That goes on.*Everything else is saved/);
  });
  it('is not offered outside the desktop app', () => expect(canQuit()).toBe(false));
});
