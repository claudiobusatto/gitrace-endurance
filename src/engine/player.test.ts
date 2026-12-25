import { describe, expect, it } from 'vitest';
import { generateField } from '../data/mockSource';
import { BALANCE, BOOSTS, createRace, entrants, fuelToFinish, pressBoost, pressPit, standings, startingGrid, stepRace, type Race, type RaceCar } from './race';

const CFG = { ...BALANCE, totalLaps: 3, pace: 1 / 38.7 };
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

describe('player car', () => {
  it('is never boxed by the crew: ignoring fuel means running dry', () => {
    const r = drive('mira.dev', idle);
    expect(r.limped).toBe(true);
    expect(r.time).toBeGreaterThan(drive('mira.dev', pitWhenNeeded).time + 5);
  });

  it('boosts gain time, burn extra fuel, and run out', () => {
    const plain = drive('mira.dev', pitWhenNeeded, [FIELD.find((e) => e.login === 'mira.dev')!]);
    const boosted = drive('mira.dev', withBoosts, [FIELD.find((e) => e.login === 'mira.dev')!]);
    expect(plain.time - boosted.time).toBeGreaterThan(0.6);
    expect(boosted.me.boosts).toBe(0);
    expect(plain.me.boosts).toBe(BOOSTS);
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
    me.prog = 2.05;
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
    expect(race.cars.some((c) => c.pitCall || c.boostLeft > 0 || c.boosts > 0)).toBe(false);
  });
});
