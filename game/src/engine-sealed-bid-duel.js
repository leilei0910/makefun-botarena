// Sealed-bid duel engine: deterministic orders, bid validation, seat-swap replay, log hashing.
export const DUEL_RULES = {
  ordersPerDuel: 30,
  startCapacity: 24,
  costPerUnit: 3,
  minOrderCapacity: 1,
  maxOrderCapacity: 5,
  minCeiling: 8,
  maxCeiling: 28,
  tiePrioritySeat: 0, // fixed: the bot in seat A wins equal valid bids
};

export function hashSeedString(text) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function createSeededRandom(seedText) {
  let state = hashSeedString(String(seedText)) || 1;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateOrderSequence(seed) {
  const random = createSeededRandom(`orders:${seed}`);
  const orders = [];
  for (let i = 0; i < DUEL_RULES.ordersPerDuel; i++) {
    orders.push({
      index: i + 1,
      capacity: DUEL_RULES.minOrderCapacity + Math.floor(random() * 5),
      ceiling: DUEL_RULES.minCeiling + Math.floor(random() * 21),
    });
  }
  return orders;
}

export function orderCost(order) { return order.capacity * DUEL_RULES.costPerUnit; }

export function validateBid(bid, order, capacityLeft) {
  if (bid === null || bid === undefined || bid === 'pass') return { valid: false, pass: true, reason: 'pass' };
  if (!Number.isInteger(bid)) return { valid: false, pass: false, reason: 'not an integer' };
  if (bid <= orderCost(order)) return { valid: false, pass: false, reason: `bid must exceed cost ${orderCost(order)}` };
  if (bid > order.ceiling) return { valid: false, pass: false, reason: `bid exceeds ceiling ${order.ceiling}` };
  if (order.capacity > capacityLeft) return { valid: false, pass: false, reason: 'not enough capacity' };
  return { valid: true, pass: false, reason: 'valid' };
}

function visibleStateForBot(seat, order, ordersLeft, capacities, scores, history) {
  return {
    seat, order: { ...order }, cost: orderCost(order), ordersLeft,
    myCapacity: capacities[seat], opponentCapacity: capacities[1 - seat],
    myScore: scores[seat], opponentScore: scores[1 - seat],
    history: history.map((h) => ({ ...h })),
    rules: { ...DUEL_RULES },
  };
}

export function playOneSeatOrder(botSeatA, botSeatB, orders, seed, playingLabel) {
  const bots = [botSeatA, botSeatB];
  const bidders = bots.map((bot, seat) => bot.createBidder(seed, seat, playingLabel));
  const capacities = [DUEL_RULES.startCapacity, DUEL_RULES.startCapacity];
  const scores = [0, 0];
  const entries = [];
  orders.forEach((order, i) => {
    const rawBids = bidders.map((bidFn, seat) => {
      try { return bidFn(visibleStateForBot(seat, order, orders.length - i, capacities, scores, entries)); }
      catch { return null; }
    });
    const checks = rawBids.map((bid, seat) => validateBid(bid, order, capacities[seat]));
    let winnerSeat = null; let reason;
    const validSeats = [0, 1].filter((s) => checks[s].valid);
    if (validSeats.length === 0) reason = 'No valid bid — order goes to nobody.';
    else if (validSeats.length === 1) { winnerSeat = validSeats[0]; reason = `Only ${bots[winnerSeat].name} bid validly.`; }
    else if (rawBids[0] === rawBids[1]) { winnerSeat = DUEL_RULES.tiePrioritySeat; reason = `Equal bids ${rawBids[0]} — seat A priority decides.`; }
    else { winnerSeat = rawBids[0] < rawBids[1] ? 0 : 1; reason = `${bots[winnerSeat].name} underbid ${rawBids[1 - winnerSeat]} with ${rawBids[winnerSeat]}.`; }
    let profit = 0;
    if (winnerSeat !== null) {
      profit = rawBids[winnerSeat] - orderCost(order);
      capacities[winnerSeat] -= order.capacity;
      scores[winnerSeat] += profit;
    }
    entries.push({
      playing: playingLabel, index: order.index, capacity: order.capacity, ceiling: order.ceiling,
      cost: orderCost(order), bids: rawBids.map((b) => (b === undefined ? null : b)),
      bidNotes: checks.map((c) => c.reason), winnerSeat,
      winnerId: winnerSeat === null ? null : bots[winnerSeat].id, profit, reason,
      capacitiesAfter: [...capacities], scoresAfter: [...scores],
    });
  });
  return { playing: playingLabel, seatBotIds: bots.map((b) => b.id), entries, scores, capacitiesLeft: capacities };
}

export function runSealedBidDuel(botX, botY, seed) {
  const orders = generateOrderSequence(seed);
  const first = playOneSeatOrder(botX, botY, orders, seed, 'X in seat A');
  const second = playOneSeatOrder(botY, botX, orders, seed, 'Y in seat A (seats swapped)');
  const totalX = first.scores[0] + second.scores[1];
  const totalY = first.scores[1] + second.scores[0];
  const log = {
    format: 'botarena-duel-log/v1', seed: String(seed),
    bots: { x: botX.id, y: botY.id }, orders,
    playings: [first, second], totals: { x: totalX, y: totalY },
    result: totalX === totalY ? 'draw' : totalX > totalY ? 'x' : 'y',
  };
  log.hash = hashDuelLog(log);
  return log;
}

export function hashDuelLog(log) {
  const { hash, ...rest } = log;
  const text = JSON.stringify(rest);
  let h1 = 0xdeadbeef; let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}
