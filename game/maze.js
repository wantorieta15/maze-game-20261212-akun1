// Maze generation and pathfinding for the seven charts.
// A chart is a grid of cells; each cell knows its four walls. Doors sit on
// cells of the solution path and block entry until the matching key is held.
import { stream, shuffle } from './rng.js';

export const KEY_COLORS = ['crimson', 'amber', 'violet'];

// Seven charts, growing grids, rising tide speed, longer clocks.
// Gems sum to 12 across the voyage: 1+1+2+2+2+2+2.
export const LEVELS = [
  { cols: 11, rows: 9,  time: 95,  tideEvery: 26, gems: 1, doors: 1 },
  { cols: 13, rows: 11, time: 110, tideEvery: 24, gems: 1, doors: 2 },
  { cols: 15, rows: 11, time: 125, tideEvery: 22, gems: 2, doors: 2 },
  { cols: 17, rows: 13, time: 140, tideEvery: 20, gems: 2, doors: 3 },
  { cols: 19, rows: 15, time: 155, tideEvery: 18, gems: 2, doors: 3 },
  { cols: 21, rows: 15, time: 170, tideEvery: 16, gems: 2, doors: 3 },
  { cols: 23, rows: 17, time: 190, tideEvery: 14, gems: 2, doors: 3 },
];

export const DIRS = [
  { name: 'north', dx: 0, dy: -1, wall: 'n', opposite: 's' },
  { name: 'east', dx: 1, dy: 0, wall: 'e', opposite: 'w' },
  { name: 'south', dx: 0, dy: 1, wall: 's', opposite: 'n' },
  { name: 'west', dx: -1, dy: 0, wall: 'w', opposite: 'e' },
];

const idx = (chart, x, y) => y * chart.cols + x;
export const cellAt = (chart, x, y) => chart.cells[idx(chart, x, y)];
export const inBounds = (chart, x, y) => x >= 0 && y >= 0 && x < chart.cols && y < chart.rows;

// Recursive-backtracker carve, then braid a few loops so the tide and the
// click-pathfinder have interesting choices instead of one forced corridor.
function carve(chart, rng) {
  const stack = [{ x: 0, y: chart.rows - 1 }];
  cellAt(chart, 0, chart.rows - 1).visited = true;
  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const options = DIRS.filter((d) => {
      const nx = cur.x + d.dx;
      const ny = cur.y + d.dy;
      return inBounds(chart, nx, ny) && !cellAt(chart, nx, ny).visited;
    });
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const d = options[Math.floor(rng() * options.length)];
    const nx = cur.x + d.dx;
    const ny = cur.y + d.dy;
    cellAt(chart, cur.x, cur.y).walls[d.wall] = false;
    cellAt(chart, nx, ny).walls[d.opposite] = false;
    cellAt(chart, nx, ny).visited = true;
    stack.push({ x: nx, y: ny });
  }
  // Braid: knock through roughly one wall in nine where it joins two cells.
  for (let y = 0; y < chart.rows; y++) {
    for (let x = 0; x < chart.cols; x++) {
      if (rng() > 0.11) continue;
      const d = DIRS[Math.floor(rng() * DIRS.length)];
      const nx = x + d.dx;
      const ny = y + d.dy;
      if (!inBounds(chart, nx, ny)) continue;
      cellAt(chart, x, y).walls[d.wall] = false;
      cellAt(chart, nx, ny).walls[d.opposite] = false;
    }
  }
}

// Breadth-first search. `blocked(cell)` refuses entry (locked doors);
// returns the cell list from start to goal inclusive, or null.
export function findPath(chart, start, goal, blocked) {
  const prev = new Map();
  const seen = new Set([idx(chart, start.x, start.y)]);
  const queue = [{ x: start.x, y: start.y }];
  while (queue.length > 0) {
    const cur = queue.shift();
    if (cur.x === goal.x && cur.y === goal.y) {
      const path = [cur];
      let key = idx(chart, cur.x, cur.y);
      while (prev.has(key)) {
        const p = prev.get(key);
        path.unshift(p);
        key = idx(chart, p.x, p.y);
      }
      return path;
    }
    const cell = cellAt(chart, cur.x, cur.y);
    for (const d of DIRS) {
      if (cell.walls[d.wall]) continue;
      const nx = cur.x + d.dx;
      const ny = cur.y + d.dy;
      if (!inBounds(chart, nx, ny)) continue;
      const key = idx(chart, nx, ny);
      if (seen.has(key)) continue;
      if (blocked && blocked(cellAt(chart, nx, ny), nx, ny)) continue;
      seen.add(key);
      prev.set(key, cur);
      queue.push({ x: nx, y: ny });
    }
  }
  return null;
}

// Every cell reachable from start under the same blocking rule, with its
// BFS distance. Used to hide keys on the correct side of their door.
function reachable(chart, start, blocked) {
  const dist = new Map([[idx(chart, start.x, start.y), 0]]);
  const queue = [{ x: start.x, y: start.y }];
  while (queue.length > 0) {
    const cur = queue.shift();
    const cell = cellAt(chart, cur.x, cur.y);
    for (const d of DIRS) {
      if (cell.walls[d.wall]) continue;
      const nx = cur.x + d.dx;
      const ny = cur.y + d.dy;
      if (!inBounds(chart, nx, ny)) continue;
      const key = idx(chart, nx, ny);
      if (dist.has(key)) continue;
      if (blocked && blocked(cellAt(chart, nx, ny), nx, ny)) continue;
      dist.set(key, dist.get(idx(chart, cur.x, cur.y)) + 1);
      queue.push({ x: nx, y: ny });
    }
  }
  return dist;
}

const isDeadEnd = (cell) => DIRS.filter((d) => !cell.walls[d.wall]).length === 1;

// Build one chart: walls, start (bottom-left), exit (top-right), colored
// doors on the solution path, each key hidden before its door, gems in
// far corners. Fully determined by (seed, levelIndex).
export function buildChart(seed, levelIndex) {
  const spec = LEVELS[levelIndex];
  const chart = {
    level: levelIndex,
    cols: spec.cols,
    rows: spec.rows,
    time: spec.time,
    tideEvery: spec.tideEvery,
    cells: [],
    start: { x: 0, y: spec.rows - 1 },
    exit: { x: spec.cols - 1, y: 0 },
    doors: [],
    keys: [],
    gems: [],
  };
  for (let y = 0; y < spec.rows; y++) {
    for (let x = 0; x < spec.cols; x++) {
      chart.cells.push({
        x, y,
        walls: { n: true, e: true, s: true, w: true },
        visited: false,
        door: null, // color name while locked
        key: null,
        gem: false,
        explored: false,
      });
    }
  }
  carve(chart, stream(seed, `walls-${levelIndex}`));
  const rng = stream(seed, `loot-${levelIndex}`);
  const solution = findPath(chart, chart.start, chart.exit, null);

  // Doors on the solution path, spread along its length, never at the ends.
  const doorCount = spec.doors;
  const taken = new Set([idx(chart, chart.start.x, chart.start.y), idx(chart, chart.exit.x, chart.exit.y)]);
  for (let i = 0; i < doorCount; i++) {
    const frac = (i + 1) / (doorCount + 1);
    let at = Math.floor(solution.length * frac);
    while (at < solution.length - 1 && taken.has(idx(chart, solution[at].x, solution[at].y))) at++;
    const pos = solution[at];
    const color = KEY_COLORS[i];
    cellAt(chart, pos.x, pos.y).door = color;
    chart.doors.push({ x: pos.x, y: pos.y, color, open: false });
    taken.add(idx(chart, pos.x, pos.y));
  }

  // Key i lives where a player who has opened doors before i — but not
  // door i itself — can reach. Prefer dead ends far from the start.
  for (let i = 0; i < doorCount; i++) {
    const color = KEY_COLORS[i];
    const lockedFromHere = (cell) =>
      cell.door !== null && KEY_COLORS.indexOf(cell.door) >= i;
    const dist = reachable(chart, chart.start, lockedFromHere);
    const candidates = [];
    for (const [key, d] of dist) {
      if (taken.has(key) || d < 4) continue;
      const cell = chart.cells[key];
      candidates.push({ cell, score: d + (isDeadEnd(cell) ? 14 : 0) + rng() * 6 });
    }
    candidates.sort((a, b) => b.score - a.score);
    const chosen = candidates[0].cell;
    chosen.key = color;
    chart.keys.push({ x: chosen.x, y: chosen.y, color, taken: false });
    taken.add(idx(chart, chosen.x, chosen.y));
  }

  // Gems: far, preferably dead-end cells anywhere on the chart.
  const distAll = reachable(chart, chart.start, null);
  const gemCandidates = [];
  for (const [key, d] of distAll) {
    if (taken.has(key)) continue;
    const cell = chart.cells[key];
    gemCandidates.push({ cell, score: d + (isDeadEnd(cell) ? 10 : 0) + rng() * 8 });
  }
  gemCandidates.sort((a, b) => b.score - a.score);
  for (let i = 0; i < spec.gems; i++) {
    const cell = gemCandidates[i * 3].cell;
    cell.gem = true;
    chart.gems.push({ x: cell.x, y: cell.y, taken: false });
    taken.add(idx(chart, cell.x, cell.y));
  }

  // Shuffle-free sanity: the chart must be solvable collecting keys in
  // order. Doors only block their own cell, keys are before them, and the
  // braided maze always keeps the carved solution — so this holds by
  // construction; keep the data honest for the renderer either way.
  chart.solutionLength = solution.length;
  return chart;
}

export function totalGems() {
  return LEVELS.reduce((n, l) => n + l.gems, 0);
}

// Deterministic decorative speckle per cell (sand grains, shell flecks):
// derived from coordinates and seed, never from a clock.
export function speckle(seed, x, y, n) {
  const rng = stream(seed, `speck-${x}-${y}`);
  const dots = [];
  for (let i = 0; i < n; i++) dots.push({ u: rng(), v: rng(), r: 0.6 + rng() * 1.4 });
  return dots;
}

export { shuffle };
