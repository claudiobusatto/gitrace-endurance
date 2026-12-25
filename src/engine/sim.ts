// The race sim — activity in, a heat out. Deterministic and boring on purpose
// (Design System §05): scores fix the order, the field runs as one draft train,
// and nobody laps anybody. The loop just animates that truth around the oval.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChassisModel, Racer } from '../data/types';
import { grip, livery, metricValue, score, speed, tier, type Metric, METRIC_LABEL } from './score';
import { sampleLoop, iso, TRACK_SCALE } from './track';

export type Phase = 'grid' | 'racing' | 'checkered' | 'podium';

// running: on the racing line. limping: out of gas, crawling to the pit line.
// pitting: stopped in the box, refuelling.
export type CarStatus = 'running' | 'limping' | 'pitting';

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
  /** Leader laps per second at top speed. */
  pace?: number;
  /** Commits (fuel) burned per lap. */
  fuelPerLap?: number;
  /** Commits refuelled per second while parked in the box. */
  refuelRate?: number;
  /** Commits (fuel) needed before a parked car may rejoin the circuit. */
  rejoinFuel?: number;
}

// Lanes, assigned by rank so the field snakes across the racing surface.
const LANE_OFFSET = [-66, -22, 22, 66];
// Rows shown on the live-order board (the field can be hundreds deep).
const BOARD_N = 12;
const GRID_HOLD = 1.1; // s, rolling start
const FLAG_HOLD = 1.4; // s, checkered before podium

// Out-of-gas cars crawl at this fraction of pace until they reach the pit entry.
const LIMP = 0.4;
// Where a refuelled car merges back onto the circuit, as a lap fraction past the
// start/finish line (≈ the end of the front stretch, where the box lane rejoins).
const PIT_EXIT = 0.15;

// The box lane: a separate lane inside the front stretch. Cars peel off the
// circuit at P0, run the lane past the garages (P1→P2), then merge back at P3.
// World px, matching the garage building drawn in Track.tsx.
const P0: [number, number] = [700, 1300]; // circuit, at the start/finish line
const P1: [number, number] = [800, 1150]; // box-lane entry
const P2: [number, number] = [1780, 1150]; // box-lane exit
const P3: [number, number] = [1890, 1300]; // back onto the circuit
const PIT_SEGS: [[number, number], [number, number], number, number][] = [
  [P0, P1, 0, 0.12],
  [P1, P2, 0.12, 0.88],
  [P2, P3, 0.88, 1],
];
// How fast a car moves along the box lane (lane-fraction per second).
const PIT_RATE = 0.16;
// Stall row spread along the lane fraction, and how far cars nose into a box.
const STALL_U0 = 0.18;
const STALL_U1 = 0.84;
const STALL_INSET = 40; // world px toward the garage building

// Position + heading at box-lane fraction u (0 = circuit entry, 1 = circuit exit).
function pitPoint(u: number): { wx: number; wy: number; h: number } {
  const seg = PIT_SEGS.find(([, , , u1]) => u <= u1) ?? PIT_SEGS[PIT_SEGS.length - 1];
  const [a, b, u0, u1] = seg;
  const t = (u - u0) / (u1 - u0);
  return {
    wx: a[0] + (b[0] - a[0]) * t,
    wy: a[1] + (b[1] - a[1]) * t,
    h: Math.round((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI) - 45,
  };
}

// The lane fraction of car i's garage stall (deterministic, spread along the row).
function stallU(i: number, n: number): number {
  return STALL_U0 + (STALL_U1 - STALL_U0) * (n > 1 ? i / (n - 1) : 0.5);
}

interface RacerCalc {
  login: string;
  model: ChassisModel;
  color: string;
  tier: number;
  tierName: string;
  score: number;
  grip: number;
  metric: number;
  commits: number;
  maxFuel: number;
  gapLaps: number;
  laneOffset: number;
  rank: number;
}

// Per-car mutable race state (fuel, independent progress, pit status).
interface CarSim {
  prog: number; // cumulative laps
  fuel: number; // commits remaining
  status: CarStatus;
  pitTarget: number; // lap boundary the limping car crawls to before the box lane
  pitU: number; // progress along the box lane (0..1) while pitting
  stallU: number; // this car's stall fraction along the box lane
  refuelling: boolean; // stopped in the box
}

function prepare(racers: Racer[], metric: Metric): { calc: RacerCalc[]; leaderSpeed: number } {
  if (racers.length === 0) return { calc: [], leaderSpeed: 1 };
  const scored = racers.map((r) => ({ r, s: score(r.activity) }));
  const fieldMax = scored.reduce((m, x) => Math.max(m, x.s), 1);

  scored.sort((a, b) => b.s - a.s);
  const n = scored.length;

  const calc = scored.map(({ r, s }, rank) => {
    const t = tier(s);
    const commits = r.activity.commits;
    return {
      login: r.login,
      model: r.model,
      color: livery(r.login),
      tier: t.n,
      tierName: t.name,
      score: s,
      grip: grip(r.activity.consistency),
      metric: metricValue(r.activity, metric),
      commits,
      maxFuel: Math.max(commits, 100),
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
  const fuelPerLap = opts.fuelPerLap ?? 55;
  const refuelRate = opts.refuelRate ?? 45;
  const rejoinFuel = opts.rejoinFuel ?? 100;

  const { calc, leaderSpeed } = useMemo(() => prepare(racers, metric), [racers, metric]);

  const secPerLap = 1 / (pace * leaderSpeed || 1);

  const grid = useCallback((): RaceSnapshot => {
    const cars = calc.map((c) => {
      const p = ((-c.gapLaps % 1) + 1) % 1;
      const s = sampleLoop(p, c.laneOffset);
      return { login: c.login, model: c.model, color: c.color, tier: c.tier, sx: s.sx, sy: s.sy, h: s.h, fuel: c.commits, maxFuel: c.maxFuel, status: 'running' as CarStatus };
    });
    const board = calc.slice(0, BOARD_N).map((c) => ({
      pos: c.rank + 1,
      login: c.login,
      color: c.color,
      tierName: c.tierName,
      metric: c.metric,
      gap: c.rank === 0 ? 'leader' : `+${(c.gapLaps * secPerLap).toFixed(1)}s`,
      pit: false,
    }));
    return { phase: 'grid', lap: 1, totalLaps, clock: fmtClock(0), metricLabel: METRIC_LABEL[metric], cars, board, events: [] };
  }, [calc, secPerLap, totalLaps, metric]);

  const [snap, setSnap] = useState<RaceSnapshot>(grid);
  const [running, setRunning] = useState(false);

  const raf = useRef(0);
  const initField = useCallback(
    (): CarSim[] => calc.map((c) => ({ prog: -c.gapLaps, fuel: c.commits, status: 'running' as CarStatus, pitTarget: 0, pitU: 0, stallU: 0, refuelling: false })),
    [calc],
  );
  const sim = useRef({ phase: 'grid' as Phase, raceProg: 0, elapsed: 0, hold: 0, lastLap: 0, evId: 0, pitCd: 0, events: [] as RaceEvent[], field: [] as CarSim[] });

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
    sim.current = { phase: 'grid', raceProg: 0, elapsed: 0, hold: 0, lastLap: 0, evId: 0, pitCd: 0, events: [], field: initField() };
    setSnap(grid());
  }, [grid, stop, initField]);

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
        s.pitCd = Math.max(0, s.pitCd - dt);
        const adv = pace * leaderSpeed * dt;

        // Advance each car; burn commits as fuel; limp to the pit line when dry,
        // box to refuel, then rejoin from the boxes at the pit exit.
        for (let i = 0; i < s.field.length; i++) {
          const st = s.field[i];
          if (st.status === 'running') {
            st.prog += adv;
            st.fuel -= fuelPerLap * adv;
            if (st.fuel <= 0) {
              st.fuel = 0;
              st.status = 'limping';
              st.pitTarget = Math.ceil(st.prog + 1e-6); // crawl to the next pit entry
              if (s.pitCd <= 0) {
                pushEvent(`${calc[i].login} runs dry — limping to the pits`, calc[i].color, s.elapsed);
                s.pitCd = 2.5;
              }
            }
          } else if (st.status === 'limping') {
            st.prog += adv * LIMP; // crawl on fumes to the pit entry
            if (st.prog >= st.pitTarget) {
              st.status = 'pitting'; // peel off the circuit into the box lane
              st.pitU = 0;
              st.refuelling = false;
              st.stallU = stallU(i, calc.length);
            }
          } else {
            // In the box lane: drive to the stall, refuel, drive to the exit,
            // then merge back onto the circuit.
            if (!st.refuelling && st.pitU < st.stallU) {
              st.pitU = Math.min(st.stallU, st.pitU + PIT_RATE * dt);
              if (st.pitU >= st.stallU) st.refuelling = true; // parked in the box
            } else if (st.refuelling) {
              st.fuel += refuelRate * dt;
              if (st.fuel >= rejoinFuel) st.refuelling = false; // roll back out
            } else {
              st.pitU = Math.min(1, st.pitU + PIT_RATE * dt);
              if (st.pitU >= 1) {
                st.status = 'running';
                st.prog = st.pitTarget + PIT_EXIT; // merged back onto the circuit
                if (s.pitCd <= 0) {
                  pushEvent(`${calc[i].login} rejoins from the box lane`, calc[i].color, s.elapsed);
                  s.pitCd = 2.5;
                }
              }
            }
          }
        }

        // Race progress = the front-most car out on the circuit.
        let raceProg = 0;
        for (const st of s.field) if (st.status !== 'pitting' && st.prog > raceProg) raceProg = st.prog;
        s.raceProg = raceProg;

        const lap = Math.floor(raceProg);
        if (lap > s.lastLap && lap < totalLaps) {
          s.lastLap = lap;
          const who = calc[(lap * 2) % calc.length];
          pushEvent(`${who.login} ${EVENT_VERBS[lap % EVENT_VERBS.length]}`, who.color, s.elapsed);
        }
        if (raceProg >= totalLaps) {
          s.phase = 'checkered';
          s.hold = 0;
          pushEvent(`${calc[0].login} takes the flag`, calc[0].color, s.elapsed);
        }
      } else if (s.phase === 'checkered') {
        s.hold += dt;
        if (s.hold >= FLAG_HOLD) s.phase = 'podium';
      }

      const leaderLap = Math.min(totalLaps, Math.floor(s.raceProg) + 1);
      const cars = calc.map((c, i) => {
        const st = s.field[i];
        let sx: number, sy: number, h: number;
        if (st.status === 'pitting') {
          const pp = pitPoint(st.refuelling ? st.stallU : st.pitU);
          const [gx, gy] = iso(pp.wx, pp.wy - (st.refuelling ? STALL_INSET : 0)); // nose into the garage
          sx = Math.round(gx);
          sy = Math.round(gy);
          h = pp.h;
        } else {
          const sample = sampleLoop(st.prog, c.laneOffset);
          sx = sample.sx;
          sy = sample.sy;
          h = sample.h;
        }
        return { login: c.login, model: c.model, color: c.color, tier: c.tier, sx, sy, h, fuel: Math.round(st.fuel), maxFuel: c.maxFuel, status: st.status };
      });
      const board = calc.slice(0, BOARD_N).map((c, i) => {
        const st = s.field[i];
        return {
          pos: c.rank + 1,
          login: c.login,
          color: c.color,
          tierName: c.tierName,
          metric: c.metric,
          gap: st.status === 'pitting' ? 'PIT' : st.status === 'limping' ? 'LOW' : c.rank === 0 ? 'leader' : `+${(c.gapLaps * secPerLap).toFixed(1)}s`,
          pit: st.status !== 'running',
        };
      });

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
  }, [reset, pushEvent, calc, pace, leaderSpeed, totalLaps, metric, secPerLap, fuelPerLap, refuelRate, rejoinFuel]);

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  return { snap, running, start, reset };
}
