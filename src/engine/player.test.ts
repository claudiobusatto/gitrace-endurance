import { describe, expect, it } from 'vitest';
import { generateField } from '../data/mockSource';
import { BALANCE, LANE_OFFSET, TOW_FULL, createRace, entrants, fuelToFinish, pressBoost, pressPit, pressSteer, standings, startingGrid, stepRace, type Race, type RaceCar } from './race';

const CFG = { ...BALANCE, totalLaps: 5, pace: 1 / 27.9 };
const FIELD = startingGrid(entrants(generateField(22), 'commits'));

type Plan = (race: Race, me: RaceCar) => void;
function drive(login: string, plan: Plan, field = FIELD) {
  const race = createRace(field, CFG, login);
  const me = race.cars.find((c) => c.login === login) as RaceCar;
  let limped = false;
  for (let i = 0; i < 60 * 400 && race.cars.some((c) => c.finishedAt === null); i++) {
    if (me.finishedAt === null) plan(race, me);
    stepRace(race);
    limped ||= me.finishedAt === null && me.status === 'limping';
  }
  return { race, me, limped, time: me.finishedAt as number, pos: standings(race).indexOf(me) + 1 };
}
const idle: Plan = () => {};
const pitWhenNeeded: Plan = (race, me) => {
  const lap = Math.floor(me.prog);
  const toLine = lap + 1 - me.prog;
  const left = race.cfg.totalLaps - lap - 1;
  const need = left > 0 && me.fuel - toLine < Math.min(1, left);
  if (me.status === 'running' && me.prog > 0 && need !== me.pitCall) pressPit(race);
  if (me.refuelling && me.fuel >= race.cfg.totalLaps - me.prog + 0.3) pressPit(race);
};
const withBoosts: Plan = (race, me) => {
  pitWhenNeeded(race, me);
  if (me.prog > race.cfg.totalLaps - 0.6) pressBoost(race);
};

describe('steering', () => {
  // The driver `behind` laps back from one other car, in the same lane.
  const pair = (behind: number) => {
    const race = createRace(FIELD.slice(0, 2), CFG, FIELD[1].login);
    const [other, me] = race.cars;
    for (const c of race.cars) {
      c.lane = 1;
      c.off = LANE_OFFSET[1];
    }
    me.prog = 0.3;
    other.prog = 0.3 + behind;
    return { race, me, other };
  };
  const run = (race: Race, s: number) => {
    for (let i = 0; i < s * 60; i++) stepRace(race);
  };

  it('changes one lane per press, and stays on the road', () => {
    const { race, me } = pair(0.4);
    pressSteer(race, 1);
    run(race, 1);
    expect(me.lane).toBe(2);
    for (let i = 0; i < 4; i++) {
      pressSteer(race, 1);
      run(race, 1);
    }
    expect(me.lane).toBe(LANE_OFFSET.length - 1);
  });

  it('waits for room, then gives up', () => {
    const { race, me, other } = pair(0);
    other.lane = 2;
    other.off = LANE_OFFSET[2];
    pressSteer(race, 1);
    stepRace(race);
    expect(me.lane).toBe(1);
    expect(me.wish).toBe(1);
    for (let i = 0; i < 60; i++) {
      other.prog = me.prog;
      stepRace(race);
    }
    expect(me.lane).toBe(1);
    expect(me.wish).toBe(0);
  });

  it('holds its lane after steering, then steers itself again', () => {
    const { race, me, other } = pair(0.008);
    pressSteer(race, 1);
    me.wish = 0;
    other.form = 0.8; // slow car in the way
    run(race, 4);
    expect(me.lane).toBe(1);
    run(race, 6);
    expect(me.lane).not.toBe(1);
  });

  it('slings past when steering out of a full tow, more so in a weak car', () => {
    const gain = (allowance: number, tow: number) => {
      const { race, me } = pair(0.4);
      me.allowance = allowance;
      me.tow = tow;
      pressSteer(race, 1);
      run(race, 2);
      return me.prog;
    };
    expect(gain(8, TOW_FULL)).toBeGreaterThan(gain(3, TOW_FULL) + 0.005);
    expect(gain(3, TOW_FULL)).toBeGreaterThan(gain(3, 0));
  });

  it('is only for the driver', () => {
    const race = createRace(FIELD, CFG);
    pressSteer(race, 1);
    let slung = false;
    while (race.cars.every((c) => c.finishedAt === null)) {
      stepRace(race);
      slung ||= race.cars.some((c) => c.sling > 0 || c.wish !== 0);
    }
    expect(slung).toBe(false);
  });
});

describe('player car', () => {
  it('is never boxed by the crew: ignoring fuel means running dry', () => {
    const r = drive('mira.dev', idle);
    expect(r.limped).toBe(true);
    expect(r.time).toBeGreaterThan(drive('mira.dev', pitWhenNeeded).time + 1);
  });

  it('boosts gain time, burn extra fuel, and run out', () => {
    const plain = drive('mira.dev', pitWhenNeeded, [FIELD.find((e) => e.login === 'mira.dev')!]);
    const boosted = drive('mira.dev', withBoosts, [FIELD.find((e) => e.login === 'mira.dev')!]);
    expect(plain.time - boosted.time).toBeGreaterThan(0.6);
    expect(boosted.me.boosts).toBe(0);
    expect(plain.me.boosts).toBe(plain.me.allowance);
  });

  it('can cancel a pit call before the line', () => {
    const race = createRace(FIELD, CFG, 'octo-kate');
    const me = race.cars.find((c) => c.login === 'octo-kate') as RaceCar;
    pressPit(race);
    expect(me.pitCall).toBe(true);
    pressPit(race);
    while (me.prog < 1.05) stepRace(race);
    expect(me.status).not.toBe('pitting');
  });

  it('can leave the box early with less fuel', () => {
    const fuelOut = (early: boolean) => {
      const race = createRace(FIELD, CFG, 'octo-kate');
      const me = race.cars.find((c) => c.login === 'octo-kate') as RaceCar;
      pressPit(race);
      while (!me.refuelling) stepRace(race);
      const from = me.fuel;
      while (me.refuelling) {
        if (early && me.fuel > from + 0.2) pressPit(race);
        stepRace(race);
      }
      return me.fuel;
    };
    expect(fuelOut(true)).toBeLessThan(fuelOut(false) - 0.5);
  });

  it('can use every boost on the fuel the panel asks for', () => {
    const [e] = FIELD.filter((x) => x.login === 'octo-kate');
    const race = createRace([e], CFG, e.login);
    const me = race.cars[0];
    me.prog = 4.05;
    me.fuel = fuelToFinish(race, me) + 0.005;
    while (me.finishedAt === null) {
      pressBoost(race);
      stepRace(race);
      expect(me.status).toBe('running');
    }
    expect(me.boosts).toBe(0);
  });

  it('leaves buttons without effect for a spectator', () => {
    const race = createRace(FIELD, CFG);
    pressPit(race);
    pressBoost(race);
    expect(race.cars.some((c) => c.pitCall || c.boostLeft > 0)).toBe(false);
  });
});
