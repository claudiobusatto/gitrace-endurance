import { describe, expect, it } from 'vitest';
import { aggregate, longestStreak } from './aggregate.mjs';

const window = { since: new Date('2026-01-01T00:00:00Z'), until: new Date('2026-01-29T00:00:00Z') }; // 4 weeks
const ev = (kind, login, at, __typename = 'User') => ({ kind, actor: login && { login, __typename }, at: `2026-01-${at}T12:00:00Z` });

describe('aggregate', () => {
  it('counts each signal per person, most active first', () => {
    const out = aggregate(
      [ev('commits', 'bo', '02'), ev('commits', 'ana', '02'), ev('commits', 'ana', '03'), ev('reviews', 'ana', '04'), ev('issuesClosed', 'ana', '20')],
      window,
    );
    expect(out.map((r) => r.login)).toEqual(['ana', 'bo']);
    expect(out[0].activity).toEqual({ commits: 2, mergedPrs: 0, reviews: 1, issuesClosed: 1, streakDays: 3, consistency: 0.5 });
  });

  it('leaves out bots, deleted accounts and events outside the window', () => {
    const out = aggregate(
      [
        ev('commits', 'renovate', '02', 'Bot'),
        ev('commits', 'dependabot[bot]', '02'),
        ev('commits', null, '02'),
        ev('commits', 'late', '30'),
        { kind: 'commits', actor: { login: 'early' }, at: '2025-12-31T12:00:00Z' },
      ],
      window,
    );
    expect(out).toEqual([]);
  });

  it('keeps only the top contributors', () => {
    expect(aggregate([ev('commits', 'a', '02'), ev('commits', 'a', '03'), ev('commits', 'b', '02')], window, 1)).toHaveLength(1);
  });
});

describe('longestStreak', () => {
  it('finds the longest run of days', () => {
    expect(longestStreak(new Set([9, 1, 2, 3, 7, 8]))).toBe(3);
    expect(longestStreak(new Set())).toBe(0);
  });
});
