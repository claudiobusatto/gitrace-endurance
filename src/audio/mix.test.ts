import { describe, expect, it } from 'vitest';
import type { CarState, RaceSnapshot } from '../engine/sim';
import { mix } from './mix';

const car = (login: string, prog: number, sx = 0) => ({ login, prog, sx, sy: 0, rev: 1 }) as CarState;
const snap = (over: Partial<RaceSnapshot>) => ({ phase: 'racing', totalLaps: 5, slow: 1, cars: [car('a', 2)], ...over }) as RaceSnapshot;

describe('mix', () => {
  it('builds up over the final lap', () => {
    const at = (prog: number) => mix(snap({ cars: [car('a', prog)] }), 'a');
    expect(at(2).pulse).toBe(0);
    expect(at(4.9).pulse).toBeGreaterThan(at(4.5).pulse);
    expect(at(4.9).crowd).toBeGreaterThan(at(4.2).crowd);
  });

  it('hears only cars close to the camera', () => {
    expect(mix(snap({ cars: [car('a', 2), car('b', 2, 300)] }), 'a').pack).toBeGreaterThan(0);
    expect(mix(snap({ cars: [car('a', 2), car('b', 2, 9000)] }), 'a').pack).toBe(0);
  });

  it('stops the engine after the race, and with no car to follow', () => {
    expect(mix(snap({ phase: 'podium' }), 'a').engine).toBe(0);
    expect(mix(snap({}), undefined).engine).toBe(0);
  });
});
