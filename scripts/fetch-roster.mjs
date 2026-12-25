#!/usr/bin/env node
// Fetches a repo's contributors and saves them as a roster the game can race.
//
//   npm run roster -- owner/name [--days 90]
//
// The token comes from GITHUB_TOKEN, or from the GitHub CLI if you are signed
// in. It is only sent to api.github.com and is never written to disk.

import { execFileSync } from 'node:child_process';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { aggregate } from './aggregate.mjs';

const OUT = new URL('../public/rosters/', import.meta.url);
const MAX_PAGES = 60; // 6,000 items per signal

function fail(message) {
  console.error(message);
  process.exit(1);
}

function args() {
  try {
    const { values, positionals } = parseArgs({ allowPositionals: true, options: { days: { type: 'string', default: '90' } } });
    const days = Number(values.days);
    const [owner, name] = (positionals[0] ?? '').split('/');
    const ok = (s) => /^[\w.-]+$/.test(s ?? '');
    if (positionals.length === 1 && ok(owner) && ok(name) && positionals[0].split('/').length === 2 && Number.isInteger(days) && days >= 7 && days <= 365) {
      return { owner, name, days };
    }
  } catch {
    // fall through to the usage line
  }
  return fail('Usage: npm run roster -- owner/name [--days 7..365]');
}

function token() {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN;
  try {
    return execFileSync('gh', ['auth', 'token'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return fail('No GitHub token. Run "gh auth login", or set GITHUB_TOKEN.');
  }
}

async function query(auth, text, variables) {
  let problem = '';
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
    let res;
    try {
      res = await fetch('https://api.github.com/graphql', {
        method: 'POST',
        headers: { authorization: `Bearer ${auth}`, 'content-type': 'application/json', 'user-agent': 'gitrace-roster' },
        body: JSON.stringify({ query: text, variables }),
        signal: AbortSignal.timeout(30_000),
      });
    } catch (e) {
      problem = e.message;
      continue;
    }
    if (res.status === 401) fail('GitHub rejected the token.');
    if (!res.ok) {
      problem = `HTTP ${res.status}`;
      if (res.status >= 500) continue;
      break;
    }
    const body = await res.json();
    if (!body.errors) return body.data;
    problem = body.errors.map((e) => e.message).join('; ');
    break;
  }
  return fail(`GitHub request failed: ${problem}`);
}

const PAGE = 'pageInfo { hasNextPage endCursor }';
const ACTOR = '{ __typename login }';
const HEAD = '$owner: String!, $name: String!, $cursor: String';
const COMMITS = `query($since: GitTimestamp!, ${HEAD}) { repository(owner: $owner, name: $name) { defaultBranchRef { target { ... on Commit {
  history(first: 100, after: $cursor, since: $since) { ${PAGE} nodes { committedDate author { user ${ACTOR} } } } } } } } }`;
const PULLS = `query(${HEAD}) { repository(owner: $owner, name: $name) {
  pullRequests(states: MERGED, first: 50, after: $cursor, orderBy: { field: UPDATED_AT, direction: DESC }) { ${PAGE}
    nodes { updatedAt mergedAt author ${ACTOR} reviews(first: 30) { nodes { submittedAt author ${ACTOR} } } } } } }`;
const ISSUES = `query(${HEAD}) { repository(owner: $owner, name: $name) {
  issues(states: CLOSED, first: 100, after: $cursor, orderBy: { field: UPDATED_AT, direction: DESC }) { ${PAGE}
    nodes { updatedAt closedAt timelineItems(itemTypes: CLOSED_EVENT, last: 1) { nodes { ... on ClosedEvent { actor ${ACTOR} } } } } } } }`;

/** Pages through one list. Stops at the first item last touched before the window. */
async function pages(ctx, label, text, pick, toEvents) {
  const events = [];
  let cursor = null;
  for (let n = 1; ; n++) {
    const data = await query(ctx.auth, text, { owner: ctx.owner, name: ctx.name, cursor, ...(text === COMMITS && { since: ctx.since.toISOString() }) });
    const list = pick(data.repository);
    if (!list) return events; // empty repository
    events.push(...list.nodes.flatMap(toEvents));
    const last = list.nodes.at(-1);
    if (!list.pageInfo.hasNextPage || (last?.updatedAt && Date.parse(last.updatedAt) < ctx.since.getTime())) return events;
    if (n === MAX_PAGES) {
      console.warn(`Warning: very busy repo, ${label} were cut at ${n} pages. Try fewer --days.`);
      return events;
    }
    cursor = list.pageInfo.endCursor;
  }
}

const { owner, name, days } = args();
const until = new Date();
const since = new Date(until.getTime() - days * 86_400_000);
const ctx = { auth: token(), owner, name, since };

console.log(`Reading ${owner}/${name}, last ${days} days...`);
const lists = await Promise.all([
  pages(ctx, 'commits', COMMITS, (r) => r.defaultBranchRef?.target.history, (c) => [{ kind: 'commits', actor: c.author?.user, at: c.committedDate }]),
  pages(ctx, 'pull requests', PULLS, (r) => r.pullRequests, (p) => [
    { kind: 'mergedPrs', actor: p.author, at: p.mergedAt },
    // Replying on your own pull request is not a review.
    ...p.reviews.nodes.filter((v) => v.author && v.author.login !== p.author?.login).map((v) => ({ kind: 'reviews', actor: v.author, at: v.submittedAt })),
  ]),
  pages(ctx, 'issues', ISSUES, (r) => r.issues, (i) => [{ kind: 'issuesClosed', actor: i.timelineItems.nodes[0]?.actor, at: i.closedAt }]),
]);

const racers = aggregate(lists.flat(), { since, until });
if (racers.length < 2) fail(`Only ${racers.length} active contributor(s) in ${days} days. A race needs 2. Try more --days.`);

if (racers.length < 8) console.warn(`Only ${racers.length} active contributors, so the race will be thin. Try more --days.`);

const repo = `${owner}/${name}`;
const file = `${owner}__${name}.json`.toLowerCase();
const save = async (path, value) => {
  const tmp = new URL(`${path}.tmp`, OUT);
  await writeFile(tmp, JSON.stringify(value, null, 2) + '\n');
  await rename(tmp, new URL(path, OUT)); // never leave a half-written file
};
await mkdir(OUT, { recursive: true });
await save(file, { repo, days, fetchedAt: until.toISOString(), racers });
const index = await readFile(new URL('index.json', OUT), 'utf8').then(JSON.parse, () => []);
await save('index.json', [{ repo, days, file, fetchedAt: until.toISOString() }, ...index.filter((r) => r.file !== file)]);
console.log(`Saved ${racers.length} contributors to public/rosters/${file}. Run "npm run dev" to race them.`);
