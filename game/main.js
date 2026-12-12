// Tideglass Cartographer — 7 Charts, 3 Keys, 1 Rising Tide.
// Fixed-timestep simulation (1/60): the same seed and the same inputs
// always chart the same voyage. No wall-clock reads inside the simulation;
// the frame callback only feeds an accumulator.
import { buildChart, findPath, cellAt, DIRS, LEVELS, totalGems } from './maze.js';
import { drawBoard, drawMinimap, updateHud, cellFromPoint } from './render.js';

const STEP = 1 / 60;
const params = new URLSearchParams(location.search);
const seed = Number.parseInt(params.get('seed') || '20261212', 10) >>> 0;
const shot = params.get('shot');

const board = document.getElementById('board');
const bctx = board.getContext('2d');
const mctx = document.getElementById('minimap').getContext('2d');
const banner = document.getElementById('banner');
const bannerTitle = document.getElementById('banner-title');
const bannerSub = document.getElementById('banner-sub');
const bannerBody = document.getElementById('banner-body');
const bannerBtn = document.getElementById('banner-btn');

const game = {
  seed,
  mode: 'title', // title | play | levelclear | gameover | win
  level: 0,
  chart: null,
  tick: 0,
  timeLeft: 0,
  steps: 0,
  gemsTotal: 0,
  heldKeys: [],
  pingsLeft: 3,
  pingTicks: 0,
  stamina: 100,
  tideRows: 0,
  path: [],
  chartedPct: 0,
  message: '',
  player: { x: 0, y: 0, px: 0, py: 0, tx: 0, ty: 0, moving: false, facing: 'north' },
  keysDown: new Set(),
  sprintHeld: false,
  bannerAction: null,
};

function say(text) {
  game.message = text;
}

function reveal() {
  const { chart, player } = game;
  let explored = 0;
  for (let y = 0; y < chart.rows; y++) {
    for (let x = 0; x < chart.cols; x++) {
      const c = cellAt(chart, x, y);
      if (Math.abs(x - player.x) + Math.abs(y - player.y) <= 3) c.explored = true;
      if (c.explored) explored++;
    }
  }
  game.chartedPct = Math.round((explored / (chart.cols * chart.rows)) * 100);
}

function startLevel(level, keepGems) {
  game.level = level;
  game.chart = buildChart(seed, level);
  game.timeLeft = game.chart.time;
  game.tideRows = 0;
  game.pingsLeft = 3;
  game.pingTicks = 0;
  game.stamina = 100;
  game.heldKeys = [];
  game.path = [];
  if (!keepGems) game.gemsTotal = 0;
  const s = game.chart.start;
  game.player = { x: s.x, y: s.y, px: s.x, py: s.y, tx: s.x, ty: s.y, moving: false, facing: 'north' };
  reveal();
  say(`Chart ${level + 1} of 7 — reach the lighthouse before the tide takes the page.`);
}

function showBanner(title, sub, body, btn, action) {
  bannerTitle.textContent = title;
  bannerSub.textContent = sub;
  bannerBody.textContent = body;
  bannerBtn.textContent = btn;
  banner.classList.remove('hidden');
  game.bannerAction = action;
}

function hideBanner() {
  banner.classList.add('hidden');
  game.bannerAction = null;
}

function showTitle() {
  game.mode = 'title';
  startLevel(0, false);
  game.steps = 0;
  showBanner(
    'Tideglass Cartographer',
    '7 Charts · 3 Keys · 1 Rising Tide',
    'Seven flooded charts stand between you and the lighthouse. ' +
      'Crimson, amber and violet keys open their matching doors; twelve gems hide in the dead ends. ' +
      'The tide climbs from the bottom of every page — flooded rows slow your boots and drain the clock twice as fast. ' +
      'Walk with WASD or the arrow keys, click any tile to chart a path, sprint with Shift, ' +
      'and spend a compass ping (C) for +5 seconds and a bearing to the exit.',
    'Begin charting',
    () => { hideBanner(); game.mode = 'play'; },
  );
}

function levelCleared() {
  if (game.level >= LEVELS.length - 1) {
    game.mode = 'win';
    showBanner(
      'The Lighthouse Is Lit',
      'All 7 charts inked · the tide keeps the rest',
      `You crossed seven charts in ${game.steps} steps and recovered ${game.gemsTotal} of ${totalGems()} gems ` +
        `with ${Math.ceil(game.timeLeft)} seconds to spare on the final page. ` +
        'The tideglass holds the route now — every flooded corridor, every colored door, drawn true.',
      'Chart it again',
      () => { hideBanner(); game.steps = 0; startLevel(0, false); game.mode = 'play'; },
    );
    return;
  }
  game.mode = 'levelclear';
  const next = game.level + 1;
  showBanner(
    `Chart ${game.level + 1} Complete`,
    `${game.gemsTotal} of ${totalGems()} gems · ${game.steps} steps so far`,
    `The ink dries as the water takes the margins. Chart ${next + 1} is wider, ` +
      'its tide climbs faster, and its doors keep their colors. Breathe, then turn the page.',
    `Open chart ${next + 1}`,
    () => { hideBanner(); startLevel(next, true); game.mode = 'play'; },
  );
}

function gameOver() {
  game.mode = 'gameover';
  showBanner(
    'The Tide Took the Page',
    `Chart ${game.level + 1} of 7 · ${game.gemsTotal} of ${totalGems()} gems`,
    'The clock ran dry and the water closed over the ink. ' +
      'The chart redraws itself exactly as before — same walls, same keys, same gems. ' +
      'Walk it smarter: sprint the dry rows, ping the compass when lost.',
    'Redraw this chart',
    () => { hideBanner(); startLevel(game.level, true); game.mode = 'play'; },
  );
}

// A locked door blocks entry unless its key is held; stepping in with the
// key opens it for good.
function doorBlocked(cell) {
  if (!cell.door) return false;
  const door = game.chart.doors.find((d) => d.x === cell.x && d.y === cell.y);
  return door && !door.open && !game.heldKeys.includes(cell.door);
}

function tryStep(dir) {
  const p = game.player;
  if (p.moving) return false;
  const cell = cellAt(game.chart, p.x, p.y);
  if (cell.walls[dir.wall]) return false;
  const nx = p.x + dir.dx;
  const ny = p.y + dir.dy;
  const target = cellAt(game.chart, nx, ny);
  if (doorBlocked(target)) {
    say(`A ${target.door} door. You need the ${target.door} key first.`);
    game.path = [];
    return false;
  }
  p.tx = nx;
  p.ty = ny;
  p.moving = true;
  p.facing = dir.name;
  return true;
}

function arrive() {
  const p = game.player;
  p.x = p.tx;
  p.y = p.ty;
  p.px = p.x;
  p.py = p.y;
  p.moving = false;
  game.steps++;
  const cell = cellAt(game.chart, p.x, p.y);
  if (cell.door) {
    const door = game.chart.doors.find((d) => d.x === p.x && d.y === p.y);
    if (door && !door.open) {
      door.open = true;
      say(`The ${door.color} key turns. The door swings open.`);
    }
  }
  if (cell.key) {
    const key = game.chart.keys.find((k) => k.x === p.x && k.y === p.y);
    if (key && !key.taken) {
      key.taken = true;
      game.heldKeys.push(key.color);
      say(`Picked up the ${key.color} key.`);
    }
  }
  if (cell.gem) {
    const gem = game.chart.gems.find((g) => g.x === p.x && g.y === p.y);
    if (gem && !gem.taken) {
      gem.taken = true;
      game.gemsTotal++;
      say(`Gem recovered — ${game.gemsTotal} of ${totalGems()}.`);
    }
  }
  reveal();
  if (p.x === game.chart.exit.x && p.y === game.chart.exit.y) levelCleared();
}

function flooded(x, y) {
  return y >= game.chart.rows - game.tideRows;
}

function heldDirection() {
  const order = [
    ['north', ['KeyW', 'ArrowUp']],
    ['south', ['KeyS', 'ArrowDown']],
    ['west', ['KeyA', 'ArrowLeft']],
    ['east', ['KeyD', 'ArrowRight']],
  ];
  for (const [name, codes] of order) {
    if (codes.some((c) => game.keysDown.has(c))) return DIRS.find((d) => d.name === name);
  }
  return null;
}

function stepSimulation() {
  game.tick++;
  if (game.mode !== 'play') return;
  const p = game.player;

  // Tide climbs one row every tideEvery seconds, fractional for the wave.
  game.tideRows = Math.min(game.chart.rows - 1, (game.chart.time - game.timeLeft) / game.chart.tideEvery);

  // Clock: flooded boots drain it twice as fast.
  const drain = flooded(p.x, p.y) ? 2 : 1;
  game.timeLeft -= STEP * drain;
  if (game.timeLeft <= 0) {
    game.timeLeft = 0;
    gameOver();
    return;
  }
  if (game.pingTicks > 0) game.pingTicks--;

  // Stamina: sprint drains, rest refills.
  const sprinting = game.sprintHeld && p.moving && game.stamina > 0;
  if (sprinting) game.stamina = Math.max(0, game.stamina - 26 * STEP);
  else game.stamina = Math.min(100, game.stamina + 17 * STEP);

  if (!p.moving) {
    const dir = heldDirection();
    if (dir) {
      game.path = [];
      tryStep(dir);
    } else if (game.path.length > 0) {
      const next = game.path[0];
      const d = DIRS.find((dd) => p.x + dd.dx === next.x && p.y + dd.dy === next.y);
      if (d && tryStep(d)) game.path.shift();
      else game.path = [];
    }
  }

  if (p.moving) {
    let speed = 5.2; // cells per second
    if (sprinting) speed *= 1.65;
    if (flooded(p.x, p.y) || flooded(p.tx, p.ty)) speed *= 0.45;
    const dx = p.tx - p.px;
    const dy = p.ty - p.py;
    const dist = Math.hypot(dx, dy);
    const move = speed * STEP;
    if (dist <= move) arrive();
    else {
      p.px += (dx / dist) * move;
      p.py += (dy / dist) * move;
    }
  }
}

function compassPing() {
  if (game.mode !== 'play') return;
  if (game.pingsLeft <= 0) {
    say('The compass is spent on this chart.');
    return;
  }
  game.pingsLeft--;
  game.timeLeft += 5;
  game.pingTicks = 180; // three seconds of bearing
  say('Compass ping: +5 seconds. The gold line points to the lighthouse.');
}

function chartPathTo(goal) {
  if (game.mode !== 'play') return;
  const p = game.player;
  const from = p.moving ? { x: p.tx, y: p.ty } : { x: p.x, y: p.y };
  const path = findPath(game.chart, from, goal, (cell) => doorBlocked(cell));
  if (!path || path.length < 2) {
    const cell = cellAt(game.chart, goal.x, goal.y);
    say(cell.door && doorBlocked(cell)
      ? `That ${cell.door} door is locked — find its key.`
      : 'No dry route charts to that tile from here.');
    return;
  }
  game.path = path.slice(1);
  say(`Course charted: ${game.path.length} steps.`);
}

// ---- input -------------------------------------------------------------
addEventListener('keydown', (event) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault();
  if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') game.sprintHeld = true;
  if (event.code === 'KeyC') compassPing();
  if ((event.code === 'Enter' || event.code === 'Space') && game.bannerAction) {
    game.bannerAction();
    return;
  }
  game.keysDown.add(event.code);
});
addEventListener('keyup', (event) => {
  if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') game.sprintHeld = false;
  game.keysDown.delete(event.code);
});
board.addEventListener('click', (event) => {
  const rect = board.getBoundingClientRect();
  const px = ((event.clientX - rect.left) / rect.width) * board.width;
  const py = ((event.clientY - rect.top) / rect.height) * board.height;
  const cell = cellFromPoint(game.chart, px, py);
  if (cell) chartPathTo(cell);
});
bannerBtn.addEventListener('click', () => {
  if (game.bannerAction) game.bannerAction();
});
document.getElementById('ping').addEventListener('click', compassPing);

// ---- deterministic screenshot scenes -----------------------------------
// ?shot=cover|title|late|win&seed=N — pre-rolls the simulation a fixed
// number of steps along a charted course, then holds one frame.
function preroll(level, stepsWanted, tideBoost, gems, pingsUsed) {
  hideBanner();
  game.steps = 0;
  game.gemsTotal = gems;
  startLevel(level, true);
  game.mode = 'play';
  game.pingsLeft = 3 - pingsUsed;
  // Walk the solution (keys first when the route needs them) by repeatedly
  // charting to the nearest unopened objective, exactly as a player would.
  let guard = 0;
  while (game.steps < stepsWanted && guard++ < 4000) {
    if (!game.player.moving && game.path.length === 0) {
      const p = game.player;
      const objectives = [];
      for (const k of game.chart.keys) if (!k.taken) objectives.push(k);
      objectives.push(game.chart.exit);
      let best = null;
      for (const o of objectives) {
        const path = findPath(game.chart, p, o, (cell) => doorBlocked(cell));
        if (path && (!best || path.length < best.length)) best = path;
      }
      if (!best || best.length < 2) break;
      game.path = best.slice(1);
    }
    stepSimulation();
    if (game.mode !== 'play') break;
  }
  if (tideBoost > 0) {
    game.timeLeft = Math.max(9, game.timeLeft - tideBoost * game.chart.tideEvery);
    game.tideRows = Math.min(game.chart.rows - 1, (game.chart.time - game.timeLeft) / game.chart.tideEvery);
  }
  if (pingsUsed > 0) game.pingTicks = 150;
  reveal();
}

function setupShot() {
  if (shot === 'title') {
    showTitle();
  } else if (shot === 'cover') {
    preroll(2, 34, 2.2, 3, 1);
    say('Chart 3 of 7 — the tide is already at the margins.');
  } else if (shot === 'late') {
    preroll(5, 52, 5.5, 8, 2);
    say('Chart 6 of 7 — flooded rows slow your boots. Sprint the dry ones.');
  } else if (shot === 'win') {
    preroll(6, 10, 0, totalGems(), 0);
    game.steps = 612;
    game.timeLeft = 47;
    levelCleared();
  } else {
    return false;
  }
  drawBoard(bctx, game);
  drawMinimap(mctx, game);
  updateHud(game);
  return true;
}

// ---- main loop -----------------------------------------------------------
if (!setupShot()) {
  showTitle();
  let last = null;
  let acc = 0;
  const frame = (now) => {
    if (last === null) last = now;
    acc += Math.min(0.25, (now - last) / 1000);
    last = now;
    while (acc >= STEP) {
      stepSimulation();
      acc -= STEP;
    }
    drawBoard(bctx, game);
    drawMinimap(mctx, game);
    updateHud(game);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
