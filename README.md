# GITRACE Speedway

An isometric racing game where every car is a GitHub account. Commits, pull
requests and reviews are the engine, and commits fill the tank.

![A race with 22 cars, the live order and the driver panel](docs/race.jpg)

## Run it

You need Node 22.12 or newer (Node 23 is not supported).

```bash
npm install
npm run dev
```

It starts with made-up cars. To race the contributors of a real repository:

```bash
npm run roster -- vitejs/vite --days 90
```

This needs a GitHub token. The script uses `GITHUB_TOKEN`, or the GitHub CLI if
you ran `gh auth login`. The token goes only to `api.github.com` and is never
saved. Rosters are saved in `public/rosters/`, which git ignores. A build copies
them into `dist/`, so check that folder before you put a build online.

To play on a phone on the same Wi-Fi, run `npm run dev -- --host` and open the
network address it prints.

## Play

Pick a car, or just watch. Strong cars start at the back, and weak cars get more
boosts.

| Key | Action |
| --- | --- |
| `P` | Pit at the end of this lap. In the box: leave now |
| `B` | Boost |
| `←` `→` | Steer left (toward the infield) or right |
| `M` | Sound on or off |

A car that runs dry limps to the pits, so stop in time. Refuel only as much as
you need, and keep boosts for the last lap.

Follow a car closely and the tow meter fills. Steer out when it is full to sling
past. Weak cars get the strongest slingshot. If you stop steering, the car picks
its own lanes again after 8 seconds.

## Code

| Path | What it holds |
| --- | --- |
| `src/engine/` | The race. Plain TypeScript with no React, driven by a seed, so a heat can be replayed |
| `src/render/` | The track, cars and panels |
| `src/audio/` | Every sound, made in the browser with Web Audio. No audio files |
| `src/data/` | Made-up cars, and rosters turned into racers |
| `scripts/` | The roster fetcher |

Most race tuning is in `BALANCE`, in `src/engine/race.ts`.

```bash
npm test        # unit tests
npm run build   # type check and production build
```
