// The heat loop — runs the pure race rules (race.ts) on animation frames and
// turns race state into a snapshot the renderers can draw.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChassisModel, Racer } from '../data/types';
import {
  createRace, currentLap, entrants, gapLabel, standings, stepRace, PIT_EXIT, STEP,
  type CarStatus, type Race, type RaceCar, type RaceConfig,
} from './race';
import { type Metric, METRIC_LABEL } from './score';
import { sampleLoop, iso, TRACK_SCALE } from './track';

export type Phase = 'grid' | 'racing' | 'checkered' | 'podium';

export interface CarState {
  login: string;
  model: ChassisModel;
  color: string;
  tier: number;
  sx: number;
  sy: number;
  h: number;
  /** Commits-as-fuel: current level and the bar's full mark. */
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
}

export interface RaceOptions {
  totalLaps?: number;
  metric?: Metric;
  /** Laps per second at top speed. */
  pace?: number;
  /** Commits (fuel) burned per lap. */
  fuelPerLap?: number;
  /** Commits refuelled per second while parked in the box. */
  refuelRate?: number;
  /** Commits (fuel) needed before a parked car may rejoin the circuit. */
  rejoinFuel?: number;
}

// Rows shown on the live-order board (the field can be hundreds deep).
const BOARD_N = 12;
const GRID_HOLD = 1.1; // s, rolling start
const FLAG_HOLD = 1.4; // s, checkered before podium
// After the winner, the heat runs on until the podium is decided on track, or
// this many seconds pass and the rest are placed by distance.
const FLAG_MAX = 12;

// The box lane: a separate lane inside the front stretch. Cars peel off the
// circuit at the start/finish line, run the lane past the garages (P1→P2), then
// merge back at the end of the stretch. World px, matching the art in Pit.tsx.
const P1: [number, number] = [800, 1150]; // box-lane entry
const P2: [number, number] = [1780, 1150]; // box-lane exit
const LANE_IN = 0.12; // box-lane fraction where P1 sits
const LANE_OUT = 0.88; // ... and P2
const STALL_INSET = 40; // world px toward the garage building
const STALL_EASE = 0.04; // box-lane fraction over which a car noses in and out

// Where to draw a car. The box lane starts and ends at the car's own lateral
// offset, so it never jumps sideways when it leaves or rejoins the circuit.
function place(c: RaceCar): { sx: number; sy: number; h: number } {
  if (c.status !== 'pitting') return sampleLoop(c.prog, c.off);
  const from = sampleLoop(0, c.off);
  const to = sampleLoop(PIT_EXIT, c.off);
  const a = iso(...P1);
  const b = iso(...P2);
  const mix = (p: [number, number], q: [number, number], t: number, h: number) => ({
    sx: Math.round(p[0] + (q[0] - p[0]) * t),
    sy: Math.round(p[1] + (q[1] - p[1]) * t),
    h: h - 45, // the car mesh bakes in a 45° world rotation
  });
  if (c.pitU < LANE_IN) return mix([from.sx, from.sy], a, c.pitU / LANE_IN, -56);
  if (c.pitU > LANE_OUT) return mix(b, [to.sx, to.sy], (c.pitU - LANE_OUT) / (1 - LANE_OUT), 54);
  const nose = STALL_INSET * Math.max(0, 1 - Math.abs(c.pitU - c.stallU) / STALL_EASE);
  const up = iso(P1[0], P1[1] - nose)[1] - a[1];
  const p = mix(a, b, (c.pitU - LANE_IN) / (LANE_OUT - LANE_IN), 0);
  return { ...p, sy: Math.round(p.sy + up) };
}

function fmtClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const ms = Math.floor((sec % 1) * 1000);
  return `${m}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

function snapshot(race: Race, phase: Phase, metric: Metric, events: RaceEvent[]): RaceSnapshot {
  const order = standings(race);
  return {
    phase,
    lap: currentLap(race),
    totalLaps: race.cfg.totalLaps,
    clock: fmtClock(order[0]?.finishedAt ?? race.elapsed), // stops with the winner
    metricLabel: METRIC_LABEL[metric],
    cars: race.cars.map((c) => ({
      login: c.login, model: c.model, color: c.color, tier: c.tier, ...place(c),
      fuel: Math.round(c.fuel), maxFuel: c.maxFuel, status: c.status,
    })),
    board: order.slice(0, BOARD_N).map((c, i) => ({
      pos: i + 1,
      login: c.login,
      color: c.color,
      tierName: c.tierName,
      metric: c.metric,
      gap: gapLabel(race, order[0], c),
      pit: c.status !== 'running',
    })),
    events,
  };
}

export function useRaceSim(racers: Racer[], opts: RaceOptions = {}) {
  const totalLaps = opts.totalLaps ?? 2;
  const metric = opts.metric ?? 'commits';
  // Derived from TRACK_SCALE so on-screen car speed stays constant as the circuit
  // grows (a bigger track just means a longer lap, not teleporting cars).
  const pace = opts.pace ?? 1 / (4.3 * TRACK_SCALE);
  const fuelPerLap = opts.fuelPerLap ?? 55;
  const refuelRate = opts.refuelRate ?? 45;
  const rejoinFuel = opts.rejoinFuel ?? 100;

  const newRace = useMemo(() => {
    const field = entrants(racers, metric);
    const cfg: RaceConfig = { totalLaps, pace, fuelPerLap, refuelRate, rejoinFuel };
    return () => createRace(field, cfg);
  }, [racers, metric, totalLaps, pace, fuelPerLap, refuelRate, rejoinFuel]);

  const [snap, setSnap] = useState<RaceSnapshot>(() => snapshot(newRace(), 'grid', metric, []));
  const [running, setRunning] = useState(false);
  const raf = useRef(0);

  const reset = useCallback(() => {
    cancelAnimationFrame(raf.current);
    setRunning(false);
    setSnap(snapshot(newRace(), 'grid', metric, []));
  }, [newRace, metric]);

  // Back to the grid whenever the field or the rules change.
  useEffect(() => {
    reset();
    return () => cancelAnimationFrame(raf.current);
  }, [reset]);

  const start = useCallback(() => {
    const race = newRace();
    if (race.cars.length === 0) return;
    cancelAnimationFrame(raf.current);
    setRunning(true);

    let phase: Phase = 'grid';
    let hold = 0;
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
      setSnap(snapshot(race, phase, metric, events));
      if (phase === 'podium') {
        setRunning(false);
        return;
      }
      raf.current = requestAnimationFrame(frame);
    };
    raf.current = requestAnimationFrame(frame);
  }, [newRace, metric]);

  return { snap, running, start, reset };
}
