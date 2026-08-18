// The race sim — activity in, a heat out. Deterministic and boring on purpose
// (Design System §05): scores fix the order, the field runs as one draft train,
// and nobody laps anybody. The loop just animates that truth around the oval.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChassisModel, Racer } from '../data/types';
import { grip, livery, metricValue, score, speed, tier, type Metric, METRIC_LABEL } from './score';
import { sampleLoop, TRACK_SCALE } from './track';

export type Phase = 'grid' | 'racing' | 'checkered' | 'podium';

export interface CarState {
  login: string;
  model: ChassisModel;
  color: string;
  tier: number;
  sx: number;
  sy: number;
  h: number;
}

export interface BoardRow {
  pos: number;
  login: string;
  color: string;
  tierName: string;
  metric: number;
  gap: string;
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
  /** Leader laps per second at top speed. */
  pace?: number;
}

// Lanes, assigned by rank so the field snakes across the racing surface.
const LANE_OFFSET = [-66, -22, 22, 66];
// Rows shown on the live-order board (the field can be hundreds deep).
const BOARD_N = 12;
const GRID_HOLD = 1.1; // s, rolling start
const FLAG_HOLD = 1.4; // s, checkered before podium

interface RacerCalc {
  login: string;
  model: ChassisModel;
  color: string;
  tier: number;
  tierName: string;
  score: number;
  grip: number;
  metric: number;
  gapLaps: number;
  laneOffset: number;
  rank: number;
}

function prepare(racers: Racer[], metric: Metric): { calc: RacerCalc[]; leaderSpeed: number } {
  if (racers.length === 0) return { calc: [], leaderSpeed: 1 };
  const scored = racers.map((r) => ({ r, s: score(r.activity) }));
  const fieldMax = scored.reduce((m, x) => Math.max(m, x.s), 1);

  scored.sort((a, b) => b.s - a.s);
  const n = scored.length;

  const calc = scored.map(({ r, s }, rank) => {
    const t = tier(s);
    return {
      login: r.login,
      model: r.model,
      color: livery(r.login),
      tier: t.n,
      tierName: t.name,
      score: s,
      grip: grip(r.activity.consistency),
      metric: metricValue(r.activity, metric),
      // Spread the field evenly around the whole lap so it rings the circuit.
      gapLaps: rank / n,
      laneOffset: LANE_OFFSET[rank % LANE_OFFSET.length],
      rank,
    };
  });

  return { calc, leaderSpeed: speed(calc[0].score, fieldMax) };
}

function fmtClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const ms = Math.floor((sec % 1) * 1000);
  return `${m}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

const EVENT_VERBS = ['leads the train', 'is flat out', 'holds the line', 'draft-slots the pack'];

export function useRaceSim(racers: Racer[], opts: RaceOptions = {}) {
  const totalLaps = opts.totalLaps ?? 2;
  const metric = opts.metric ?? 'commits';
  // Leader laps per second at top speed. Derived from TRACK_SCALE so on-screen
  // car speed stays constant as the circuit grows (a bigger track just means a
  // longer lap, not teleporting cars).
  const pace = opts.pace ?? 1 / (4.3 * TRACK_SCALE);

  const { calc, leaderSpeed } = useMemo(() => prepare(racers, metric), [racers, metric]);

  const secPerLap = 1 / (pace * leaderSpeed || 1);

  const grid = useCallback((): RaceSnapshot => {
    const cars = calc.map((c) => {
      const p = ((-c.gapLaps % 1) + 1) % 1;
      const s = sampleLoop(p, c.laneOffset);
      return { login: c.login, model: c.model, color: c.color, tier: c.tier, sx: s.sx, sy: s.sy, h: s.h };
    });
    const board = calc.slice(0, BOARD_N).map((c) => ({
      pos: c.rank + 1,
      login: c.login,
      color: c.color,
      tierName: c.tierName,
      metric: c.metric,
      gap: c.rank === 0 ? 'leader' : `+${(c.gapLaps * secPerLap).toFixed(1)}s`,
    }));
    return { phase: 'grid', lap: 1, totalLaps, clock: fmtClock(0), metricLabel: METRIC_LABEL[metric], cars, board, events: [] };
  }, [calc, secPerLap, totalLaps, metric]);

  const [snap, setSnap] = useState<RaceSnapshot>(grid);
  const [running, setRunning] = useState(false);

  const raf = useRef(0);
  const sim = useRef({ phase: 'grid' as Phase, D: 0, elapsed: 0, hold: 0, lastLap: 0, evId: 0, events: [] as RaceEvent[] });

  // Reset the rendered grid whenever the field changes.
  useEffect(() => {
    setSnap(grid());
  }, [grid]);

  const stop = useCallback(() => {
    cancelAnimationFrame(raf.current);
    setRunning(false);
  }, []);

  const reset = useCallback(() => {
    stop();
    sim.current = { phase: 'grid', D: 0, elapsed: 0, hold: 0, lastLap: 0, evId: 0, events: [] };
    setSnap(grid());
  }, [grid, stop]);

  const pushEvent = useCallback((text: string, color: string, clock: number) => {
    const s = sim.current;
    s.events = [{ id: s.evId++, text, t: `${Math.round(clock)}s`, color }, ...s.events].slice(0, 3);
  }, []);

  const start = useCallback(() => {
    if (calc.length === 0) return;
    reset();
    const s = sim.current;
    s.phase = 'grid';
    pushEvent(`${calc[0].login} ${EVENT_VERBS[0]}`, calc[0].color, 0);
    setRunning(true);

    let prev = performance.now();
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - prev) / 1000);
      prev = now;

      if (s.phase === 'grid') {
        s.hold += dt;
        if (s.hold >= GRID_HOLD) {
          s.phase = 'racing';
          const green = calc[Math.min(1, calc.length - 1)];
          pushEvent(`${green.login} takes the green`, green.color, s.elapsed);
        }
      } else if (s.phase === 'racing') {
        s.elapsed += dt;
        s.D += pace * leaderSpeed * dt;
        const lap = Math.floor(s.D);
        if (lap > s.lastLap && lap < totalLaps) {
          s.lastLap = lap;
          const who = calc[(lap * 2) % calc.length];
          const verb = EVENT_VERBS[lap % EVENT_VERBS.length];
          pushEvent(`${who.login} ${verb}`, who.color, s.elapsed);
        }
        if (s.D >= totalLaps) {
          s.D = totalLaps;
          s.phase = 'checkered';
          s.hold = 0;
          pushEvent(`${calc[0].login} takes the flag`, calc[0].color, s.elapsed);
        }
      } else if (s.phase === 'checkered') {
        s.hold += dt;
        if (s.hold >= FLAG_HOLD) s.phase = 'podium';
      }

      const leaderLap = Math.min(totalLaps, Math.floor(s.D) + 1);
      const cars = calc.map((c) => {
        const p = s.D - c.gapLaps;
        const sample = sampleLoop(p, c.laneOffset);
        return { login: c.login, model: c.model, color: c.color, tier: c.tier, sx: sample.sx, sy: sample.sy, h: sample.h };
      });
      const board = calc.slice(0, BOARD_N).map((c) => ({
        pos: c.rank + 1,
        login: c.login,
        color: c.color,
        tierName: c.tierName,
        metric: c.metric,
        gap: c.rank === 0 ? 'leader' : `+${(c.gapLaps * secPerLap).toFixed(1)}s`,
      }));

      setSnap({
        phase: s.phase,
        lap: leaderLap,
        totalLaps,
        clock: fmtClock(s.elapsed),
        metricLabel: METRIC_LABEL[metric],
        cars,
        board,
        events: s.events,
      });

      if (s.phase === 'podium') {
        setRunning(false);
        return;
      }
      raf.current = requestAnimationFrame(frame);
    };
    raf.current = requestAnimationFrame(frame);
  }, [reset, pushEvent, calc, pace, leaderSpeed, totalLaps, metric, secPerLap]);

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  return { snap, running, start, reset };
}
