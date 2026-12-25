// The TV director — decides which cars the camera should show. Pure, like the
// race rules: it reads the race and never changes it.

import { standings, type Race } from './race';

export interface Shot {
  /** Cars to keep in frame, front car first. */
  logins: string[];
  label: string;
  /** Race time when the camera moved to these cars. */
  since: number;
}

const HOLD = 5; // s, minimum time on a battle before cutting away
const HOLD_ONE = 2; // s, the same for a shot of a single car
const CLOSE = 0.012; // laps; nearer than this is a battle
const DEPTH = 10; // battles further back than this stay off camera
const RUN_IN = 0.15; // laps before the flag when the lead takes over

/** The next shot. Returns `prev` unchanged while it should stay on air. */
export function direct(race: Race, prev: Shot | null): Shot {
  const order = standings(race);
  const cut = (logins: string[], label: string): Shot =>
    prev && prev.label === label && prev.logins.join() === logins.join()
      ? prev
      : { logins, label, since: prev && [...prev.logins].sort().join() === [...logins].sort().join() ? prev.since : race.elapsed };
  if (order.length === 0) return cut([], '');

  // After the winner: stay a moment, then show who takes the other podium places.
  const home = order.filter((c) => c.finishedAt !== null).length;
  if (home > 0) {
    const last = order[home - 1];
    if (prev && (home >= Math.min(3, order.length) || race.elapsed - (last.finishedAt as number) < 1)) return prev;
    return order[home] ? cut([order[home].login], `Run to the line for P${home + 1}`) : cut([order[0].login], 'Winner');
  }

  const close = (i: number) => order[i].prog - order[i + 1].prog < CLOSE;
  if (order[0].prog > race.cfg.totalLaps - RUN_IN) {
    const pair = order.length > 1 && close(0);
    return cut(order.slice(0, pair ? 2 : 1).map((c) => c.login), 'Run to the flag');
  }

  // Adjacent cars on the circuit, close together, at least one of them racing.
  const battles: { i: number; rank: number; key: string }[] = [];
  for (let i = 0; i < Math.min(DEPTH, order.length) - 1; i++) {
    const [a, b] = [order[i], order[i + 1]];
    if (a.status === 'pitting' || b.status === 'pitting' || !close(i)) continue;
    if (a.status === 'limping' && b.status === 'limping') continue;
    battles.push({ i, rank: i * 0.35 + (a.prog - b.prog) / 0.004, key: [a.login, b.login].sort().join() });
  }
  const label = (i: number) => (i === 0 ? 'Battle for the lead' : `Battle for P${i + 1}`);
  const show = (i: number) => cut([order[i].login, order[i + 1].login], label(i));

  const key = prev ? [...prev.logins].sort().join() : '';
  const same = battles.find((x) => x.key === key);
  if (prev && race.elapsed - prev.since < (prev.logins.length === 1 ? HOLD_ONE : HOLD)) {
    if (same) return show(same.i); // same two cars, maybe swapped
    return prev;
  }
  // Prefer something new over the battle already on air.
  const best = battles.sort((a, b) => a.rank + (a === same ? 1 : 0) - b.rank - (b === same ? 1 : 0))[0];
  return best ? show(best.i) : cut([order[0].login], 'Leader');
}
