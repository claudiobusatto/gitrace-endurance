// The big moments of a heat: photo finishes and callouts. Pure, like the race
// rules: it reads the race and never changes it, so drama cannot alter a result.

import { standings, type Race } from './race';

/** Two cars about to cross the line almost together. */
export interface Duel {
  logins: [string, string];
  /** The place they fight for, 1 = the win. */
  place: number;
  /** Set once both are across. */
  result: { at: number; winner: string; gap: number } | null;
}

export type Tone = 'final' | 'up' | 'down';
export interface Callout {
  text: string;
  tone: Tone;
}

const RUN_UP = 0.4; // s before the line when the race slows down
const CLOSE = 0.25; // s between two cars that makes a photo finish

/**
 * At most one per heat. With a driver, only the driver's own fight counts, so
 * nobody else's finish interrupts their race.
 */
export function photoFinish(race: Race, prev: Duel | null): Duel | null {
  const order = standings(race);
  if (prev) {
    if (prev.result) return prev;
    const pair = order.filter((c) => prev.logins.includes(c.login));
    const [a, b] = pair.map((c) => c.finishedAt);
    if (a == null || b == null) return prev;
    return { ...prev, place: order.indexOf(pair[0]) + 1, result: { at: race.elapsed, winner: pair[0].login, gap: b - a } };
  }
  const me = order.findIndex((c) => c.login === race.player);
  const fights = (race.player === null ? [0] : [me - 1, me])
    .filter((i) => i >= 0 && i + 1 < order.length)
    .map((i) => ({ i, a: order[i], b: order[i + 1], gap: (order[i].prog - order[i + 1].prog) / race.cfg.pace }))
    .filter(({ a, b, gap }) => a.finishedAt === null && a.status === 'running' && b.status === 'running' && gap < CLOSE)
    .filter(({ a }) => (race.cfg.totalLaps - a.prog) / race.cfg.pace < RUN_UP)
    .sort((x, y) => x.gap - y.gap);
  const f = fights[0];
  return f ? { logins: [f.a.login, f.b.login], place: f.i + 1, result: null } : null;
}

/** What the caller knew before, so each callout is made once. */
export interface Memory {
  final: boolean;
  leadSince: number | null;
  /** Cars ahead of the driver a few seconds ago, oldest first. */
  ahead: { t: number; logins: string[] }[];
  /** Race time of the last callout. */
  last: number;
}

export const newMemory = (): Memory => ({ final: false, leadSince: null, ahead: [], last: 0 });

const WINDOW = 4; // s to look back when counting cars passed
const PASSED = 3; // cars passed in that time that deserve a callout
const QUIET = 8; // s between callouts
const QUIET_LEAD = 3; // s, the same before news about the lead, which matters more
const HELD = 1.5; // s in the lead before losing it is news

/** The next callout, if any. Updates `m`. */
export function callout(race: Race, m: Memory): Callout | null {
  const order = standings(race);
  const at = order.findIndex((c) => c.login === race.player);
  const me = order[at];
  const lead = me ?? order[0];
  if (!lead || lead.finishedAt !== null) return null;

  if (!m.final && race.cfg.totalLaps > 1 && lead.prog >= race.cfg.totalLaps - 1) {
    m.final = true;
    m.last = race.elapsed;
    return { text: 'Final lap', tone: 'final' };
  }
  if (!me) return null;

  const say = (text: string, tone: Tone, quiet: number): Callout | null => {
    if (race.elapsed - m.last < quiet) return null;
    m.last = race.elapsed;
    m.ahead = [];
    return { text, tone };
  };

  if (at === 0) {
    m.ahead = [];
    if (m.leadSince !== null) return null;
    // Too soon after other news: try again on the next step.
    const news = say('You take the lead', 'up', QUIET_LEAD);
    if (news) m.leadSince = race.elapsed;
    return news;
  }
  if (m.leadSince !== null) {
    const held = race.elapsed - m.leadSince;
    m.leadSince = null;
    // Giving up the lead to refuel is a choice, not a loss.
    if (held >= HELD && me.status !== 'pitting') return say('You lose the lead', 'down', QUIET_LEAD);
  }

  if (me.status !== 'running') {
    m.ahead = [];
    return null;
  }
  const last = m.ahead[m.ahead.length - 1];
  if (last && race.elapsed - last.t < 0.25) return null;
  m.ahead.push({ t: race.elapsed, logins: order.slice(0, at).map((c) => c.login) });
  while (race.elapsed - m.ahead[0].t > WINDOW) m.ahead.shift();
  // Only cars still racing count: a rival in the pits was not overtaken.
  const passed = order.slice(at + 1).filter((c) => c.status === 'running' && m.ahead[0].logins.includes(c.login)).length;
  return passed >= PASSED ? say(`${passed} cars passed, now P${at + 1}`, 'up', QUIET) : null;
}
