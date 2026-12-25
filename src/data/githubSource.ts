import { score } from '../engine/score';
import type { Activity, ChassisModel, Racer, RacerSource } from './types';

/** One entry of public/rosters/index.json, written by scripts/fetch-roster.mjs. */
export interface RosterInfo {
  repo: string;
  days: number;
  file: string;
  fetchedAt: string;
}

const base = `${import.meta.env.BASE_URL}rosters/`;
const SIGNALS = ['commits', 'mergedPrs', 'reviews', 'issuesClosed', 'streakDays', 'consistency'] as const;

/** Rosters fetched so far, newest first. Empty when the script never ran. */
export async function listRosters(): Promise<RosterInfo[]> {
  try {
    const res = await fetch(`${base}index.json`);
    const list: unknown = res.ok ? await res.json() : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return []; // the dev server answers a missing file with a page, not JSON
  }
}

/**
 * Real contributors of one repo. The browser never talks to GitHub: it reads a
 * roster file made beforehand by `npm run roster -- owner/name`.
 */
export class GitHubSource implements RacerSource {
  readonly id: string;
  constructor(
    private readonly info: RosterInfo,
    private readonly cars: number,
  ) {
    this.id = info.repo;
  }

  async list(): Promise<Racer[]> {
    const res = await fetch(base + encodeURIComponent(this.info.file));
    if (!res.ok) throw new Error(`Could not load the roster for ${this.info.repo}`);
    return toRacers(await res.json(), this.cars);
  }
}

/** The strongest `cars` contributors of a roster file, each with a chassis. */
export function toRacers(roster: { racers?: { login: string; activity: Activity }[] }, cars: number): Racer[] {
  const ok = (roster.racers ?? []).filter(
    (r) => typeof r?.login === 'string' && SIGNALS.every((k) => Number.isFinite(r.activity?.[k])),
  );
  return ok
    .map((r) => ({ login: r.login, activity: r.activity, model: pickModel(r.activity) }))
    .sort((a, b) => score(b.activity) - score(a.activity))
    .slice(0, cars);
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
