// The heat loop — runs the pure race rules (race.ts) on animation frames and
// turns race state into a snapshot the renderers can draw.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChassisModel, Racer } from '../data/types';
import {
  BALANCE, createRace, currentLap, entrants, fuelToFinish, gapLabel, standings, startingGrid, pressBoost, pressPit, stepRace, STEP,
  type CarStatus, type Race, type RaceCar, type RaceConfig,
} from './race';
import { place } from './place';
import { direct, type Shot } from './director';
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

function fmtClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const ms = Math.floor((sec % 1) * 1000);
  return `${m}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

function snapshot(race: Race, phase: Phase, metric: Metric, events: RaceEvent[], shot: Shot | null): RaceSnapshot {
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
    phase,
    lap: currentLap(race),
    totalLaps: race.cfg.totalLaps,
    clock: fmtClock(order[0]?.finishedAt ?? race.elapsed), // stops with the winner
    metricLabel: METRIC_LABEL[metric],
    cars: race.cars.map((c) => ({
      login: c.login, model: c.model, color: c.color, tier: c.tier, ...place(c),
      fuel: c.fuel, maxFuel: c.tank, status: c.status,
    })),
    board,
    events,
    shot: shot ?? direct(race, null),
    player: me
      ? {
          login: me.login, pos: at + 1, fuel: me.fuel, tank: me.tank, toGo, need: fuelToFinish(race, me),
          toLine: me.prog < 0 ? 1 - me.prog : Math.floor(me.prog) + 1 - me.prog,
          status: me.status, refuelling: me.refuelling, pitCall: me.pitCall,
          boosts: me.boosts, boosting: me.boostLeft > 0, finished: me.finishedAt !== null,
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

  const [snap, setSnap] = useState<RaceSnapshot>(() => snapshot(newRace(), 'grid', metric, [], null));
  const [running, setRunning] = useState(false);
  const raf = useRef(0);
  const live = useRef<Race | null>(null); // the race on track, for the player's buttons

  const reset = useCallback(() => {
    cancelAnimationFrame(raf.current);
    live.current = null;
    setRunning(false);
    setSnap(snapshot(newRace(), 'grid', metric, [], null));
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

    const tick = () => {
      hold += STEP;
      if (phase === 'grid') {
        if (hold >= GRID_HOLD) phase = 'racing';
        return;
      }
      stepRace(race);
      shot = direct(race, shot);
      for (const e of race.events.splice(0)) push(e.text, e.color);
      const finished = race.cars.filter((c) => c.finishedAt !== null).length;
      if (phase === 'racing' && finished > 0) {
        phase = 'checkered';
        hold = 0;
      }
      if (phase === 'checkered') {
        const settled = finished >= Math.min(3, race.cars.length);
        if ((settled && hold >= FLAG_HOLD) || hold >= FLAG_MAX) phase = 'podium';
      }
    };

    let prev = performance.now();
    let owed = 0; // race time not yet simulated
    const frame = (now: number) => {
      owed += Math.min(0.25, Math.max(0, now - prev) / 1000);
      prev = now;
      while (owed >= STEP && phase !== 'podium') {
        tick();
        owed -= STEP;
      }
      setSnap(snapshot(race, phase, metric, events, shot));
      if (phase === 'podium') {
        setRunning(false);
        return;
      }
      raf.current = requestAnimationFrame(frame);
    };
    raf.current = requestAnimationFrame(frame);
  }, [newRace, metric, opts.seed]);

  const pit = useCallback(() => live.current && pressPit(live.current), []);
  const boost = useCallback(() => live.current && pressBoost(live.current), []);

  const slots = useMemo<GridSlot[]>(
    () => newRace().cars.map((c) => ({ login: c.login, color: c.color, slot: c.slot, tank: c.tank, boosts: c.boosts })),
    [newRace],
  );

  return { snap, slots, running, start, reset, pit, boost };
}
