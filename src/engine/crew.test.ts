import { describe, expect, it } from 'vitest';
import { generateField } from '../data/mockSource';
import { stopsNeeded } from './crew';
import { BALANCE, createRace, entrants, startingGrid, stepRace } from './race';

describe('crew', () => {
  it('counts stops in whole laps, because cars only stop at the line', () => {
    expect(stopsNeeded(5.1, 3.4, 5)).toBe(0);
    expect(stopsNeeded(3.4, 3.4, 5)).toBe(1);
    expect(stopsNeeded(2.9, 2.9, 5)).toBe(2);
    expect(stopsNeeded(0, 2.2, 4)).toBe(2);
  });

  it('boosts, but never into an empty tank', () => {
    for (const seed of [1, 2, 3]) {
      const race = createRace(startingGrid(entrants(generateField(22), 'commits')), { ...BALANCE, totalLaps: 5, pace: 1 / 27.9 }, null, seed);
      let dry = 0;
      while (race.cars.some((c) => c.finishedAt === null)) {
        stepRace(race);
        dry += race.cars.filter((c) => c.status === 'limping' && c.finishedAt === null).length;
      }
      expect(dry).toBe(0);
      expect(race.cars.filter((c) => c.boosts < c.allowance).length).toBeGreaterThan(18);
    }
  });
});
