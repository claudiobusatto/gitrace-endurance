// The game rules — ported verbatim from "Pitwall Design System.dc.html" §05
// "Speed model" and §04 "Car anatomy". Deterministic and boring on purpose.

import type { Activity } from '../data/types';

// Signal weights are the whole game balance; they always sum to 1 (§05).
export const WEIGHTS = {
  commits: 0.4,
  mergedPrs: 0.25,
  reviews: 0.2,
  issuesClosed: 0.1,
  streakDays: 0.05,
} as const;

export type Metric = 'commits' | 'prs' | 'reviews' | 'issues';

export const METRIC_LABEL: Record<Metric, string> = {
  commits: 'commits',
  prs: 'merged PRs',
  reviews: 'reviews',
  issues: 'issues closed',
};

/** Raw count for the metric currently shown on the board. */
export function metricValue(a: Activity, metric: Metric): number {
  switch (metric) {
    case 'prs':
      return a.mergedPrs;
    case 'reviews':
      return a.reviews;
    case 'issues':
      return a.issuesClosed;
    case 'commits':
    default:
      return a.commits;
  }
}

/** Weighted contribution score. */
export function score(a: Activity): number {
  return (
    WEIGHTS.commits * a.commits +
    WEIGHTS.mergedPrs * a.mergedPrs +
    WEIGHTS.reviews * a.reviews +
    WEIGHTS.issuesClosed * a.issuesClosed +
    WEIGHTS.streakDays * a.streakDays
  );
}

/**
 * Top speed in 0.55..1.0. Floored at 0.55 so a quiet week is a slow lap,
 * never a stalled car (§05). `fieldMax` is the field's highest score.
 */
export function speed(s: number, fieldMax: number): number {
  if (fieldMax <= 0) return 0.55;
  return 0.55 + 0.45 * Math.min(1, s / fieldMax);
}

/** Cornering grip in 0.7..1.0 from consistency (§05). */
export function grip(consistency: number): number {
  return 0.7 + 0.3 * Math.max(0, Math.min(1, consistency));
}

export interface Tier {
  n: 1 | 2 | 3 | 4;
  name: 'Rookie' | 'Runner' | 'Contender' | 'Legend';
}

// Earned body-kit tiers by score band (§04 "Car anatomy").
export function tier(s: number): Tier {
  if (s >= 300) return { n: 4, name: 'Legend' };
  if (s >= 100) return { n: 3, name: 'Contender' };
  if (s >= 25) return { n: 2, name: 'Runner' };
  return { n: 1, name: 'Rookie' };
}

/**
 * Livery colour for a login. hue = hash(login) mod 360; L and C are fixed
 * (§01) so no car ever reads as faster than another by colour.
 */
export function livery(login: string): string {
  let h = 0;
  for (let i = 0; i < login.length; i++) {
    h = (h * 31 + login.charCodeAt(i)) >>> 0;
  }
  return `oklch(0.65 0.17 ${h % 360})`;
}
