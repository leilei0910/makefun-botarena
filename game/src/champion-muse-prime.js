// Muse Prime — the champion bot. Three ideas, all computed from the visible state:
//  1. Opponent model: learn the rival's margin-per-capacity and pass rate from revealed bids.
//  2. Capacity shadow price: a unit of capacity is worth lambda points in future orders,
//     so thin orders are refused while capacity is scarce and dumped in the endgame.
//  3. Bid shading by expected value: every legal bid is scored by
//     P(win) x (profit + denied rival profit - shadow cost of the capacity spent),
//     and the best bid is played only if it beats passing.
import { runSealedBidDuel } from './engine-sealed-bid-duel.js';

export const MUSE_PRIME_PARAMS = {
  lambdaScale: 3.0,      // capacity shadow price scale
  endgameOrders: 5,      // shadow price fades to zero over the last orders
  priorPassRate: 0.3,    // before any rival bid is revealed
  priorMarginPerCap: 1.2,
  sigma: 0.9,            // rival-bid uncertainty (logistic scale)
  passScale: 1.1,
  denyWeight: 0.2,       // value of denying the rival their profit
  rivalCapacityValue: 0.5, // winning keeps the rival's capacity alive — that costs us
  evThreshold: -0.7,     // bid if best EV beats this (passing = 0, presence has value)
  passRateCap: 0.57,     // never look absent: adaptive rivals raise prices vs a passer
};

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

export function capacityShadowPrice(state, params = MUSE_PRIME_PARAMS) {
  const capPerOrder = state.myCapacity / Math.max(1, state.ordersLeft);
  let lambda = params.lambdaScale * Math.max(0, 1.6 - capPerOrder);
  if (state.ordersLeft <= params.endgameOrders) {
    lambda *= Math.max(0, (state.ordersLeft - 1) / params.endgameOrders);
  }
  return lambda;
}

export function modelOpponent(state, params = MUSE_PRIME_PARAMS) {
  const rivalSeat = 1 - state.seat;
  const seen = state.history.map((h) => ({ bid: h.bids[rivalSeat], capacity: h.capacity, cost: h.cost }));
  const marginsPerCap = seen.filter((r) => r.bid !== null && r.bid !== undefined)
    .map((r) => (r.bid - r.cost) / r.capacity);
  const passRate = seen.length
    ? seen.filter((r) => r.bid === null || r.bid === undefined).length / seen.length
    : params.priorPassRate;
  const marginPerCap = marginsPerCap.length ? median(marginsPerCap) : params.priorMarginPerCap;
  const predictedMargin = Math.max(1, marginPerCap * state.order.capacity);
  return {
    samples: seen.length,
    passRate,
    marginPerCap,
    predictedRivalBid: state.cost + predictedMargin,
    predictedRivalProfit: predictedMargin,
    rivalCannotBid: state.opponentCapacity < state.order.capacity,
  };
}

export function explainMusePrimeDecision(state, params = MUSE_PRIME_PARAMS) {
  const { order, ordersLeft, myCapacity, history, seat } = state;
  const capacity = order.capacity;
  const cost = state.cost;
  const rich = order.ceiling - cost;
  const lambda = capacityShadowPrice(state, params);
  const model = modelOpponent(state, params);
  const base = {
    bid: null, lambda, ordersLeft, myCapacity,
    predictedRivalBid: Math.round(model.predictedRivalBid * 10) / 10,
    rivalPassRate: Math.round(model.passRate * 100),
    rivalSamples: model.samples,
    evBestBid: null, evPass: 0, winChance: null, reason: '',
  };
  if (capacity > myCapacity) return { ...base, reason: `Pass — order needs ${capacity} capacity, only ${myCapacity} left.` };
  if (rich < 1) return { ...base, reason: `Pass — ceiling ${order.ceiling} does not cover cost ${cost}.` };

  const pPass = model.rivalCannotBid ? 1
    : Math.min(0.95, Math.max(0.02, model.passRate * params.passScale));
  let bestBid = null; let bestEV = params.evThreshold; let bestWinChance = 0;
  for (let bid = cost + 1; bid <= order.ceiling; bid++) {
    // P(rival bids above us) under a logistic rival-bid distribution centred on the model.
    const pBeat = 1 / (1 + Math.exp(-(model.predictedRivalBid - bid) / params.sigma));
    const pWin = pPass + (1 - pPass) * pBeat;
    const ev = pWin * ((bid - cost) + params.denyWeight * model.predictedRivalProfit
      - lambda * capacity - (model.rivalCannotBid ? 0 : params.rivalCapacityValue * capacity));
    if (ev > bestEV) { bestEV = ev; bestBid = bid; bestWinChance = pWin; }
  }

  if (bestBid === null && history.length >= 6) {
    const myPassRate = history.filter((h) => h.bids[seat] === null || h.bids[seat] === undefined).length / history.length;
    if (myPassRate > params.passRateCap && rich >= 2) {
      return {
        ...base, bid: cost + 1, evBestBid: Math.round(bestEV * 10) / 10,
        reason: `Presence bid ${cost + 1} — passing ${(myPassRate * 100).toFixed(0)}% teaches adaptive rivals to raise prices; a cheap bid keeps them honest.`,
      };
    }
  }
  if (bestBid === null) {
    return {
      ...base, evBestBid: Math.round(bestEV * 10) / 10,
      reason: `Pass — best bid EV ${bestEV.toFixed(1)} vs pass 0. Capacity shadow price λ=${lambda.toFixed(2)}/unit: ${capacity} units are worth ${(lambda * capacity).toFixed(1)} pts in future orders, more than this order pays.`,
    };
  }
  const why = model.rivalCannotBid
    ? `rival cannot take it (${state.opponentCapacity} capacity left) — charge the ceiling`
    : `shade just under the predicted rival bid ${base.predictedRivalBid}`;
  return {
    ...base, bid: bestBid, evBestBid: Math.round(bestEV * 10) / 10,
    winChance: Math.round(bestWinChance * 100),
    reason: `Bid ${bestBid} — ${why}. EV ${bestEV.toFixed(1)} vs pass 0, win chance ${Math.round(bestWinChance * 100)}%, λ=${lambda.toFixed(2)}/unit.`,
  };
}

export function musePrimeBidder() {
  return (state) => explainMusePrimeDecision(state).bid;
}

export const MUSE_PRIME_BOT = {
  id: 'muse-prime',
  name: 'Muse Prime',
  tagline: 'Champion — models rivals, prices capacity, shades bids',
  color: '#ffd700',
  createBidder: musePrimeBidder,
};

// Honest benchmark: Muse Prime vs each opponent over N seeds, both seat orders per duel.
export function benchmarkMusePrime(opponents, seedCount = 100, seedPrefix = 'bench') {
  return opponents.filter((o) => o.id !== MUSE_PRIME_BOT.id).map((opponent) => {
    let wins = 0; let draws = 0; let diff = 0; let mine = 0; let theirs = 0;
    for (let i = 0; i < seedCount; i++) {
      const log = runSealedBidDuel(MUSE_PRIME_BOT, opponent, `${seedPrefix}-${i}`);
      diff += log.totals.x - log.totals.y; mine += log.totals.x; theirs += log.totals.y;
      if (log.result === 'x') wins++; else if (log.result === 'draw') draws++;
    }
    return {
      opponent, seeds: seedCount, wins, draws,
      winRate: wins / seedCount, avgDiff: diff / seedCount,
      avgMine: mine / seedCount, avgTheirs: theirs / seedCount,
    };
  });
}
