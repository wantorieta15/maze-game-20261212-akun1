# Tideglass Cartographer — 7 Charts, 3 Keys, 1 Rising Tide

[![make.fun bounty](https://img.shields.io/badge/make.fun-best--maze--game--20261212--1200-1b7f79)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![rank](https://img.shields.io/badge/rank-live-e8d8ae)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![reward](https://img.shields.io/badge/reward-%24100-f5a524)](https://make.fun/bounty/best-maze-game-20261212-1200)

Entry for the make.fun bounty **Make the best maze game**
(slug `best-maze-game-20261212-1200`).

Seven flooded charts stand between the cartographer and the lighthouse.
Each chart is a seeded maze that grows wider than the last — 11×9 up to
23×17 — and the tide climbs from the bottom of every page while the clock
runs. Crimson, amber and violet keys open their matching doors (17 doors
across the voyage), 12 gems hide in the dead ends, and flooded rows slow
your boots while draining the clock twice as fast.

## How to play

Open `game/index.html` in any desktop browser — no build, no network.

- **WASD / arrow keys** — walk the chart
- **Click a tile** — chart a BFS path and follow it (locked doors refuse)
- **Shift** — sprint, while stamina lasts
- **C / Compass ping button** — 3 pings per chart: +5 seconds and a gold
  bearing line to the lighthouse exit
- Reach the lighthouse before the clock runs dry; clear all 7 charts to win

The sidebar tracks TIME, STEPS, KEYS, GEMS, LEVEL and how much of the
chart you have explored, with a live minimap of the inked-in corridors.

## Determinism

The simulation runs on a fixed 1/60 timestep with mulberry32 seeded RNG
streams (walls and loot draw from separate streams). The same seed and
the same inputs always chart the same voyage. Screenshot scenes are
built in: `game/index.html?shot=cover|title|late|win&seed=N` pre-rolls a
fixed number of simulation steps and holds one frame.

## Layout

- `game/` — the static game (`index.html`, `style.css`, `main.js`,
  `maze.js`, `render.js`, `rng.js`)
- `screenshots/` — renders of the game, cover first
- `main.ts` — copies `game/` and `screenshots/` to the output directory
  and writes `dossier.json` via `vendor/makefun-game.ts`

Run the entry program with `node main.ts` (Node 22, no dependencies).

SPDX-License-Identifier: MIT
