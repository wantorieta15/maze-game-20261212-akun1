// Canvas rendering: the chart, the tide, the cartographer, the minimap.
// Pure presentation — every value it draws comes from the simulation state.
import { cellAt, speckle, totalGems } from './maze.js';

export const COLOR_HEX = {
  crimson: '#e5484d',
  amber: '#f5a524',
  violet: '#8e6cc8',
};

const FLOOR = ['#e8d8ae', '#e2cf9f', '#ecdcae'];
const WALL = '#10314f';
const WALL_EDGE = '#1b7f79';

// Geometry of the board inside the 736x640 canvas.
export function layout(chart) {
  const pad = 26;
  const cell = Math.min((736 - pad * 2) / chart.cols, (640 - pad * 2) / chart.rows);
  const w = cell * chart.cols;
  const h = cell * chart.rows;
  return { cell, ox: (736 - w) / 2, oy: (640 - h) / 2, w, h };
}

export function cellFromPoint(chart, px, py) {
  const { cell, ox, oy } = layout(chart);
  const x = Math.floor((px - ox) / cell);
  const y = Math.floor((py - oy) / cell);
  if (x < 0 || y < 0 || x >= chart.cols || y >= chart.rows) return null;
  return { x, y };
}

function drawFloor(ctx, game) {
  const { chart, seed } = game;
  const { cell, ox, oy } = layout(chart);
  ctx.fillStyle = '#0b2239';
  ctx.fillRect(0, 0, 736, 640);
  for (let y = 0; y < chart.rows; y++) {
    for (let x = 0; x < chart.cols; x++) {
      const c = cellAt(chart, x, y);
      const px = ox + x * cell;
      const py = oy + y * cell;
      ctx.fillStyle = c.explored ? FLOOR[(x * 7 + y * 13) % 3] : '#d9c48f';
      ctx.fillRect(px, py, cell + 0.5, cell + 0.5);
      ctx.fillStyle = 'rgba(138,116,74,0.35)';
      for (const dot of speckle(seed + chart.level, x, y, 3)) {
        ctx.beginPath();
        ctx.arc(px + dot.u * cell, py + dot.v * cell, dot.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  // Compass-rose watermark in the middle of the chart.
  const cx = ox + layout(chart).w / 2;
  const cy = oy + layout(chart).h / 2;
  ctx.save();
  ctx.strokeStyle = 'rgba(16,49,79,0.18)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const r = i % 2 === 0 ? cell * 2.6 : cell * 1.5;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(cx, cy, cell * 0.55, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawTide(ctx, game) {
  const { chart, tideRows, tick } = game;
  if (tideRows <= 0) return;
  const { cell, ox, oy, w } = layout(chart);
  const surfaceY = oy + (chart.rows - tideRows) * cell;
  const bottom = oy + chart.rows * cell;
  const grad = ctx.createLinearGradient(0, surfaceY, 0, bottom);
  grad.addColorStop(0, 'rgba(87,182,232,0.55)');
  grad.addColorStop(1, 'rgba(16,80,140,0.78)');
  ctx.fillStyle = grad;
  ctx.fillRect(ox, surfaceY, w, bottom - surfaceY);
  // Deterministic wave crest: phase comes from the simulation tick.
  ctx.strokeStyle = 'rgba(220,245,255,0.9)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let px = 0; px <= w; px += 6) {
    const yy = surfaceY + Math.sin((px / cell) * 1.7 + tick / 14) * 2.4;
    if (px === 0) ctx.moveTo(ox + px, yy);
    else ctx.lineTo(ox + px, yy);
  }
  ctx.stroke();
}

function drawWalls(ctx, game) {
  const { chart } = game;
  const { cell, ox, oy } = layout(chart);
  ctx.lineCap = 'round';
  for (let y = 0; y < chart.rows; y++) {
    for (let x = 0; x < chart.cols; x++) {
      const c = cellAt(chart, x, y);
      const px = ox + x * cell;
      const py = oy + y * cell;
      const segs = [];
      if (c.walls.n) segs.push([px, py, px + cell, py]);
      if (c.walls.w) segs.push([px, py, px, py + cell]);
      if (y === chart.rows - 1 && c.walls.s) segs.push([px, py + cell, px + cell, py + cell]);
      if (x === chart.cols - 1 && c.walls.e) segs.push([px + cell, py, px + cell, py + cell]);
      for (const [x1, y1, x2, y2] of segs) {
        ctx.strokeStyle = WALL_EDGE;
        ctx.lineWidth = Math.max(4, cell * 0.22);
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        ctx.strokeStyle = WALL;
        ctx.lineWidth = Math.max(2.5, cell * 0.13);
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      }
    }
  }
}

function drawDoor(ctx, game, door) {
  const { cell, ox, oy } = layout(game.chart);
  const px = ox + door.x * cell;
  const py = oy + door.y * cell;
  const inset = cell * 0.14;
  ctx.fillStyle = door.open ? 'rgba(27,127,121,0.25)' : COLOR_HEX[door.color];
  ctx.strokeStyle = '#07182a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(px + inset, py + inset, cell - inset * 2, cell - inset * 2, 5);
  ctx.fill();
  ctx.stroke();
  if (!door.open) {
    // Keyhole.
    ctx.fillStyle = '#fff7e0';
    ctx.beginPath();
    ctx.arc(px + cell / 2, py + cell * 0.42, cell * 0.11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(px + cell / 2 - cell * 0.045, py + cell * 0.42, cell * 0.09, cell * 0.22);
  }
}

function drawKey(ctx, game, key) {
  if (key.taken) return;
  const { cell, ox, oy } = layout(game.chart);
  const cx = ox + (key.x + 0.5) * cell;
  const cy = oy + (key.y + 0.5) * cell + Math.sin(game.tick / 18 + key.x) * 1.6;
  ctx.strokeStyle = COLOR_HEX[key.color];
  ctx.fillStyle = COLOR_HEX[key.color];
  ctx.lineWidth = Math.max(2.5, cell * 0.11);
  ctx.beginPath();
  ctx.arc(cx - cell * 0.14, cy, cell * 0.17, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx + cell * 0.02, cy);
  ctx.lineTo(cx + cell * 0.34, cy);
  ctx.moveTo(cx + cell * 0.24, cy);
  ctx.lineTo(cx + cell * 0.24, cy + cell * 0.16);
  ctx.moveTo(cx + cell * 0.34, cy);
  ctx.lineTo(cx + cell * 0.34, cy + cell * 0.2);
  ctx.stroke();
}

function drawGem(ctx, game, gem) {
  if (gem.taken) return;
  const { cell, ox, oy } = layout(game.chart);
  const cx = ox + (gem.x + 0.5) * cell;
  const cy = oy + (gem.y + 0.5) * cell + Math.sin(game.tick / 15 + gem.y * 2) * 1.8;
  const r = cell * 0.26;
  ctx.fillStyle = '#19b8a6';
  ctx.strokeStyle = '#0b5a52';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx + r * 0.72, cy);
  ctx.lineTo(cx, cy + r);
  ctx.lineTo(cx - r * 0.72, cy);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx + r * 0.34, cy - r * 0.1);
  ctx.lineTo(cx - r * 0.1, cy - r * 0.1);
  ctx.closePath();
  ctx.fill();
}

function drawExit(ctx, game) {
  const { chart } = game;
  const { cell, ox, oy } = layout(chart);
  const px = ox + chart.exit.x * cell;
  const py = oy + chart.exit.y * cell;
  const pulse = 0.5 + 0.5 * Math.sin(game.tick / 12);
  ctx.fillStyle = `rgba(46,196,182,${0.35 + pulse * 0.3})`;
  ctx.fillRect(px + 3, py + 3, cell - 6, cell - 6);
  // Lighthouse beacon: tower stripes and a lamp.
  const cx = px + cell / 2;
  ctx.fillStyle = '#f3e9cd';
  ctx.fillRect(cx - cell * 0.13, py + cell * 0.3, cell * 0.26, cell * 0.58);
  ctx.fillStyle = '#e5484d';
  ctx.fillRect(cx - cell * 0.13, py + cell * 0.44, cell * 0.26, cell * 0.13);
  ctx.fillRect(cx - cell * 0.13, py + cell * 0.7, cell * 0.26, cell * 0.13);
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.arc(cx, py + cell * 0.22, cell * 0.13 + pulse * 1.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#07182a';
  ctx.lineWidth = 1.6;
  ctx.strokeRect(cx - cell * 0.13, py + cell * 0.3, cell * 0.26, cell * 0.58);
}

function drawPath(ctx, game) {
  if (!game.path || game.path.length === 0) return;
  const { cell, ox, oy } = layout(game.chart);
  ctx.fillStyle = 'rgba(16,49,79,0.55)';
  for (const p of game.path) {
    ctx.beginPath();
    ctx.arc(ox + (p.x + 0.5) * cell, oy + (p.y + 0.5) * cell, Math.max(2.4, cell * 0.09), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawPing(ctx, game) {
  if (game.pingTicks <= 0) return;
  const { cell, ox, oy } = layout(game.chart);
  const fromX = ox + (game.player.px + 0.5) * cell;
  const fromY = oy + (game.player.py + 0.5) * cell;
  const toX = ox + (game.chart.exit.x + 0.5) * cell;
  const toY = oy + (game.chart.exit.y + 0.5) * cell;
  const fade = Math.min(1, game.pingTicks / 60);
  ctx.save();
  ctx.strokeStyle = `rgba(255,209,102,${0.85 * fade})`;
  ctx.lineWidth = 3;
  ctx.setLineDash([9, 7]);
  ctx.beginPath();
  ctx.moveTo(fromX, fromY);
  ctx.lineTo(toX, toY);
  ctx.stroke();
  ctx.setLineDash([]);
  const angle = Math.atan2(toY - fromY, toX - fromX);
  ctx.fillStyle = `rgba(255,209,102,${fade})`;
  ctx.beginPath();
  ctx.moveTo(fromX + Math.cos(angle) * cell * 0.85, fromY + Math.sin(angle) * cell * 0.85);
  ctx.lineTo(fromX + Math.cos(angle + 2.5) * cell * 0.45, fromY + Math.sin(angle + 2.5) * cell * 0.45);
  ctx.lineTo(fromX + Math.cos(angle - 2.5) * cell * 0.45, fromY + Math.sin(angle - 2.5) * cell * 0.45);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawPlayer(ctx, game) {
  const { cell, ox, oy } = layout(game.chart);
  const cx = ox + (game.player.px + 0.5) * cell;
  const cy = oy + (game.player.py + 0.5) * cell;
  const r = cell * 0.34;
  const bob = game.player.moving ? Math.sin(game.tick / 4) * 1.4 : 0;
  // Soft shadow, then the cartographer's teal coat and sand hat.
  ctx.fillStyle = 'rgba(7,24,42,0.3)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + r * 0.95, r * 0.8, r * 0.32, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1b7f79';
  ctx.strokeStyle = '#07182a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy + bob, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#e8d8ae';
  ctx.beginPath();
  ctx.ellipse(cx, cy - r * 0.42 + bob, r * 0.92, r * 0.34, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#c9b483';
  ctx.beginPath();
  ctx.arc(cx, cy - r * 0.55 + bob, r * 0.5, Math.PI, 0);
  ctx.fill();
  // Eyes look toward travel direction.
  const look = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] }[game.player.facing] || [0, 1];
  ctx.fillStyle = '#07182a';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(cx + side * r * 0.3 + look[0] * 2, cy + r * 0.12 + bob + look[1] * 2, Math.max(1.8, r * 0.11), 0, Math.PI * 2);
    ctx.fill();
  }
  // Held keys ride along as colored pips.
  game.heldKeys.forEach((color, i) => {
    ctx.fillStyle = COLOR_HEX[color];
    ctx.beginPath();
    ctx.arc(cx - r + i * r * 0.75, cy + r * 1.05, r * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  });
}

export function drawBoard(ctx, game) {
  drawFloor(ctx, game);
  drawPath(ctx, game);
  drawExit(ctx, game);
  for (const gem of game.chart.gems) drawGem(ctx, game, gem);
  for (const key of game.chart.keys) drawKey(ctx, game, key);
  for (const door of game.chart.doors) drawDoor(ctx, game, door);
  drawTide(ctx, game);
  drawWalls(ctx, game);
  drawPing(ctx, game);
  drawPlayer(ctx, game);
  // Chart frame and corner rivets.
  const { ox, oy, w, h } = layout(game.chart);
  ctx.strokeStyle = 'rgba(232,216,174,0.8)';
  ctx.lineWidth = 2;
  ctx.strokeRect(ox - 8, oy - 8, w + 16, h + 16);
  ctx.fillStyle = '#e8d8ae';
  for (const [rx, ry] of [[ox - 8, oy - 8], [ox + w + 8, oy - 8], [ox - 8, oy + h + 8], [ox + w + 8, oy + h + 8]]) {
    ctx.beginPath();
    ctx.arc(rx, ry, 3.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function drawMinimap(ctx, game) {
  const { chart } = game;
  const W = 208;
  const H = 150;
  ctx.fillStyle = '#081c30';
  ctx.fillRect(0, 0, W, H);
  const cell = Math.min((W - 12) / chart.cols, (H - 12) / chart.rows);
  const ox = (W - cell * chart.cols) / 2;
  const oy = (H - cell * chart.rows) / 2;
  for (let y = 0; y < chart.rows; y++) {
    for (let x = 0; x < chart.cols; x++) {
      const c = cellAt(chart, x, y);
      if (!c.explored) continue;
      const flooded = y >= chart.rows - game.tideRows;
      ctx.fillStyle = flooded ? '#1d6fb8' : '#e8d8ae';
      ctx.fillRect(ox + x * cell, oy + y * cell, cell - 0.6, cell - 0.6);
      if (c.door && !game.chart.doors.find((d) => d.x === x && d.y === y).open) {
        ctx.fillStyle = COLOR_HEX[c.door];
        ctx.fillRect(ox + x * cell + 1, oy + y * cell + 1, cell - 2.6, cell - 2.6);
      }
    }
  }
  // Exit beacon and player blip, always charted.
  ctx.fillStyle = '#2ec4b6';
  ctx.fillRect(ox + chart.exit.x * cell - 1, oy + chart.exit.y * cell - 1, cell + 1.4, cell + 1.4);
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.arc(ox + (game.player.px + 0.5) * cell, oy + (game.player.py + 0.5) * cell, Math.max(2.6, cell * 0.42), 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#07182a';
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

const el = (id) => document.getElementById(id);

export function updateHud(game) {
  const secs = Math.max(0, Math.ceil(game.timeLeft));
  el('s-time').textContent = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
  el('s-time').style.color = game.timeLeft < 15 ? '#ff8a8a' : '';
  el('s-steps').textContent = String(game.steps);
  el('s-keys').textContent = game.heldKeys.length ? game.heldKeys.join(' · ') : '—';
  el('s-gems').textContent = `${game.gemsTotal} / ${totalGems()}`;
  el('s-level').textContent = `${game.level + 1} / 7`;
  el('s-charted').textContent = `${game.chartedPct}%`;
  el('stamina-fill').style.width = `${Math.round(game.stamina)}%`;
  el('tide-fill').style.width = `${Math.round((game.tideRows / game.chart.rows) * 100)}%`;
  el('pings').textContent = String(game.pingsLeft);
  if (game.message) el('msg').textContent = game.message;
}
