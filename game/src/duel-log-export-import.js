// Duel log export/import: JSON round-trip with hash verification for replay sharing.
import { hashDuelLog, runSealedBidDuel } from './engine-sealed-bid-duel.js';
import { botById } from './bots-built-in-strategies.js';

export function exportDuelLogToJson(log) {
  return JSON.stringify(log, null, 2);
}

export function importDuelLogFromJson(text) {
  const log = JSON.parse(text);
  if (log.format !== 'botarena-duel-log/v1') throw new Error('Not a botarena-duel-log/v1 document');
  const recomputed = hashDuelLog(log);
  if (recomputed !== log.hash) throw new Error(`Hash mismatch: log says ${log.hash}, recomputed ${recomputed}`);
  return log;
}

export function verifyDuelLogByReplaying(log) {
  const replayed = runSealedBidDuel(botById(log.bots.x), botById(log.bots.y), log.seed);
  return { matches: replayed.hash === log.hash, replayedHash: replayed.hash, logHash: log.hash };
}

export function downloadDuelLogJson(log) {
  const blob = new Blob([exportDuelLogToJson(log)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `botarena-duel-seed-${log.seed}-${log.hash.slice(0, 8)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
