import { describe, expect, it } from 'vitest';
import type { Racer } from '../data/types';
import { generateField } from '../data/mockSource';
import { bend, createRace, currentLap, entrants, gapLabel, standings, stepRace, type Race, type RaceConfig } from './race';

const CFG: RaceConfig = { totalLaps: 2, pace: 1 / 38.7, fuelPerLap: 55, refuelRate: 45, rejoinFuel: 100 };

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
const allHome = (r: Race) => r.cars.every((c) => c.finishedAt !== null);
const names = (r: Race) => standings(r).map((c) => c.login);

describe('finish order', () => {
  it('goes to the first car over the line, not the highest score', () => {
    // `star` scores higher but has no fuel for the distance; `steady` does.
    const race = make([racer('star', { commits: 20, reviews: 1100 }), racer('steady', { commits: 500 })]);
    expect(race.cars[0].login).toBe('star');
    run(race, allHome);
    expect(names(race)).toEqual(['steady', 'star']);
  });

  it('ranks finishers by finish time', () => {
    const race = run(make(generateField(22)), allHome);
    const times = standings(race).map((c) => c.finishedAt as number);
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });

  it('is identical on every replay', () => {
    const a = run(make(generateField(22)), allHome);
    const b = run(make(generateField(22)), allHome);
    expect(names(a)).toEqual(names(b));
  });
});

describe('pace', () => {
  it('lets a faster car from the back overtake', () => {
    const race = make([racer('fast'), racer('slow', { commits: 200 })]);
    race.cars[0].prog = -0.05;
    expect(names(race)[0]).toBe('slow');
    run(race, allHome);
    expect(names(race)[0]).toBe('fast');
  });

  it('makes low grip cost time in corners only', () => {
    const race = make([racer('smooth', { consistency: 1 }), racer('ragged', { consistency: 0 })]);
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
    const race = make(generateField(22));
    run(race, allHome, (r) => {
      const on = r.cars.filter((c) => c.status === 'running');
      for (const a of on) {
        for (const b of on) {
          if (a.slot >= b.slot || Math.abs(a.off - b.off) > 15) continue;
          const d = Math.abs(a.prog - b.prog) % 1;
          expect(Math.min(d, 1 - d), `${a.login} / ${b.login} at ${r.elapsed.toFixed(1)}s`).toBeGreaterThan(0.0035);
        }
      }
    });
  });
});

describe('fuel and pit stops', () => {
  it('burns commits per lap driven', () => {
    const race = run(make([racer('solo')]), (r) => r.cars[0].prog >= 1);
    expect(race.cars[0].fuel).toBeCloseTo(500 - 55, 0);
  });

  it('limps, pits at the line, refuels and rejoins', () => {
    const seen: string[] = [];
    const race = run(make([racer('dry', { commits: 20 })]), allHome, (r) => {
      const s = r.cars[0].status;
      if (seen[seen.length - 1] !== s) seen.push(s);
    });
    expect(seen).toEqual(['running', 'limping', 'pitting', 'running']);
    expect(race.cars[0].fuel).toBeGreaterThan(0);
  });

  it('costs time compared with a full tank', () => {
    const time = (commits: number) => run(make([racer('x', { commits })]), allHome).cars[0].finishedAt as number;
    expect(time(20)).toBeGreaterThan(time(500) + 10);
  });

  it('can finish on fumes without a pit stop', () => {
    const before: string[] = [];
    run(make([racer('fumes', { commits: 100 })]), allHome, (r) => {
      if (r.cars[0].finishedAt === null) before.push(r.cars[0].status);
    });
    expect(before).toContain('limping');
    expect(before).not.toContain('pitting');
  });
});

describe('laps and gaps', () => {
  it('never counts laps or distance backwards, even when the leader pits', () => {
    const race = make(generateField(22));
    let lap = 1;
    let prog = race.cars.map((c) => c.prog);
    run(race, allHome, (r) => {
      expect(currentLap(r)).toBeGreaterThanOrEqual(lap);
      lap = currentLap(r);
      r.cars.forEach((c, i) => expect(c.prog).toBeGreaterThanOrEqual(prog[i]));
      prog = r.cars.map((c) => c.prog);
    });
    expect(lap).toBe(2);
  });

  it('shows gaps that follow the cars', () => {
    const race = make([racer('fast'), racer('slow', { commits: 250 })]);
    const gap = () => parseFloat(gapLabel(race, race.cars[0], race.cars[1]));
    const atStart = gap();
    run(race, (r) => r.elapsed > 20);
    expect(gap()).toBeGreaterThan(atStart + 1);
  });

  it('shows gaps that grow down the order', () => {
    run(make(generateField(22)), allHome, (r) => {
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
