// The activity signals that feed the speed model (Design System §05).
export interface Activity {
  commits: number;
  mergedPrs: number;
  reviews: number;
  issuesClosed: number;
  streakDays: number;
  /** 0..1 — how evenly the work is spread; drives grip, not speed. */
  consistency: number;
}

export type ChassisModel = 'gt3' | 'proto' | 'stock' | 'formula';

export interface Racer {
  login: string;
  /** Chassis class. Livery hue is derived from `login`, not stored. */
  model: ChassisModel;
  activity: Activity;
}

/** A pluggable roster provider: mock cars, or a repo's real contributors. */
export interface RacerSource {
  readonly id: string;
  list(): Promise<Racer[]>;
}
