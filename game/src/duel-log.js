// Duel log export and import: a full duel as JSON, and back.
// Export carries the seed, both bots, every order with both bids and the
// outcome, and the log hash. Import re-runs the duel from the seed and checks
// the hash, so a tampered or stale log is caught instead of replayed blindly.

import { runDuel } from './duel-engine.js';
import { botById } from './bots.js';

export function exportDuelLog(duel) {
  return JSON.stringify({
    format: 'botarena-duel-log/v1',
    seed: duel.seed, botA: duel.botA, botB: duel.botB,
    total: duel.total, winner: duel.winner, hash: duel.hash,
    passes: [duel.pass1, duel.pass2].map((pass) => ({
      score: pass.score, capacityLeft: pass.capacity,
      orders: pass.log.map((e) => ({
        index: e.index, size: e.size, ceiling: e.ceiling, cost: e.cost,
        bids: e.bids, winnerSeat: e.winner, profit: e.profit,
        capacityAfter: e.capacityAfter, scoreAfter: e.scoreAfter,
      })),
    })),
  }, null, 2);
}

// Parse an exported log, re-run it from its seed, and verify the hash matches.
// Returns { duel, verified } or throws with a readable reason.
export function importDuelLog(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('not valid JSON'); }
  if (data.format !== 'botarena-duel-log/v1') throw new Error('not a botarena-duel-log/v1 file');
  if (!Number.isInteger(data.seed)) throw new Error('log has no integer seed');
  const duel = runDuel(botById(data.botA), botById(data.botB), data.seed);
  return { duel, verified: duel.hash === data.hash, claimedHash: data.hash };
}

export function downloadDuelLog(duel) {
  const blob = new Blob([exportDuelLog(duel)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `botarena-duel-seed${duel.seed}-${duel.hash}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
