// Leaderboard: round-robin league, every pairing as a full duel (both seat orders), 3/1/0 points.
import { runSealedBidDuel } from './engine-sealed-bid-duel.js';

export function runRoundRobinLeague(bots, baseSeed, seedsPerPair = 3) {
  const table = new Map(bots.map((b) => [b.id, {
    bot: b, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreFor: 0, scoreAgainst: 0,
  }]));
  const matches = [];
  for (let i = 0; i < bots.length; i++) for (let j = i + 1; j < bots.length; j++) {
    for (let s = 0; s < seedsPerPair; s++) {
      const seed = `${baseSeed}-${s + 1}`;
      const log = runSealedBidDuel(bots[i], bots[j], seed); // duel itself swaps seats
      const a = table.get(bots[i].id); const b = table.get(bots[j].id);
      a.played++; b.played++;
      a.scoreFor += log.totals.x; a.scoreAgainst += log.totals.y;
      b.scoreFor += log.totals.y; b.scoreAgainst += log.totals.x;
      if (log.result === 'draw') { a.draws++; b.draws++; a.points++; b.points++; }
      else if (log.result === 'x') { a.wins++; b.losses++; a.points += 3; }
      else { b.wins++; a.losses++; b.points += 3; }
      matches.push({ x: bots[i].id, y: bots[j].id, seed, totals: log.totals, result: log.result, hash: log.hash });
    }
  }
  const rows = [...table.values()].map((r) => ({
    ...r, avgScore: r.played ? r.scoreFor / r.played : 0, diff: r.scoreFor - r.scoreAgainst,
  })).sort((p, q) => q.points - p.points || q.diff - p.diff || q.avgScore - p.avgScore);
  return { rows, matches };
}
