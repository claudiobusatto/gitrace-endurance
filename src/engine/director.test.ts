import { describe, expect, it } from 'vitest';
import { generateField } from '../data/mockSource';
import { direct, type Shot } from './director';
import { BALANCE, createRace, entrants, standings, startingGrid, stepRace } from './race';

const heat = (n = 22) =>
  createRace(startingGrid(entrants(generateField(n), 'commits')), { ...BALANCE, totalLaps: 3, pace: 1 / 38.7 });

describe('director', () => {
  it('films two cars that are close, and names the place at stake', () => {
    const race = heat(4);
    [0.5, 0.4, 0.396, 0.2].forEach((p, i) => (race.cars[i].prog = p));
    const shot = direct(race, null);
    expect(shot.logins).toEqual([race.cars[1].login, race.cars[2].login]);
    expect(shot.label).toBe('Battle for P2');
  });

  it('falls back to the leader when nobody is close', () => {
    const race = heat(3);
    [0.5, 0.3, 0.1].forEach((p, i) => (race.cars[i].prog = p));
    expect(direct(race, null)).toMatchObject({ logins: [race.cars[0].login], label: 'Leader' });
  });

  it('does not flicker, and has the winner in frame at the flag', () => {
    const race = heat();
    let shot: Shot | null = null;
    const cuts: number[] = [];
    let atFlag: string[] = [];
    while (race.cars.filter((c) => c.finishedAt !== null).length < 3) {
      stepRace(race);
      const next = direct(race, shot);
      const cars = (s: Shot | null) => [...(s?.logins ?? [])].sort().join();
      if (cars(next) !== cars(shot)) cuts.push(race.elapsed);
      shot = next;
      if (!atFlag.length && standings(race)[0].finishedAt !== null) atFlag = shot.logins;
    }
    expect(atFlag).toContain(standings(race)[0].login);
    expect(cuts.length).toBeGreaterThan(5);
    const racing = cuts.filter((t) => t < (standings(race)[0].finishedAt as number) - 8);
    expect(Math.min(...racing.slice(1).map((t, i) => t - racing[i]))).toBeGreaterThan(1.9);
    expect(cuts.length).toBeLessThan(45);
  });

  it('handles an empty field', () => {
    expect(direct(heat(0), null).logins).toEqual([]);
  });
});
