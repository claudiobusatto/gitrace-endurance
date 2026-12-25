// The rivals' pit walls: when to stop, how much to fill, when to boost. They
// read the race and use its seeded dice, so a heat replays from its seed.

import type { Race, RaceCar } from './race';

/** Fuel margin, in laps, a crew wants in hand. */
export const RESERVE = 0.03;

/** Fewest stops to cover `laps` from the line. Cars can only stop at the line. */
export function stopsNeeded(fuel: number, tank: number, laps: number): number {
  const first = Math.max(0, Math.floor(fuel - RESERVE));
  if (first >= laps) return 0;
  return Math.ceil((laps - first) / Math.max(1, Math.floor(tank - RESERVE)));
}

/** Stop at the next line, given the fuel left there and `toGo` laps after it? */
export function wantsStop(race: Race, car: RaceCar, fuel: number, toGo: number): boolean {
  if (stopsNeeded(fuel, car.tank, toGo) === 0) return false;
  if (fuel < 1 + RESERVE) return true;
  const now = 1 + stopsNeeded(Math.min(car.tank, toGo + RESERVE), car.tank, toGo);
  const later = stopsNeeded(fuel - 1, car.tank, toGo - 1);
  // Same number of stops either way: a matter of style, so crews split.
  return now === later ? race.random() < car.eager : now < later;
}

/** Fuel to leave the box with: enough for the flag, or a full tank. */
export function fillFor(car: RaceCar, toGo: number, boostFuel: number): number {
  return Math.min(car.tank, toGo + RESERVE + car.boosts * boostFuel);
}

const CLOSE = 0.01; // laps to the car ahead that make a boost worth it
const KEEP = 2; // boosts saved for the last lap

/** Called every step for a rival that could boost. */
export function wantsBoost(race: Race, car: RaceCar, boostFuel: number, dt: number): boolean {
  const toGo = race.cfg.totalLaps - car.prog;
  if (car.prog < 0.3) return false; // let the start settle
  // Never boost away a planned stint.
  const toLine = 1 - (car.prog - Math.floor(car.prog));
  const spare = car.fuel - RESERVE - toLine;
  if (Math.floor(spare) !== Math.floor(spare - boostFuel) || spare < boostFuel) {
    if (car.fuel < toGo + boostFuel) return false;
  }
  if (toGo < 0.7) return race.random() < 0.5 * dt * 2;
  if (car.boosts <= KEEP) return false;
  const chasing = race.cars.some((o) => o !== car && o.status === 'running' && o.prog > car.prog && o.prog - car.prog < CLOSE);
  return chasing && race.random() < 0.12 * dt;
}
