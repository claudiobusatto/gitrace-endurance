import type { ChassisModel, Racer, RacerSource } from './types';

export interface GitHubSourceOptions {
  /** owner/name of the repo whose contributors race. */
  repo: string;
  /** Personal access token — optional, but without it the API rate limit is 60/h. */
  token?: string;
  /** How far back activity is counted, in days. */
  windowDays?: number;
}

/**
 * Real-data roster provider. Implements the same RacerSource seam as MockSource
 * so it drops into <App/> without touching the engine or renderers.
 *
 * NOT wired to the network yet — this is the documented adapter boundary.
 * To finish it, `list()` should:
 *   1. GET /repos/{repo}/contributors                  -> the field (top N)
 *   2. Per contributor, aggregate over `windowDays`:
 *        - commits        GET /repos/{repo}/commits?author=&since=
 *        - merged PRs      GraphQL search: author, is:merged
 *        - reviews         GraphQL: contributions -> pullRequestReviews
 *        - issues closed   GraphQL search: assignee/closer
 *        - streakDays      contributionCalendar -> longest active run
 *        - consistency     stdev of daily activity -> 0..1
 *   3. Map each contributor to an Activity and pick a chassis `model`
 *      (e.g. by dominant signal) — see `pickModel` below.
 *
 * The score/speed/tier/livery maths in engine/score.ts then apply unchanged.
 */
export class GitHubSource implements RacerSource {
  readonly id = 'github';
  constructor(private readonly opts: GitHubSourceOptions) {}

  async list(): Promise<Racer[]> {
    void this.opts;
    throw new Error(
      'GitHubSource.list() is not implemented yet. See the TODO in githubSource.ts — ' +
        'wire the GitHub REST/GraphQL calls, then this drops in behind RacerSource.',
    );
  }
}

/** Suggested chassis mapping from a contributor's dominant signal. */
export function pickModel(a: {
  commits: number;
  mergedPrs: number;
  reviews: number;
  issuesClosed: number;
}): ChassisModel {
  const top = Math.max(a.commits, a.mergedPrs, a.reviews, a.issuesClosed);
  if (top === a.reviews) return 'formula'; // review-heavy: precise, exposed
  if (top === a.mergedPrs) return 'proto'; // shipper: low, aero
  if (top === a.issuesClosed) return 'gt3'; // triager: balanced
  return 'stock'; // commit grinder: built for the draft
}
