import { describe, expect, it } from 'vitest';
import { generateField } from '../data/mockSource';
import { callout, newMemory, photoFinish, type Duel } from './drama';
import { BALANCE, createRace, entrants, standings, startingGrid, stepRace, type Race } from './race';

const heat = (seed = 1, player: string | null = null) =>
  createRace(startingGrid(entrants(generateField(22), 'commits')), { ...BALANCE, totalLaps: 5, pace: 1 / 27.9 }, player, seed);
const put = (race: Race, progs: number[]) => {
  race.elapsed = 100;
  race.cars.forEach((c, i) => (c.prog = progs[i] ?? 1 - i * 0.02));
};

describe('photo finish', () => {
  it('needs two close cars, near the line', () => {
    const race = heat();
    put(race, [4.99, 4.985]);
    expect(photoFinish(race, null)).toMatchObject({ logins: [race.cars[0].login, race.cars[1].login], place: 1, result: null });
    put(race, [4.99, 4.95]);
    expect(photoFinish(race, null)).toBeNull();
    put(race, [4.9, 4.899]);
    expect(photoFinish(race, null)).toBeNull();
  });

  it('is about the driver when there is one', () => {
    const progs = [4.99, 4.985, 4.9];
    const race = heat(1, heat().cars[2].login);
    put(race, progs);
    expect(photoFinish(race, null)).toBeNull();
    put(race, [4.999, 4.99, 4.988]);
    expect(photoFinish(race, null)).toMatchObject({ place: 2 });
  });

  it('names the true winner and gap', () => {
    let seen = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const race = heat(seed);
      let duel: Duel | null = null;
      while (race.cars.filter((c) => c.finishedAt !== null).length < 5) {
        stepRace(race);
        duel = photoFinish(race, duel);
      }
      if (!duel) continue;
      seen++;
      const order = standings(race);
      const win = order.findIndex((c) => c.login === duel?.result?.winner);
      expect(win + 1).toBe(duel.place);
      expect(duel.logins).toContain(order[win].login);
      expect(duel.result?.gap).toBeGreaterThanOrEqual(0);
    }
    expect(seen).toBeGreaterThan(2);
  });
});

describe('callouts', () => {
  it('announces the final lap once', () => {
    const race = heat();
    const m = newMemory();
    put(race, [4.001]);
    expect(callout(race, m)?.text).toBe('Final lap');
    expect(callout(race, m)).toBeNull();
  });

  it('tells the driver about taking and losing the lead, but not when pitting', () => {
    const race = heat(1, heat().cars[1].login);
    const [a, me] = race.cars;
    const m = newMemory();
    put(race, [2.5, 2.4]);
    expect(callout(race, m)).toBeNull();
    me.prog = 2.6;
    expect(callout(race, m)?.text).toBe('You take the lead');
    race.elapsed += 20;
    a.prog = 2.7;
    expect(callout(race, m)?.text).toBe('You lose the lead');

    me.prog = 2.8;
    race.elapsed += 20;
    callout(race, m);
    race.elapsed += 20;
    me.status = 'pitting';
    a.prog = 2.9;
    expect(callout(race, m)).toBeNull();
  });

  it('does not miss a lead taken right after other news', () => {
    const race = heat(1, heat().cars[1].login);
    const m = newMemory();
    put(race, [3.99, 4.001]);
    expect(callout(race, m)?.text).toBe('Final lap');
    race.elapsed += 1;
    expect(callout(race, m)).toBeNull();
    race.elapsed += 2.5;
    expect(callout(race, m)?.text).toBe('You take the lead');
  });

  it('counts only cars that were really passed', () => {
    const race = heat(1, heat().cars[4].login);
    const m = newMemory();
    put(race, [2.504, 2.503, 2.502, 2.501, 2.5]);
    callout(race, m);
    race.elapsed += 1;
    race.cars[4].prog = 2.503;
    race.cars[2].status = 'pitting';
    race.cars[1].prog = 2.5025;
    expect(callout(race, m)).toBeNull(); // two passed on track, one in the pits
    race.elapsed += 1;
    race.cars[2].status = 'running';
    expect(callout(race, m)?.text).toBe('3 cars passed, now P2');
  });
});
