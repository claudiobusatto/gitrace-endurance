// What the race should sound like right now. Pure: snapshot in, levels out.

import type { RaceSnapshot } from '../engine/sim';

export interface Mix {
  /** Engine note, 0 = idle, 1 = flat out, above 1 = boosting. */
  rev: number;
  engine: number;
  /** Other cars close by, 0..1. */
  pack: number;
  crowd: number;
  /** Heartbeats per second near the end, or 0. */
  pulse: number;
  /** Speed of time: 1, or less in a photo finish. */
  slow: number;
}

const NEAR = 900; // world px per side

/** `ear` is the car the camera follows. */
export function mix(snap: RaceSnapshot, ear: string | undefined): Mix {
  const car = snap.cars.find((c) => c.login === ear);
  const silent = snap.phase === 'grid' || snap.phase === 'podium' || !car;
  if (silent) return { rev: 0, engine: snap.phase === 'grid' ? 0.5 : 0, pack: 0, crowd: snap.phase === 'podium' ? 0.5 : 0.1, pulse: 0, slow: 1 };
  const near = snap.cars.filter((c) => c !== car && Math.hypot(c.sx - car.sx, (c.sy - car.sy) * 1.7) < NEAR).length;
  const left = snap.totalLaps - car.prog; // laps to the flag
  const flag = snap.phase === 'checkered';
  const last = !flag && left < 1 ? 1 - Math.max(0, left) : 0; // 0..1 over the final lap
  return {
    rev: Math.max(0, car.rev),
    engine: 1,
    pack: Math.min(1, near / 6),
    crowd: flag ? 1 : 0.12 + 0.6 * last ** 3,
    pulse: last > 0.4 && left > 0 ? 1.4 + 1.6 * last : 0,
    slow: snap.slow,
  };
}
