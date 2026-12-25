import { describe, expect, it } from 'vitest';
import type { Racer } from '../data/types';
import { generateField } from '../data/mockSource';
import { BALANCE, bend, createRace, currentLap, entrants, gapLabel, standings, startingGrid, stepRace, type Race, type RaceConfig } from './race';

const CFG: RaceConfig = { ...BALANCE, totalLaps: 3, pace: 1 / 38.7 };

function racer(login: string, over: Partial<Racer['activity']> = {}): Racer {
  return {
    login,
    model: 'gt3',
    activity: { commits: 500, mergedPrs: 0, reviews: 0, issuesClosed: 0, streakDays: 0, consistency: 1, ...over },
  };
}

const make = (racers: Racer[], cfg: Partial<RaceConfig> = {}) => createRace(entrants(racers, 'commits'), { ...CFG, ...cfg });

function run(race: Race, done: (r: Race) => boolean, each: (r: Race) => void = () => {}): Race {
  for (let i = 0; i < 60 * 600; i++) {
    stepRace(race);
    each(race);
    if (done(race)) return race;
  }
  throw new Error('race did not reach the expected state in 600 s');
}
/** The real game: 22 cars on a reversed grid. */
const heat = () => createRace(startingGrid(entrants(generateField(22), 'commits')), CFG);
const allHome = (r: Race) => r.cars.every((c) => c.finishedAt !== null);
const names = (r: Race) => standings(r).map((c) => c.login);

describe('finish order', () => {
  it('goes to the first car over the line, not the highest score', () => {
    // `star` scores higher on reviews but has no commits, so a tiny tank.
    const race = make([racer('star', { commits: 0, reviews: 1050 }), racer('steady', { commits: 500 })]);
    expect(race.cars[0].login).toBe('star');
    run(race, allHome);
    expect(names(race)).toEqual(['steady', 'star']);
  });

  it('ranks finishers by finish time', () => {
    const race = run(heat(), allHome);
    const times = standings(race).map((c) => c.finishedAt as number);
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });

  it('is identical on every replay', () => {
    const a = run(heat(), allHome);
    const b = run(heat(), allHome);
    expect(names(a)).toEqual(names(b));
  });
});

describe('pace', () => {
  it('lets a faster car from the back overtake', () => {
    const race = make([racer('fast'), racer('slow', { reviews: 0, commits: 200 })]);
    race.cars[0].prog = -0.05;
    expect(names(race)[0]).toBe('slow');
    run(race, allHome);
    expect(names(race)[0]).toBe('fast');
  });

  it('makes low grip cost time in corners only', () => {
    const race = make([racer('smooth', { consistency: 1 }), racer('ragged', { consistency: 0 })], { draft: 0 });
    const [smooth, ragged] = race.cars;
    smooth.prog = ragged.prog = 0.05; // front stretch, side by side
    stepRace(race);
    expect(bend(0.05)).toBe(0);
    expect(ragged.v).toBeCloseTo(smooth.v, 6);
    smooth.prog = ragged.prog = 1 / 3; // apex of turns 1-2
    ragged.lane = 3;
    stepRace(race);
    expect(ragged.v / smooth.v).toBeCloseTo(0.7, 2);
  });

  it('never drives one car through another', () => {
    const race = heat();
    let closest = 1;
    run(race, allHome, (r) => {
      const on = r.cars.filter((c) => c.status === 'running');
      for (const a of on) {
        for (const b of on) {
          if (a.slot >= b.slot || Math.abs(a.off - b.off) > 15) continue;
          const d = Math.abs(a.prog - b.prog) % 1;
          closest = Math.min(closest, d, 1 - d);
        }
      }
    });
    expect(closest).toBeGreaterThan(0.0035);
  });

  it('gives a car in the slipstream a tow', () => {
    const race = make([racer('a'), racer('b')], { weight: 0 });
    const [a, b] = race.cars;
    [a.prog, b.prog] = [0.05, 0.03];
    b.lane = a.lane;
    b.off = a.off;
    stepRace(race);
    expect(b.v / a.v).toBeCloseTo(1 + CFG.draft, 5);
  });
});

describe('fuel and pit stops', () => {
  const solo = (stamina: number) => {
    const [e] = entrants([racer('solo')], 'commits');
    return createRace([{ ...e, stamina }], CFG);
  };

  it('gives more commits a bigger tank', () => {
    const race = make([racer('many', { commits: 640 }), racer('few', { commits: 20 })]);
    expect(race.cars[0].tank).toBeCloseTo(CFG.tankMax, 5);
    expect(race.cars[1].tank).toBeGreaterThan(CFG.tankMin);
    expect(race.cars[1].tank).toBeLessThan(race.cars[0].tank);
  });

  it('spreads tanks across the field when one person has most commits', () => {
    const race = make([1000, 9, 6, 3, 1].map((commits, i) => racer(`r${i}`, { commits })));
    const tanks = race.cars.map((c) => c.tank);
    expect(tanks[1] - tanks[4]).toBeGreaterThan(0.5);
  });

  it('boxes before running dry when the tank lasts a lap', () => {
    const seen = new Set<string>();
    run(solo(1), allHome, (r) => seen.add(r.cars[0].status));
    expect([...seen]).toEqual(['running', 'pitting']);
  });

  it('limps to the box when the tank does not last a lap', () => {
    const seen: string[] = [];
    run(solo(0), (r) => r.cars[0].prog > 1.2, (r) => {
      const s = r.cars[0].status;
      if (seen[seen.length - 1] !== s) seen.push(s);
    });
    expect(seen).toEqual(['running', 'limping', 'pitting', 'running']);
  });

  it('makes a bigger tank the faster race', () => {
    const time = (stamina: number) => run(solo(stamina), allHome).cars[0].finishedAt as number;
    expect(time(1)).toBeLessThan(time(0) - 3);
  });
});

describe('laps and gaps', () => {
  it('never counts laps or distance backwards, even when the leader pits', () => {
    const race = heat();
    let lap = 1;
    let prog = race.cars.map((c) => c.prog);
    run(race, allHome, (r) => {
      expect(currentLap(r)).toBeGreaterThanOrEqual(lap);
      lap = currentLap(r);
      expect(r.cars.every((c, i) => c.prog >= prog[i])).toBe(true);
      prog = r.cars.map((c) => c.prog);
    });
    expect(lap).toBe(3);
  });

  it('shows gaps that follow the cars', () => {
    const race = make([racer('fast'), racer('slow', { commits: 250 })], { draft: 0, spread: 1 });
    const gap = () => parseFloat(gapLabel(race, race.cars[0], race.cars[1]));
    const atStart = gap();
    run(race, (r) => r.elapsed > 20);
    expect(gap()).toBeGreaterThan(atStart + 1);
  });

  it('shows gaps that grow down the order', () => {
    run(heat(), allHome, (r) => {
      const order = standings(r);
      const secs = order.map((c) => gapLabel(r, order[0], c)).filter((g) => g.endsWith('s')).map(parseFloat);
      expect(secs).toEqual([...secs].sort((a, b) => a - b));
    });
  });

  it('handles an empty field', () => {
    const race = make([]);
    stepRace(race);
    expect(standings(race)).toEqual([]);
  });
});

describe('balance', () => {
  it('keeps the default heat close and lively', () => {
    const race = heat();
    let leader = names(race)[0];
    let changes = 0;
    run(race, (r) => r.cars.filter((c) => c.finishedAt !== null).length >= 3, (r) => {
      const now = standings(r)[0];
      if (now.finishedAt === null && now.login !== leader) {
        leader = now.login;
        changes++;
      }
    });
    const [first, , third] = standings(race).map((c) => c.finishedAt as number);
    expect(changes).toBeGreaterThanOrEqual(3);
    expect(third - first).toBeLessThan(8);
  });
});
