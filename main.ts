// BotArena entrypoint (Node 22, standard library only).
//
// The playable arena lives in game/ as plain static files. Running this
// program stages that folder plus screenshots/ into the output directory
// (MAKEFUN_OUTPUT_DIR locally, /output in the grader) and then asks the
// vendored make.fun library to summarise the staged tree as dossier.json,
// which is what the judges read alongside the screenshots.
//
// Local smoke test:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Play it in a browser instead with: node serve.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const entryDir = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

// Caps mirror this competition's gate: dossier text budget, at most four
// screenshots of 256 KiB each, and the game tree size limits.
const gateCaps: DossierCaps = {
  screenshots: { max_bytes: 262144, max: 4 },
  game_path_max_bytes: 1000,
  game_max_bytes: 50331648,
  text_max_bytes: 163840,
  game_max_files: 993,
};

function stageFolder(name: string): void {
  const from = join(entryDir, name);
  if (!existsSync(from)) return;
  cpSync(from, join(outputDir, name), { recursive: true });
}

mkdirSync(outputDir, { recursive: true });
stageFolder('game');
mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
stageFolder('screenshots');

try {
  const dossier = buildDossier(outputDir, gateCaps);
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  console.log(`BotArena dossier written to ${join(outputDir, 'dossier.json')}`);
} catch (error) {
  if (error instanceof DossierError) {
    console.error(`BotArena dossier refused: ${error.message}`);
    process.exitCode = 1;
  } else {
    throw error;
  }
}
