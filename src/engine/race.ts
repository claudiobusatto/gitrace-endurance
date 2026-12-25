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
  /** Commits (fuel) burned per lap. */
  fuelPerLap: number;
  /** Commits refuelled per second while parked in the box. */
  refuelRate: number;
  /** Commits (fuel) needed before a parked car may rejoin the circuit. */
  rejoinFuel: number;
}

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
  commits: number;
  maxFuel: number;
}

export interface RaceCar extends Entrant {
  /** Starting slot, 0 = pole. */
  slot: number;
  /** Cumulative laps. Never decreases, including through the box lane. */
  prog: number;
  /** Laps per second over the last step. */
  v: number;
  fuel: number;
  status: CarStatus;
  /** Lap boundary where a limping car turns into the box lane. */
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
}

export interface Race {
  cfg: RaceConfig;
  cars: RaceCar[];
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
// Out-of-gas cars crawl at this fraction of their pace.
const LIMP = 0.4;
// The box lane rejoins the circuit at the end of the front stretch, the first
// of the six equal progress segments in track.ts.
export const PIT_EXIT = 1 / 6;
// How fast a car moves along the box lane (lane-fraction per second).
const PIT_RATE = 0.16;
// Stall row spread along the lane fraction.
const STALL_U0 = 0.18;
const STALL_U1 = 0.84;
// Traffic, in laps: look for a way past at LOOK, sit in the queue at FOLLOW.
const LOOK = 0.012;
const FOLLOW = 0.005;
const LANE_RATE = 60; // lateral offset units per second
const CAR_WIDTH = 22; // lateral offset units, with a little air

const frac = (x: number) => x - Math.floor(x);

/** Entrants in grid order: highest score on pole. */
export function entrants(racers: Racer[], metric: Metric): Entrant[] {
  const scored = racers.map((r) => ({ r, s: score(r.activity) }));
  const fieldMax = scored.reduce((m, x) => Math.max(m, x.s), 1);
  scored.sort((a, b) => b.s - a.s);
  return scored.map(({ r, s }) => {
    const t = tier(s);
    const commits = r.activity.commits;
    return {
      login: r.login,
      model: r.model,
      color: livery(r.login),
      tier: t.n,
      tierName: t.name,
      metric: metricValue(r.activity, metric),
      speed: speed(s, fieldMax),
      grip: grip(r.activity.consistency),
      commits,
      maxFuel: Math.max(commits, 100),
    };
  });
}

export function createRace(field: Entrant[], cfg: RaceConfig): Race {
  const n = field.length;
  const gap = Math.min(GRID_GAP, 1 / Math.max(1, n));
  return {
    cfg,
    cars: field.map((e, i) => {
      const lane = i % LANE_OFFSET.length;
      return {
        ...e,
        slot: i,
        prog: -i * gap,
        v: cfg.pace * e.speed,
        fuel: e.commits,
        status: 'running',
        pitTarget: 0,
        pitU: 0,
        stallU: STALL_U0 + (STALL_U1 - STALL_U0) * (n > 1 ? i / (n - 1) : 0.5),
        refuelling: false,
        lane,
        off: LANE_OFFSET[lane],
        finishedAt: null,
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
  const pace = race.cfg.pace * leader.speed;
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
  let v = race.cfg.pace * car.speed * corner * (car.status === 'limping' ? LIMP : 1);

  const settled = car.off === LANE_OFFSET[car.lane]; // one lane change at a time

  // Out-of-gas cars pull over to the infield, where the box lane is.
  if (settled && car.status === 'limping' && car.lane > 0 && laneClear(race.cars, car, car.lane - 1)) car.lane--;

  let ahead: RaceCar | null = null;
  let gap = LOOK;
  for (const o of race.cars) {
    if (o === car || o.status === 'pitting') continue;
    if (o.lane !== car.lane && Math.abs(o.off - car.off) >= CAR_WIDTH) continue;
    const d = frac(o.prog - car.prog);
    if (d > 0 && d < gap) {
      gap = d;
      ahead = o;
    }
  }
  if (ahead && ahead.v < v) {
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
  const { refuelRate, rejoinFuel } = race.cfg;
  const before = car.prog;
  if (car.refuelling) {
    car.fuel += refuelRate * dt;
    if (car.fuel >= rejoinFuel) car.refuelling = false;
  } else {
    const parked = car.fuel >= rejoinFuel;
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

/** Advance the race by dt seconds. Mutates `race`. */
export function stepRace(race: Race, dt: number = STEP): void {
  const { fuelPerLap, totalLaps } = race.cfg;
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
      car.fuel -= fuelPerLap * (car.prog - before);
      if (car.fuel <= 0) {
        car.fuel = 0;
        car.status = 'limping';
        car.pitTarget = Math.floor(car.prog) + 1; // crawl to the next pit entry
        raisePit(race, car, `${car.login} runs dry — limping to the pits`);
      }
    } else if (car.prog >= car.pitTarget) {
      car.status = 'pitting';
      car.pitU = 0;
      car.refuelling = false;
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
