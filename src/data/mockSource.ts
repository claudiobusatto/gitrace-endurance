import type { ChassisModel, Racer, RacerSource } from './types';

// The design's six-racer field (GITRACE Speedway / Design System), with raw
// activity counts chosen so the weighted score model (§05) spreads the field
// cleanly across all four earned tiers — two Legends, two Contenders, a Runner
// and a Rookie. Livery hue is derived from `login`, not stored (§01).
const FIELD: Racer[] = [
  {
    login: 'octo-kate',
    model: 'proto',
    activity: { commits: 640, mergedPrs: 130, reviews: 170, issuesClosed: 60, streakDays: 31, consistency: 0.96 },
  },
  {
    login: 'vlad-r',
    model: 'formula',
    activity: { commits: 600, mergedPrs: 120, reviews: 150, issuesClosed: 55, streakDays: 28, consistency: 0.85 },
  },
  {
    login: 'mira.dev',
    model: 'gt3',
    activity: { commits: 300, mergedPrs: 48, reviews: 70, issuesClosed: 22, streakDays: 14, consistency: 0.72 },
  },
  {
    login: 't-nguyen',
    model: 'gt3',
    activity: { commits: 250, mergedPrs: 36, reviews: 50, issuesClosed: 16, streakDays: 9, consistency: 0.6 },
  },
  {
    login: 'pixelhen',
    model: 'stock',
    activity: { commits: 120, mergedPrs: 14, reviews: 18, issuesClosed: 6, streakDays: 5, consistency: 0.5 },
  },
  {
    login: 'first-pr-ftw',
    model: 'stock',
    activity: { commits: 14, mergedPrs: 1, reviews: 0, issuesClosed: 1, streakDays: 2, consistency: 0.3 },
  },
];

export class MockSource implements RacerSource {
  readonly id = 'mock';
  async list(): Promise<Racer[]> {
    return FIELD.map((r) => ({ ...r, activity: { ...r.activity } }));
  }
}

const MODELS: ChassisModel[] = ['gt3', 'proto', 'stock', 'formula'];

// A full grid of `n` racers: the six named front-runners, then a deterministic
// tail whose activity fades with grid position so scores (and tiers) spread all
// the way down the field.
export function generateField(n: number): Racer[] {
  const out = FIELD.slice(0, Math.min(n, FIELD.length)).map((r) => ({ ...r, activity: { ...r.activity } }));
  for (let i = out.length; i < n; i++) {
    const f = 1 - i / n; // 1 at the front, ~0 at the back
    const r = Math.abs((Math.sin(i * 12.9898) * 43758.5453) % 1); // stable jitter
    out.push({
      login: `racer-${String(i).padStart(3, '0')}`,
      model: MODELS[i % MODELS.length],
      activity: {
        commits: Math.round(20 + 560 * f + r * 30),
        mergedPrs: Math.round(2 + 110 * f + r * 8),
        reviews: Math.round(140 * f + r * 10),
        issuesClosed: Math.round(55 * f + r * 5),
        streakDays: Math.round(2 + 29 * f),
        consistency: 0.3 + 0.6 * f,
      },
    });
  }
  return out;
}

/** A grid of a given size (mock). Rings the whole circuit. */
export class FieldSource implements RacerSource {
  readonly id = 'grid';
  constructor(private readonly n: number) {}
  async list(): Promise<Racer[]> {
    return generateField(this.n);
  }
}
