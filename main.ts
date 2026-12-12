// Tideglass Cartographer — entry program for the make.fun maze bounty
// (best-maze-game-20261212-1200). Copies the static game and its
// screenshots into the output directory, then writes dossier.json with
// the vendored buildDossier so the handed-in dossier matches byte for
// byte what the scorer rebuilds from game/ and screenshots/.
import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

const gameSrc = join(here, 'game');
const shotsSrc = join(here, 'screenshots');
if (!existsSync(join(gameSrc, 'index.html'))) {
  throw new Error('game/index.html is missing: the entry has no page to hand in');
}
if (!existsSync(shotsSrc)) {
  throw new Error('screenshots/ is missing: the entry needs 3 or 4 renders');
}

mkdirSync(outDir, { recursive: true });
cpSync(gameSrc, join(outDir, 'game'), { recursive: true });
cpSync(shotsSrc, join(outDir, 'screenshots'), { recursive: true });

// The gate accepts 3 or 4 screenshots; fail loudly here instead of
// handing in a dossier the scorer would reject for the wrong count.
const shotCount = readdirSync(shotsSrc).filter((name) => /\.(png|jpe?g)$/i.test(name)).length;
if (shotCount < 3 || shotCount > 4) {
  throw new Error(`screenshots/ must hold 3 or 4 PNG/JPEG renders, found ${shotCount}`);
}

// Caps mirror the bounty gate: 160 KiB of dossier text, at most 4
// screenshots of 256 KiB each, the game tree inside the output budget.
const dossier = buildDossier(outDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});
writeFileSync(join(outDir, 'dossier.json'), dossier);
console.log(`tideglass-cartographer: game, screenshots and dossier.json (${dossier.length} bytes) written to ${outDir}`);
