// Where a car is drawn, from its race state.

import { BOX_DEPTH, LANE_IN, LANE_OUT, LANE_X0, LANE_X1, LANE_Y } from './pits';
import { PIT_EXIT, type RaceCar } from './race';
import { iso, sampleLoop } from './track';

const EASE = 0.034; // box-lane fraction over which a car noses in and out

type Place = Pick<RaceCar, 'status' | 'prog' | 'off' | 'pitU' | 'stallU' | 'stops'>;

// The box lane starts and ends at the car's own lateral offset, so it never
// jumps sideways when it leaves or rejoins the circuit.
export function place(c: Place): { sx: number; sy: number; h: number } {
  if (c.status !== 'pitting') return sampleLoop(c.prog, c.off);
  const a = iso(LANE_X0, LANE_Y);
  const b = iso(LANE_X1, LANE_Y);
  const mix = (p: [number, number], q: [number, number], t: number, h: number) => ({
    sx: Math.round(p[0] + (q[0] - p[0]) * t),
    sy: Math.round(p[1] + (q[1] - p[1]) * t),
    h: h - 45, // the car mesh bakes in a 45° world rotation
  });
  if (c.pitU < LANE_IN) {
    const from = sampleLoop(0, c.off);
    return mix([from.sx, from.sy], a, c.pitU / LANE_IN, -56);
  }
  if (c.pitU > LANE_OUT) {
    const to = sampleLoop(PIT_EXIT, c.off);
    return mix(b, [to.sx, to.sy], (c.pitU - LANE_OUT) / (1 - LANE_OUT), 54);
  }
  const p = mix(a, b, (c.pitU - LANE_IN) / (LANE_OUT - LANE_IN), 0);
  if (!c.stops) return p; // driving through
  const near = Math.max(0, 1 - Math.abs(c.pitU - c.stallU) / EASE);
  const nose = BOX_DEPTH * near * near * (3 - 2 * near);
  return { ...p, sy: Math.round(p.sy + iso(LANE_X0, LANE_Y - nose)[1] - a[1]) };
}
