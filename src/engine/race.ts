// The race step — pure rules, no React and no screen coordinates. Every car has
// its own pace, fuel and track position; the running order is whatever the cars
// actually do on the circuit. All chance comes from the heat's seed: same field,
// seed and driver in, same race out, so a heat can be replayed and tested.

import type { ChassisModel, Racer } from '../data/types';
import { fillFor, wantsBoost, wantsStop } from './crew';
import { bayU, LANE_IN, LANE_OUT } from './pits';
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
  /** How much of the grip gap reaches the track, 0..1. Corners are two thirds of a lap. */
  cornering: number;
  /** Share of pace lost to a full field-best tank. */
  weight: number;
  /** Share of pace gained in another car's slipstream. */
  draft: number;
  /** Largest share of pace a car gains or loses with its form of the day. */
  form: number;
  /** Share of pace the weakest car gains by steering out of a tow. Strong cars gain less. */
  sling: number;
}

/** Balance, tuned over many generated fields for close races (see race.test.ts). */
export const BALANCE = {
  tankMin: 2.15, tankMax: 3.5, refuelRate: 0.9, spread: 0.05, cornering: 0.13, weight: 0.03, draft: 0.06, form: 0.01, sling: 0.28,
};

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
  /** Boosts for the heat. Weaker cars get more. */
  allowance: number;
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
  /** Will use its box on this trip down the box lane. */
  stops: boolean;
  /** Parked in its box, out of the way of the box lane. */
  boxed: boolean;
  /** Pace factor for this heat. */
  form: number;
  /** Rival crews: how keen to stop early, 0..1. */
  eager: number;
  lane: number;
  /** Actual lateral offset; eases toward the lane's offset. */
  off: number;
  finishedAt: number | null;
  /** Box at the next pass of the line. Set by the driver, or by a rival's crew. */
  pitCall: boolean;
  /** Rivals: the last lap their crew made a decision for. */
  planned: number;
  /** Boosts left, and seconds left on the one in use. */
  boosts: number;
  boostLeft: number;
  /** Seconds spent close behind another car, up to TOW_FULL. */
  tow: number;
  /** Seconds left of the extra pace from pulling out of a tow. */
  sling: number;
  /** Driver only: lane change asked for (-1 infield, 1 outside, 0 none), and when it lapses. */
  wish: number;
  wishUntil: number;
  /** Driver only: the car keeps its lane until this race time, then steers itself again. */
  holdUntil: number;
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
  /** The heat's seeded dice, 0..1. */
  random: () => number;
}

/** Lateral lane offsets, infield first. */
export const LANE_OFFSET = [-66, -22, 22, 66];
/** The physics always runs at this step, so frame rate cannot change a result. */
export const STEP = 1 / 60;

// Laps between consecutive grid slots, capped so a huge field still fits a lap.
const GRID_GAP = 0.004;
// Out-of-gas cars crawl at this fraction of their pace.
const LIMP = 0.5;
// Lap fraction where crews decide, and where cars that will stop head infield.
const PIT_BOARD = 0.6;
// The box lane rejoins the circuit at the end of the front stretch, the first
// of the six equal progress segments in track.ts.
export const PIT_EXIT = 1 / 6;
// How fast a car moves along the box lane (lane-fraction per second).
const PIT_RATE = 0.16;
// Room a car keeps to the next one in the box lane, as a lane fraction.
export const PIT_GAP = 0.02;
// Traffic, in laps: look for a way past at LOOK, sit in the queue at FOLLOW.
const LOOK = 0.012;
const FOLLOW = 0.005;
// How far back a car still gets a tow.
const TOW = 0.03;
// A driver who sits in a tow closer than LOOK, then steers out, slings past.
// Rivals and the autopilot never do.
export const TOW_FULL = 2; // s of tow that count
const TOW_MIN = 0.8; // s needed for any sling at all
const HOLD_LANE = 8; // s after steering before the car picks lanes again
const WISH = 0.8; // s a lane change waits for room
// Boosts: how many for the strongest and the weakest car, how long, how much
// pace, and the fuel burn.
const BOOSTS_MIN = 3;
const BOOSTS_MAX = 8;
export const BOOST_TIME = 3; // s
const BOOST_PACE = 0.35;
const BOOST_BURN = 1.2;
const MIN_FILL = 0.15; // laps, the least a car leaves the box with
const LANE_RATE = 60; // lateral offset units per second
const CAR_WIDTH = 22; // lateral offset units, with a little air

const frac = (x: number) => x - Math.floor(x);

// How a value compares with the field, 0..1. Real repos often have one person
// far ahead of everyone. Mixing in the rank keeps them in front without leaving
// the rest of the field all alike at the bottom.
const RANK_SHARE = 0.8;
function standing(all: number[], value: number): number {
  const beaten = all.filter((o) => o < value).length / Math.max(1, all.length - 1);
  return RANK_SHARE * beaten + (1 - RANK_SHARE) * Math.sqrt(Math.max(0, value) / Math.max(1, ...all));
}

// Small, fast, seedable generator (mulberry32).
function dice(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** Entrants by strength, highest score first. */
export function entrants(racers: Racer[], metric: Metric): Entrant[] {
  const scored = racers.map((r) => ({ r, s: score(r.activity) }));
  const scores = scored.map((x) => x.s);
  const commits = racers.map((x) => x.activity.commits);
  scored.sort((a, b) => b.s - a.s);
  return scored.map(({ r, s }, rank) => {
    const t = tier(s);
    const weak = rank / Math.max(1, scored.length - 1);
    return {
      login: r.login,
      model: r.model,
      color: livery(r.login),
      tier: t.n,
      tierName: t.name,
      metric: metricValue(r.activity, metric),
      speed: speed(standing(scores, s), 1),
      allowance: Math.round(BOOSTS_MIN + (BOOSTS_MAX - BOOSTS_MIN) * weak),
      grip: grip(r.activity.consistency),
      stamina: standing(commits, r.activity.commits),
    };
  });
}

/** Reversed grid, as in a sprint race: the strongest car has the most to pass. */
export function startingGrid(field: Entrant[]): Entrant[] {
  return [...field].reverse();
}

export function createRace(field: Entrant[], cfg: RaceConfig, player: string | null = null, seed = 1): Race {
  const random = dice(seed);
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
        stallU: bayU(i),
        refuelling: false,
        stops: false,
        boxed: false,
        form: 1 + cfg.form * (2 * random() - 1),
        eager: random(),
        lane,
        off: LANE_OFFSET[lane],
        finishedAt: null,
        pitCall: false,
        planned: 0,
        boosts: e.allowance,
        boostLeft: 0,
        tow: 0,
        sling: 0,
        wish: 0,
        wishUntil: 0,
        holdUntil: 0,
      };
    }),
    elapsed: 0,
    events: [],
    announcedLeader: field[0]?.login ?? '',
    leadCd: 0,
    pitCd: 0,
    lastLap: 0,
    random,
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
  const corner = 1 - (1 - car.grip) * race.cfg.cornering * bend(car.prog);
  const { pace, weight, draft, tankMax } = race.cfg;
  let v = pace * racePace(race.cfg, car) * car.form * corner * (1 - weight * (car.fuel / tankMax));
  if (car.status === 'limping') v *= LIMP;
  if (car.boostLeft > 0) v *= 1 + BOOST_PACE;
  if (car.sling > 0 && car.status === 'running') v *= 1 + race.cfg.sling * (car.allowance / BOOSTS_MAX) ** 2;
  car.sling = Math.max(0, car.sling - dt);

  const settled = car.off === LANE_OFFSET[car.lane]; // one lane change at a time
  const lane = car.lane;

  // Cars about to stop pull over to the infield, where the box lane starts, and
  // ease off a little when somebody is in the way.
  const inbound = car.status === 'limping' || (car.pitCall && car.prog > 0 && frac(car.prog) > PIT_BOARD);
  if (inbound && settled && car.lane > 0) {
    if (laneClear(race.cars, car, car.lane - 1)) car.lane--;
    else v *= 0.88;
  }

  if (race.elapsed > car.wishUntil || inbound) car.wish = 0;
  if (car.wish !== 0 && settled) {
    const next = car.lane + car.wish;
    if (laneClear(race.cars, car, next)) {
      car.lane = next;
      if (car.tow >= TOW_MIN) car.sling = car.tow;
      car.tow = 0;
      car.wish = 0;
    }
  }

  let ahead: RaceCar | null = null;
  let gap = TOW;
  for (const o of race.cars) {
    if (o === car) continue;
    let d = frac(o.prog - car.prog);
    if (o.status === 'pitting') {
      // A car on its way in queues behind those still in the pit entry, from
      // whatever lane they came: they all end up in the same one.
      if (!inbound || o.boxed || o.pitU >= LANE_IN) continue;
      d = Math.max(1e-6, 1 - frac(car.prog) + (along(o) + fan(car)) * PIT_EXIT);
    } else if (o.lane !== car.lane && Math.abs(o.off - car.off) >= CAR_WIDTH) continue;
    if (d > 0 && d < gap) {
      gap = d;
      ahead = o;
    }
  }
  const towed = ahead !== null && ahead.status === 'running' && car.status === 'running';
  if (towed) v *= 1 + draft;
  car.tow = towed && gap < LOOK ? Math.min(TOW_FULL, car.tow + dt) : Math.max(0, car.tow - 2 * dt);
  // Do not take the wheel back while the driver's tow is still building.
  if (race.elapsed < car.holdUntil && towed && gap < LOOK && car.tow < TOW_FULL) {
    car.holdUntil = Math.max(car.holdUntil, race.elapsed + 2);
  }
  if (ahead && gap < LOOK && ahead.v < v) {
    const way =
      settled && !inbound && car.lane === lane && race.elapsed >= car.holdUntil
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

// How far along the box lane a car is, for spacing. The entry and exit fan out
// from the lane to the circuit, so cars from outer lanes have further to drive.
const FAN = 0.023 / 44; // lane fraction per unit of lateral offset
const fan = (c: RaceCar) => (c.off - LANE_OFFSET[0]) * FAN;
function along(c: RaceCar): number {
  const out = fan(c);
  if (c.pitU < LANE_IN) return c.pitU - out * (1 - c.pitU / LANE_IN);
  if (c.pitU > LANE_OUT) return c.pitU + out * ((c.pitU - LANE_OUT) / (1 - LANE_OUT));
  return c.pitU;
}

// Drive to the box, refuel, pull out, drive on, merge. The lane is one car wide,
// so cars queue in it and wait for a gap before they pull out. `prog` tracks the
// parallel stretch of circuit, so a car in the boxes keeps a true race position.
function pit(race: Race, car: RaceCar, dt: number): void {
  const before = car.prog;
  const inLane = race.cars.filter((o) => o !== car && o.status === 'pitting' && !o.boxed);
  if (car.boxed) {
    if (car.refuelling) {
      car.fuel += race.cfg.refuelRate * dt;
      if (car.fuel >= car.fillTo) car.refuelling = false;
    } else if (inLane.every((o) => Math.abs(along(o) - car.pitU) >= PIT_GAP)) {
      car.boxed = false;
    }
  } else {
    const box = car.stops && car.pitU < car.stallU;
    let to = Math.min(box ? car.stallU : 1, car.pitU + PIT_RATE * dt);
    const at = along(car);
    const steep = car.pitU < LANE_IN || car.pitU > LANE_OUT ? 1 + fan(car) / LANE_IN : 1;
    for (const o of inLane) {
      const next = along(o);
      if (next > at || (next === at && o.slot < car.slot)) to = Math.min(to, car.pitU + (next - PIT_GAP - at) / steep);
    }
    car.pitU = Math.max(car.pitU, to);
    if (box && car.pitU >= car.stallU) car.boxed = car.refuelling = true;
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

/** Extra fuel, in laps, that one boost burns. */
const boostFuel = (cfg: RaceConfig) => BOOST_TIME * cfg.pace * (1 + BOOST_PACE) * (BOOST_BURN - 1);

/** Fuel, in laps, to reach the flag with every remaining boost used. */
export function fuelToFinish(race: Race, car: RaceCar): number {
  const spare = (car.boosts + car.boostLeft / BOOST_TIME) * boostFuel(race.cfg);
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
  if (car && canBoost(car)) fire(car);
}

/** The player's steering: -1 toward the infield (the driver's left), 1 away from it. */
export function pressSteer(race: Race, side: -1 | 1): void {
  const car = playerCar(race);
  if (!car || car.status !== 'running') return;
  car.holdUntil = race.elapsed + HOLD_LANE;
  const next = car.lane + side;
  if (next < 0 || next >= LANE_OFFSET.length) return;
  car.wish = side;
  car.wishUntil = race.elapsed + WISH;
}

const canBoost = (car: RaceCar) => car.status === 'running' && car.finishedAt === null && car.boosts > 0 && car.boostLeft === 0;

function fire(car: RaceCar): void {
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
    const mine = car.login === race.player;
    if (!mine && canBoost(car) && wantsBoost(race, car, boostFuel(race.cfg), dt)) fire(car);
    const lap = Math.floor(car.prog) + 1;
    if (!mine && car.status === 'running' && car.planned < lap && lap < totalLaps && car.prog - lap + 1 > PIT_BOARD) {
      car.planned = lap;
      car.pitCall = wantsStop(race, car, car.fuel - (lap - car.prog), totalLaps - lap);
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
    // At the line: box if dry, or if the driver or the crew calls it.
    const line = Math.floor(car.prog);
    if (line < 1 || line === Math.floor(before) || car.finishedAt !== null) continue;
    const toGo = totalLaps - line;
    if (car.status === 'limping' || car.pitCall) {
      if (car.status === 'running') raisePit(race, car, `${car.login} boxes for fuel`);
      car.status = 'pitting';
      car.pitTarget = line;
      car.pitU = (car.prog - line) / PIT_EXIT; // keep the bit already driven
      car.fillTo = mine ? car.tank : fillFor(car, toGo, boostFuel(race.cfg));
      car.stops = car.fuel < car.fillTo;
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
