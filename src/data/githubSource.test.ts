import { afterEach, describe, expect, it, vi } from 'vitest';
import { listRosters, toRacers } from './githubSource';

const activity = (commits: number, reviews = 0) => ({ commits, reviews, mergedPrs: 0, issuesClosed: 0, streakDays: 1, consistency: 0.5 });

describe('toRacers', () => {
  it('keeps the strongest contributors and gives each a chassis', () => {
    const racers = [{ login: 'low', activity: activity(1) }, { login: 'top', activity: activity(90) }, { login: 'rev', activity: activity(5, 60) }];
    expect(toRacers({ racers }, 2).map((r) => [r.login, r.model])).toEqual([['top', 'stock'], ['rev', 'formula']]);
  });

  it('skips broken entries instead of crashing the race', () => {
    const racers = [{ login: 'ok', activity: activity(3) }, { login: 'bad', activity: {} }, null] as never;
    expect(toRacers({ racers }, 22).map((r) => r.login)).toEqual(['ok']);
    expect(toRacers({}, 22)).toEqual([]);
  });
});

describe('listRosters', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is empty when no roster was fetched and the server answers with a page', async () => {
    vi.stubGlobal('fetch', async () => new Response('<!DOCTYPE html>', { status: 200 }));
    expect(await listRosters()).toEqual([]);
  });
});
