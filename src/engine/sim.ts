// The heat loop — runs the pure race rules (race.ts) on animation frames and
// turns race state into a snapshot the renderers can draw.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChassisModel, Racer } from '../data/types';
import {
  BALANCE, bend, createRace, currentLap, entrants, fuelToFinish, gapLabel, standings, startingGrid, pressBoost, pressPit, pressSteer, stepRace, LANE_OFFSET, STEP, TOW_FULL,
  type CarStatus, type Race, type RaceCar, type RaceConfig,
} from './race';
import { place } from './place';
import { direct, type Shot } from './director';
import { callout, newMemory, photoFinish, type Duel, type Tone } from './drama';
import { type Metric, METRIC_LABEL } from './score';
import { TRACK_SCALE } from './track';

export type Phase = 'grid' | 'racing' | 'checkered' | 'podium';

export interface CarState {
  login: string;
  model: ChassisModel;
  color: string;
  tier: number;
  sx: number;
  sy: number;
  h: number;
  /** Fuel on board and tank size, in laps. Commits decide the tank size. */
  fuel: number;
  maxFuel: number;
  status: CarStatus;
  /** Laps done. */
  prog: number;
  /** Engine effort: about 1 on a straight, less in corners, more in a boost. */
  rev: number;
}

export interface BoardRow {
  pos: number;
  login: string;
  color: string;
  tierName: string;
  metric: number;
  gap: string;
  pit: boolean;
}

/** What the driver's panel needs. Fuel and distances are in laps. */
export interface PlayerState {
  login: string;
  pos: number;
  fuel: number;
  tank: number;
  toGo: number;
  /** Fuel to the flag, counting the boosts still unused. */
  need: number;
  /** Distance to the next chance to pit. */
  toLine: number;
  status: CarStatus;
  refuelling: boolean;
  pitCall: boolean;
  boosts: number;
  boosting: boolean;
  /** Room to steer to the infield side, and away from it. */
  canLeft: boolean;
  canRight: boolean;
  /** Tow built up behind another car, 0..1. Steer out to use it. */
  tow: number;
  slinging: boolean;
  finished: boolean;
}

export interface GridSlot {
  login: string;
  color: string;
  slot: number;
  tank: number;
  boosts: number;
}

export interface RaceEvent {
  id: number;
  text: string;
  t: string;
  color: string;
}

export interface BannerState {
  id: number;
  text: string;
  tone: Tone | 'photo' | 'result';
}

export interface RaceSnapshot {
  phase: Phase;
  lap: number;
  totalLaps: number;
  clock: string;
  metricLabel: string;
  cars: CarState[];
  board: BoardRow[];
  events: RaceEvent[];
  /** What the TV director wants on camera. */
  shot: Shot;
  /** Speed of time: 1, or less in a photo finish. */
  slow: number;
  /** The camera belongs at the finish line. */
  atLine: boolean;
  banner: BannerState | null;
  player: PlayerState | null;
}

export interface RaceOptions {
  totalLaps?: number;
  metric?: Metric;
  /** Fixes the heat's dice. Random when left out. */
  seed?: number;
  /** Laps per second at top speed. */
  pace?: number;
}

// Rows shown on the live-order board (the field can be hundreds deep).
const BOARD_N = 12;
const GRID_HOLD = 1.1; // s, rolling start
const FLAG_HOLD = 1.4; // s, checkered before podium
// After the winner, the heat runs on until the podium is decided on track, or
// this many seconds pass and the rest are placed by distance.
const FLAG_MAX = 12;
const SLOW = 0.2; // speed of time in a photo finish
const RESULT_HOLD = 1.8; // s, the photo finish result stays up
const CALLOUT_HOLD = 2.2; // s, any other banner

// Everything about a snapshot that is not race state.
interface Show {
  phase: Phase;
  events: RaceEvent[];
  shot: Shot | null;
  slow: number;
  atLine: boolean;
  banner: BannerState | null;
}
const IDLE: Show = { phase: 'grid', events: [], shot: null, slow: 1, atLine: false, banner: null };

type Spot = ReturnType<typeof place>;
// Between two physics steps. Slow motion needs it: it has few steps per frame.
function between(a: Spot | undefined, b: Spot, t: number): Spot {
  if (!a) return b;
  const turn = ((b.h - a.h + 540) % 360) - 180;
  return { sx: a.sx + (b.sx - a.sx) * t, sy: a.sy + (b.sy - a.sy) * t, h: a.h + turn * t };
}

function fmtClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const ms = Math.floor((sec % 1) * 1000);
  return `${m}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

function snapshot(race: Race, metric: Metric, show: Show, spots: Map<string, Spot> | null = null, t = 1): RaceSnapshot {
  const order = standings(race);
  const row = (c: RaceCar, i: number): BoardRow => ({
    pos: i + 1,
    login: c.login,
    color: c.color,
    tierName: c.tierName,
    metric: c.metric,
    gap: gapLabel(race, order[0], c),
    pit: c.status !== 'running',
  });
  const board = order.slice(0, BOARD_N).map(row);
  const at = order.findIndex((c) => c.login === race.player);
  if (at >= BOARD_N) board.push(row(order[at], at)); // the player always sees their own row
  const me = order[at];
  const toGo = me ? Math.max(0, race.cfg.totalLaps - me.prog) : 0;
  return {
    ...show,
    lap: currentLap(race),
    totalLaps: race.cfg.totalLaps,
    clock: fmtClock(order[0]?.finishedAt ?? race.elapsed), // stops with the winner
    metricLabel: METRIC_LABEL[metric],
    cars: race.cars.map((c) => ({
      login: c.login, model: c.model, color: c.color, tier: c.tier, ...between(spots?.get(c.login), place(c), t),
      fuel: c.fuel, maxFuel: c.tank, status: c.status, prog: c.prog,
      rev: (c.v / race.cfg.pace) * (1 - 0.3 * (1 - c.grip * 0.5) * bend(c.prog)) + (c.boostLeft > 0 || c.sling > 0 ? 0.25 : 0),
    })),
    board,
    shot: show.shot ?? direct(race, null),
    player: me
      ? {
          login: me.login, pos: at + 1, fuel: me.fuel, tank: me.tank, toGo, need: fuelToFinish(race, me),
          toLine: me.prog < 0 ? 1 - me.prog : Math.floor(me.prog) + 1 - me.prog,
          status: me.status, refuelling: me.refuelling, pitCall: me.pitCall,
          boosts: me.boosts, boosting: me.boostLeft > 0,
          canLeft: me.status === 'running' && me.lane > 0, canRight: me.status === 'running' && me.lane < LANE_OFFSET.length - 1,
          tow: me.tow / TOW_FULL, slinging: me.sling > 0, finished: me.finishedAt !== null,
        }
      : null,
  };
}

/** `player` is the login a person drives, or null to only watch. */
export function useRaceSim(racers: Racer[], player: string | null = null, opts: RaceOptions = {}) {
  const totalLaps = opts.totalLaps ?? 5;
  const metric = opts.metric ?? 'commits';
  // Derived from TRACK_SCALE so on-screen car speed stays constant as the circuit
  // grows (a bigger track just means a longer lap, not teleporting cars).
  const pace = opts.pace ?? 1 / (3.1 * TRACK_SCALE);

  const newRace = useMemo(() => {
    const field = startingGrid(entrants(racers, metric));
    const cfg: RaceConfig = { ...BALANCE, totalLaps, pace };
    return (seed?: number) => createRace(field, cfg, player, seed);
  }, [racers, metric, totalLaps, pace, player]);

  const [snap, setSnap] = useState<RaceSnapshot>(() => snapshot(newRace(), metric, IDLE));
  const [running, setRunning] = useState(false);
  const raf = useRef(0);
  const live = useRef<Race | null>(null); // the race on track, for the player's buttons

  const reset = useCallback(() => {
    cancelAnimationFrame(raf.current);
    live.current = null;
    setRunning(false);
    setSnap(snapshot(newRace(), metric, IDLE));
  }, [newRace, metric]);

  // Back to the grid whenever the field or the rules change.
  useEffect(() => {
    reset();
    return () => cancelAnimationFrame(raf.current);
  }, [reset]);

  const start = useCallback(() => {
    // A new seed each time, so rivals never drive the same heat twice.
    const race = newRace(opts.seed ?? Math.floor(Math.random() * 2 ** 32));
    if (race.cars.length === 0) return;
    cancelAnimationFrame(raf.current);
    live.current = race;
    setRunning(true);

    let phase: Phase = 'grid';
    let hold = 0;
    let shot: Shot | null = null;
    let evId = 0;
    let events: RaceEvent[] = [];
    const push = (text: string, color: string) => {
      events = [{ id: evId++, text, t: `${Math.round(race.elapsed)}s`, color }, ...events].slice(0, 3);
    };
    push(`${race.cars[0].login} starts on pole`, race.cars[0].color);

    const memory = newMemory();
    let duel: Duel | null = null;
    let banner: BannerState | null = null;
    let bannerEnd = 0;
    let bannerId = 0;
    const announce = (text: string, tone: BannerState['tone'], hold: number) => {
      banner = { id: bannerId++, text, tone };
      bannerEnd = race.elapsed + hold;
    };
    const prize = (place: number) => (place === 1 ? 'the win' : `P${place}`);
    const watchFinish = () => {
      const was = duel;
      duel = photoFinish(race, duel);
      if (duel && !was) announce(`Photo finish for ${prize(duel.place)}`, 'photo', Infinity);
      if (duel?.result && !was?.result) {
        const { winner, gap } = duel.result;
        announce(`${winner === player ? 'You take' : `${winner} takes`} ${prize(duel.place)} by ${gap.toFixed(3)} s`, 'result', RESULT_HOLD);
      }
    };
    const atLine = () => duel !== null && (duel.result === null || race.elapsed - duel.result.at < RESULT_HOLD);

    const tick = () => {
      hold += STEP;
      if (phase === 'grid') {
        if (hold >= GRID_HOLD) phase = 'racing';
        return;
      }
      stepRace(race);
      shot = direct(race, shot);
      for (const e of race.events.splice(0)) push(e.text, e.color);
      watchFinish();
      const news = callout(race, memory);
      if (news && !atLine()) announce(news.text, news.tone, CALLOUT_HOLD);
      if (race.elapsed >= bannerEnd) banner = null;
      const finished = race.cars.filter((c) => c.finishedAt !== null).length;
      if (phase === 'racing' && finished > 0) {
        phase = 'checkered';
        hold = 0;
      }
      if (phase === 'checkered') {
        const me = race.cars.find((c) => c.login === player);
        const settled = finished >= Math.min(3, race.cars.length) && me?.finishedAt !== null && !atLine();
        if ((settled && hold >= FLAG_HOLD) || hold >= FLAG_MAX) phase = 'podium';
      }
    };

    let prev = performance.now();
    let owed = 0; // race time not yet simulated
    let slow = 1;
    let spots: Map<string, Spot> | null = null; // the step before, in slow motion
    const frame = (now: number) => {
      const dt = Math.min(0.25, Math.max(0, now - prev) / 1000);
      // Slow motion only feeds the race less time. Each step stays the same, so
      // the result does too.
      const goal = duel && !duel.result ? SLOW : 1;
      slow += (goal - slow) * (1 - Math.exp(-10 * dt));
      if (goal === 1 && slow > 0.98) slow = 1;
      owed += dt * slow;
      prev = now;
      while (owed >= STEP && phase !== 'podium') {
        spots = slow < 1 ? new Map(race.cars.map((c) => [c.login, place(c)])) : null;
        tick();
        owed -= STEP;
      }
      setSnap(snapshot(race, metric, { phase, events, shot, slow, atLine: atLine(), banner }, spots, owed / STEP));
      if (phase === 'podium') {
        setRunning(false);
        return;
      }
      raf.current = requestAnimationFrame(frame);
    };
    raf.current = requestAnimationFrame(frame);
  }, [newRace, metric, player, opts.seed]);

  const pit = useCallback(() => live.current && pressPit(live.current), []);
  const boost = useCallback(() => live.current && pressBoost(live.current), []);

  const steer = useCallback((side: -1 | 1) => live.current && pressSteer(live.current, side), []);

  const slots = useMemo<GridSlot[]>(
    () => newRace().cars.map((c) => ({ login: c.login, color: c.color, slot: c.slot, tank: c.tank, boosts: c.boosts })),
    [newRace],
  );

  return { snap, slots, running, start, reset, pit, boost, steer };
}
