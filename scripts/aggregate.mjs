// Turns raw GitHub events into the Activity numbers the game runs on. Pure, so
// it is tested without the network (aggregate.test.mjs).

const DAY = 86_400_000;
const dayOf = (iso) => Math.floor(Date.parse(iso) / DAY);

/** Longest run of consecutive days in a set of day numbers. */
export function longestStreak(days) {
  let best = 0;
  let run = 0;
  let prev = NaN;
  for (const d of [...days].sort((a, b) => a - b)) {
    run = d === prev + 1 ? run + 1 : 1;
    prev = d;
    best = Math.max(best, run);
  }
  return best;
}

export const isBot = (actor) => actor.__typename === 'Bot' || /\[bot\]$|-bot$/i.test(actor.login);

/**
 * @param events { kind: 'commits'|'mergedPrs'|'reviews'|'issuesClosed', actor: { login, __typename? } | null, at: ISO date }[]
 * @param window { since: Date, until: Date }
 * @param top    keep this many contributors, most active first
 */
export function aggregate(events, { since, until }, top = 60) {
  const from = since.getTime();
  const to = until.getTime();
  const weeks = Math.max(1, Math.ceil((to - from) / (7 * DAY)));
  const people = new Map();
  for (const { kind, actor, at } of events) {
    const t = Date.parse(at);
    // Deleted accounts have no actor. Bots do not race.
    if (!actor || isBot(actor) || !(t >= from && t <= to)) continue;
    let p = people.get(actor.login);
    if (!p) people.set(actor.login, (p = { commits: 0, mergedPrs: 0, reviews: 0, issuesClosed: 0, days: new Set(), weeks: new Set() }));
    p[kind]++;
    p.days.add(dayOf(at));
    p.weeks.add(Math.min(weeks - 1, Math.floor((t - from) / (7 * DAY))));
  }
  return [...people]
    .map(([login, { days, weeks: active, ...counts }]) => ({
      login,
      activity: {
        ...counts,
        streakDays: longestStreak(days),
        consistency: Math.round((active.size / weeks) * 100) / 100, // share of weeks with any activity
      },
    }))
    .sort((a, b) => total(b) - total(a) || a.login.localeCompare(b.login))
    .slice(0, top);
}

const total = ({ activity: a }) => a.commits + a.mergedPrs + a.reviews + a.issuesClosed;
