// Version comparison: bot X vs bot Y against the same opponents on the same seeds, order-level diff.
import { runSealedBidDuel } from './engine-sealed-bid-duel.js';

function changedOrders(logA, logB, focusId) {
  let changed = 0; let total = 0;
  logA.playings.forEach((playing, p) => {
    playing.entries.forEach((entry, i) => {
      total++;
      const other = logB.playings[p].entries[i];
      const winnerA = entry.winnerId === focusId.a;
      const winnerB = other.winnerId === focusId.b;
      if (winnerA !== winnerB) changed++;
    });
  });
  return { changed, total };
}

export function compareBotVersions(botX, botY, opponents, seeds) {
  const rows = opponents.map((opponent) => {
    let xScore = 0; let yScore = 0; let xWins = 0; let yWins = 0; let draws = 0;
    let changed = 0; let totalOrders = 0;
    for (const seed of seeds) {
      const logX = runSealedBidDuel(botX, opponent, seed);
      const logY = runSealedBidDuel(botY, opponent, seed);
      xScore += logX.totals.x; yScore += logY.totals.x;
      if (logX.result === 'x') xWins++; else if (logX.result === 'draw') draws++;
      if (logY.result === 'x') yWins++; else if (logY.result === 'draw') draws++;
      const diff = changedOrders(logX, logY, { a: botX.id, b: botY.id });
      changed += diff.changed; totalOrders += diff.total;
    }
    return { opponent, xScore, yScore, diff: yScore - xScore, xWins, yWins, draws, changedOrders: changed, totalOrders };
  });
  const totals = rows.reduce((acc, r) => ({
    xScore: acc.xScore + r.xScore, yScore: acc.yScore + r.yScore,
    diff: acc.diff + r.diff, changedOrders: acc.changedOrders + r.changedOrders,
  }), { xScore: 0, yScore: 0, diff: 0, changedOrders: 0 });
  return { botX, botY, seeds, rows, totals };
}
