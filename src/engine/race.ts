// The race step — pure rules, no React and no screen coordinates. Every car has
// its own pace, fuel and track position; the running order is whatever the cars
// actually do on the circuit. Same field in, same race out: there is no
// randomness, so a heat can be replayed and tested.

import type { ChassisModel, Racer } from '../data/types';
import { grip, livery, metricValue, score, speed, tier, type Metric } from './score';

// running: on the racing line. limping: out of gas, crawling to the pit line.
// pitting: in the box lane, driving to the stall, refuelling or driving out.
export type CarStatus = 'running' | 'limping' | 'pitting';

export interface RaceConfig {
  totalLaps: number;
  /** Laps per second for a car with speed 1. */
  pace: number;
  /** Tank size in laps for a car with no commits, and for the field's top committer. */
  tankMin: number;
  tankMax: number;
  /** Laps of fuel added per second while parked in the box. */
  refuelRate: number;
  /** How much of the score-based speed gap reaches the track, 0..1. */
  spread: number;
  /** Share of pace lost to a full field-best tank. */
  weight: number;
  /** Share of pace gained in another car's slipstream. */
  draft: number;
}

/** Balance, tuned over many generated fields for close races (see race.test.ts). */
export const BALANCE = { tankMin: 0.9, tankMax: 2, refuelRate: 0.35, spread: 0.08, weight: 0.05, draft: 0.06 };

/** What a racer brings to the grid. Fixed for the whole heat. */
export interface Entrant {
  login: string;
  model: ChassisModel;
  color: string;
  tier: number;
  tierName: string;
  metric: number;
  /** Top speed, 0.55..1. */
  speed: number;
  /** Fraction of top speed held at the apex, 0.7..1. */
  grip: number;
  /** How a car's commits compare with the field, 0..1. Decides the tank size. */
  stamina: number;
}

export interface RaceCar extends Entrant {
  /** Starting slot, 0 = pole. */
  slot: number;
  /** Cumulative laps. Never decreases, including through the box lane. */
  prog: number;
  /** Laps per second over the last step. */
  v: number;
  /** Fuel on board and tank size, in laps. */
  fuel: number;
  tank: number;
  /** Fuel level this pit stop fills to. */
  fillTo: number;
  status: CarStatus;
  /** Lap boundary where the car last turned into the box lane. */
  pitTarget: number;
  /** Progress along the box lane, 0..1. */
  pitU: number;
  /** This car's stall, as a box-lane fraction. */
  stallU: number;
  refuelling: boolean;
  lane: number;
  /** Actual lateral offset; eases toward the lane's offset. */
  off: number;
  finishedAt: number | null;
  /** Player only: box at the next pass of the line. */
  pitCall: boolean;
  /** Boosts left, and seconds left on the one in use. */
  boosts: number;
  boostLeft: number;
}

export interface Race {
  cfg: RaceConfig;
  cars: RaceCar[];
  /** The car a person drives. Its crew never decides for it. */
  player: string | null;
  elapsed: number;
  /** Messages raised since the caller last drained the list. */
  events: { text: string; color: string }[];
  announcedLeader: string;
  leadCd: number;
  pitCd: number;
  lastLap: number;
}

/** Lateral lane offsets, infield first. */
export const LANE_OFFSET = [-66, -22, 22, 66];
/** The physics always runs at this step, so frame rate cannot change a result. */
export const STEP = 1 / 60;

// Laps between consecutive grid slots, capped so a huge field still fits a lap.
const GRID_GAP = 0.004;
// Fuel margin, in laps, a crew wants in hand.
const RESERVE = 0.02;
// Out-of-gas cars crawl at this fraction of their pace.
const LIMP = 0.5;
// The box lane rejoins the circuit at the end of the front stretch, the first
// of the six equal progress segments in track.ts.
export const PIT_EXIT = 1 / 6;
// How fast a car moves along the box lane (lane-fraction per second).
const PIT_RATE = 0.11;
// Stall row spread along the lane fraction.
const STALL_U0 = 0.18;
const STALL_U1 = 0.84;
// Traffic, in laps: look for a way past at LOOK, sit in the queue at FOLLOW.
const LOOK = 0.012;
const FOLLOW = 0.005;
// How far back a car still gets a tow.
const TOW = 0.03;
// The player's boost: how many, how long, how much pace, and its fuel burn.
export const BOOSTS = 5;
export const BOOST_TIME = 3; // s
const BOOST_PACE = 0.35;
const BOOST_BURN = 1.2;
const MIN_FILL = 0.15; // laps, the least a car leaves the box with
const LANE_RATE = 60; // lateral offset units per second
const CAR_WIDTH = 22; // lateral offset units, with a little air

const frac = (x: number) => x - Math.floor(x);

// Real repos often have one maintainer with most of the commits. Mixing in the
// rank keeps the rest of the field from all getting the same tiny tank.
const RANK_SHARE = 0.8;
function stamina(racers: Racer[], commits: number, max: number): number {
  const beaten = racers.filter((o) => o.activity.commits < commits).length / Math.max(1, racers.length - 1);
  return RANK_SHARE * beaten + (1 - RANK_SHARE) * Math.sqrt(Math.max(0, commits) / max);
}

/** Entrants by strength, highest score first. */
export function entrants(racers: Racer[], metric: Metric): Entrant[] {
  const scored = racers.map((r) => ({ r, s: score(r.activity) }));
  const commitsMax = racers.reduce((m, x) => Math.max(m, x.activity.commits), 1);
  const fieldMax = scored.reduce((m, x) => Math.max(m, x.s), 1);
  scored.sort((a, b) => b.s - a.s);
  return scored.map(({ r, s }) => {
    const t = tier(s);
    return {
      login: r.login,
      model: r.model,
      color: livery(r.login),
      tier: t.n,
      tierName: t.name,
      metric: metricValue(r.activity, metric),
      speed: speed(s, fieldMax),
      grip: grip(r.activity.consistency),
      stamina: stamina(racers, r.activity.commits, commitsMax),
    };
  });
}

/** Reversed grid, as in a sprint race: the strongest car has the most to pass. */
export function startingGrid(field: Entrant[]): Entrant[] {
  return [...field].reverse();
}

export function createRace(field: Entrant[], cfg: RaceConfig, player: string | null = null): Race {
  const n = field.length;
  const gap = Math.min(GRID_GAP, 1 / Math.max(1, n));
  return {
    cfg,
    player,
    cars: field.map((e, i) => {
      const lane = i % LANE_OFFSET.length;
      const tank = cfg.tankMin + (cfg.tankMax - cfg.tankMin) * e.stamina;
      return {
        ...e,
        slot: i,
        prog: -i * gap,
        v: 0,
        fuel: tank,
        tank,
        fillTo: tank,
        status: 'running',
        pitTarget: 0,
        pitU: 0,
        stallU: STALL_U0 + (STALL_U1 - STALL_U0) * (n > 1 ? i / (n - 1) : 0.5),
        refuelling: false,
        lane,
        off: LANE_OFFSET[lane],
        finishedAt: null,
        pitCall: false,
        boosts: e.login === player ? BOOSTS : 0,
        boostLeft: 0,
      };
    }),
    elapsed: 0,
    events: [],
    announcedLeader: field[0]?.login ?? '',
    leadCd: 0,
    pitCd: 0,
    lastLap: 0,
  };
}

/** Pace on track, 0..1: the score-based speed with the field pulled together. */
export function racePace(cfg: RaceConfig, car: Entrant): number {
  return 1 - (1 - car.speed) * cfg.spread;
}

/** How deep into a corner a lap position is: 0 on the straights, 1 at an apex. */
export function bend(prog: number): number {
  const seg = frac(prog) * 6; // tri, t1, t2, bs, t3, t4
  if (seg >= 1 && seg < 3) return Math.sin(((seg - 1) / 2) * Math.PI);
  if (seg >= 4) return Math.sin(((seg - 4) / 2) * Math.PI);
  return 0;
}

/** Running order: finishers by finish time, then everyone else by distance. */
export function standings(race: Race): RaceCar[] {
  return [...race.cars].sort((a, b) => {
    if (a.finishedAt !== null && b.finishedAt !== null) return a.finishedAt - b.finishedAt || a.slot - b.slot;
    if (a.finishedAt !== null) return -1;
    if (b.finishedAt !== null) return 1;
    return b.prog - a.prog || a.slot - b.slot;
  });
}

export function currentLap(race: Race): number {
  const front = race.cars.reduce((m, c) => Math.max(m, c.prog), 0);
  return Math.min(race.cfg.totalLaps, Math.floor(front) + 1);
}

/** Gap to the leader as shown on the live order. */
export function gapLabel(race: Race, leader: RaceCar, car: RaceCar): string {
  if (car.finishedAt !== null && leader.finishedAt !== null) {
    return car === leader ? 'winner' : `+${(car.finishedAt - leader.finishedAt).toFixed(1)}s`;
  }
  if (car.status === 'pitting') return 'PIT';
  if (car.status === 'limping') return 'LOW';
  if (car === leader) return 'leader';
  // Everyone is timed at the leader's pace, so gaps always grow down the order.
  const pace = race.cfg.pace * racePace(race.cfg, leader);
  if (leader.finishedAt !== null) {
    const toGo = (race.cfg.totalLaps - car.prog) / pace;
    return `+${(race.elapsed - leader.finishedAt + toGo).toFixed(1)}s`;
  }
  const behind = leader.prog - car.prog;
  if (behind >= 1) return `+${Math.floor(behind)} lap`;
  return `+${(behind / pace).toFixed(1)}s`;
}

function laneClear(cars: RaceCar[], car: RaceCar, lane: number): boolean {
  return cars.every((o) => {
    // A car changing lanes takes up room in both until it is across.
    const inLane = o.lane === lane || Math.abs(o.off - LANE_OFFSET[lane]) < CAR_WIDTH;
    if (o === car || o.status === 'pitting' || !inLane) return true;
    const d = frac(o.prog - car.prog);
    return d >= FOLLOW && d <= 1 - FOLLOW;
  });
}

// Pick a lane and a speed for a car on the circuit, given the traffic ahead.
function drive(race: Race, car: RaceCar, dt: number): void {
  const corner = 1 - (1 - car.grip) * bend(car.prog);
  const { pace, weight, draft, tankMax } = race.cfg;
  let v = pace * racePace(race.cfg, car) * corner * (1 - weight * (car.fuel / tankMax));
  if (car.status === 'limping') v *= LIMP;
  if (car.boostLeft > 0) v *= 1 + BOOST_PACE;

  const settled = car.off === LANE_OFFSET[car.lane]; // one lane change at a time

  // Out-of-gas cars pull over to the infield, where the box lane is.
  if (settled && car.status === 'limping' && car.lane > 0 && laneClear(race.cars, car, car.lane - 1)) car.lane--;

  let ahead: RaceCar | null = null;
  let gap = TOW;
  for (const o of race.cars) {
    if (o === car || o.status === 'pitting') continue;
    if (o.lane !== car.lane && Math.abs(o.off - car.off) >= CAR_WIDTH) continue;
    const d = frac(o.prog - car.prog);
    if (d > 0 && d < gap) {
      gap = d;
      ahead = o;
    }
  }
  if (ahead && ahead.status === 'running' && car.status === 'running') v *= 1 + draft;
  if (ahead && gap < LOOK && ahead.v < v) {
    const way =
      settled && car.status === 'running'
        ? [car.lane - 1, car.lane + 1].find((l) => l >= 0 && l < LANE_OFFSET.length && laneClear(race.cars, car, l))
        : undefined;
    if (way !== undefined) car.lane = way;
    else if (gap < FOLLOW) v = ahead.v; // boxed in: wait for a gap
  }

  car.v = v;
  car.prog += v * dt;
  const target = LANE_OFFSET[car.lane];
  const move = LANE_RATE * dt;
  car.off += Math.max(-move, Math.min(move, target - car.off));
}

// Drive to the stall, refuel, drive out, merge. `prog` tracks the parallel
// stretch of circuit, so a car in the boxes still holds a true race position.
function pit(race: Race, car: RaceCar, dt: number): void {
  const { refuelRate } = race.cfg;
  const before = car.prog;
  if (car.refuelling) {
    car.fuel += refuelRate * dt;
    if (car.fuel >= car.fillTo) car.refuelling = false;
  } else {
    const parked = car.fuel >= car.fillTo;
    car.pitU = Math.min(parked ? 1 : car.stallU, car.pitU + PIT_RATE * dt);
    if (!parked && car.pitU >= car.stallU) car.refuelling = true;
  }
  car.prog = car.pitTarget + car.pitU * PIT_EXIT;
  car.v = (car.prog - before) / dt;
  if (car.pitU >= 1) {
    if (!laneClear(race.cars, car, car.lane)) return; // hold until there is room to merge
    car.status = 'running';
    raisePit(race, car, `${car.login} rejoins from the box lane`);
  }
}

function raisePit(race: Race, car: RaceCar, text: string): void {
  if (race.pitCd > 0 || car.finishedAt !== null) return;
  race.events.push({ text, color: car.color });
  race.pitCd = 2.5;
}

const playerCar = (race: Race) => race.cars.find((c) => c.login === race.player && c.finishedAt === null);

/** Fuel, in laps, to reach the flag with every remaining boost used. */
export function fuelToFinish(race: Race, car: RaceCar): number {
  const perBoost = BOOST_TIME * race.cfg.pace * (1 + BOOST_PACE) * (BOOST_BURN - 1);
  const spare = car.boosts * perBoost + (car.boostLeft / BOOST_TIME) * perBoost;
  return Math.max(0, race.cfg.totalLaps - car.prog) + spare;
}

/** The player's pit button: call or cancel a stop, or leave the box early. */
export function pressPit(race: Race): void {
  const car = playerCar(race);
  if (!car) return;
  if (car.refuelling) car.fillTo = Math.max(MIN_FILL, Math.min(car.fillTo, car.fuel));
  else if (car.status === 'running') car.pitCall = !car.pitCall;
}

/** The player's boost button. */
export function pressBoost(race: Race): void {
  const car = playerCar(race);
  if (!car || car.status !== 'running' || car.boosts === 0 || car.boostLeft > 0) return;
  car.boosts--;
  car.boostLeft = BOOST_TIME;
}

/** Advance the race by dt seconds. Mutates `race`. */
export function stepRace(race: Race, dt: number = STEP): void {
  const { totalLaps } = race.cfg;
  race.elapsed += dt;
  race.pitCd = Math.max(0, race.pitCd - dt);
  race.leadCd = Math.max(0, race.leadCd - dt);
  const hadWinner = race.cars.some((c) => c.finishedAt !== null);

  for (const car of race.cars) {
    if (car.status === 'pitting') {
      pit(race, car, dt);
      continue;
    }
    const before = car.prog;
    drive(race, car, dt);

    if (car.finishedAt === null && car.prog >= totalLaps) {
      car.finishedAt = race.elapsed - (car.prog - totalLaps) / car.v;
    }
    if (car.status === 'running') {
      car.fuel -= (car.prog - before) * (car.boostLeft > 0 ? BOOST_BURN : 1);
      car.boostLeft = Math.max(0, car.boostLeft - dt);
      if (car.fuel <= 0) {
        car.fuel = 0;
        car.boostLeft = 0;
        car.status = 'limping';
        raisePit(race, car, `${car.login} runs dry — limping to the pits`);
      }
    }
    // At the line: box if dry, or if the tank will not last another lap.
    const line = Math.floor(car.prog);
    if (line < 1 || line === Math.floor(before) || car.finishedAt !== null) continue;
    const toGo = totalLaps - line;
    const mine = car.login === race.player;
    if (car.status === 'limping' || (mine ? car.pitCall : car.fuel < Math.min(1, toGo) + RESERVE)) {
      if (car.status === 'running') raisePit(race, car, `${car.login} boxes for fuel`);
      car.status = 'pitting';
      car.pitTarget = line;
      car.pitU = (car.prog - line) / PIT_EXIT; // keep the bit already driven
      car.refuelling = false;
      car.fillTo = mine ? car.tank : Math.min(car.tank, toGo + RESERVE);
      car.pitCall = false;
      car.boostLeft = 0;
    }
  }

  const leader = standings(race)[0];
  if (!leader) return;
  if (leader.finishedAt !== null) {
    if (!hadWinner) race.events.push({ text: `${leader.login} takes the flag`, color: leader.color });
    return;
  }
  const lap = currentLap(race) - 1;
  if (lap > race.lastLap) {
    race.lastLap = lap;
    if (lap === totalLaps - 1) race.events.push({ text: `Final lap — ${leader.login} leads`, color: leader.color });
  }
  if (leader.login !== race.announcedLeader && race.leadCd <= 0) {
    race.announcedLeader = leader.login;
    race.leadCd = 1.5;
    race.events.push({ text: `${leader.login} takes the lead`, color: leader.color });
  }
}
