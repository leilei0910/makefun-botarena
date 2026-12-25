// Built-in deterministic bots: Muse Prime (champion), Sprint, Marge, Taktik v1/v2, Zufall-fix, Sparsam.
import { createSeededRandom, orderCost } from './engine-sealed-bid-duel.js';
import { MUSE_PRIME_BOT } from './champion-muse-prime.js';

function clampBid(state, wanted) {
  const low = state.cost + 1;
  if (state.order.capacity > state.myCapacity || low > state.order.ceiling) return null;
  return Math.max(low, Math.min(state.order.ceiling, Math.round(wanted)));
}

export function sprintBidder() {
  return (state) => clampBid(state, state.cost + 1); // volume: cheapest valid bid, win many orders
}
export function margeBidder() {
  return (state) => clampBid(state, state.cost + state.order.capacity * 2.4); // margin first
}
export function taktikV1Bidder() {
  return (state) => {
    const scarcity = state.myCapacity / Math.max(1, state.ordersLeft);
    const late = state.ordersLeft <= 6;
    const margin = late ? 1 : scarcity > 1.4 ? 1.5 : scarcity > 0.8 ? 2.5 : 4;
    if (!late && state.order.ceiling - state.cost < 3 && scarcity < 0.8) return null;
    return clampBid(state, state.cost + margin);
  };
}
export function taktikV2Bidder() {
  return (state) => {
    const { order, ordersLeft, myCapacity, opponentCapacity, history, seat } = state;
    if (order.capacity > myCapacity) return null;
    // Learn the rival from this playing's revealed bids: how often they pass,
    // and the margin over cost they usually bid. Then bid just under them —
    // or charge a fat margin when they are absent or cannot take the order.
    const rival = history.map((h) => h.bids[1 - seat]);
    const rivalMargins = history
      .filter((h) => h.bids[1 - seat] !== null && h.bids[1 - seat] !== undefined)
      .map((h) => h.bids[1 - seat] - h.cost);
    const rivalPassRate = rival.length ? rival.filter((b) => b === null || b === undefined).length / rival.length : 0;
    const rivalTypical = rivalMargins.length
      ? rivalMargins.slice().sort((a, b) => a - b)[Math.floor(rivalMargins.length / 2)] : null;
    const capacityPerOrder = myCapacity / Math.max(1, ordersLeft);
    const rich = order.ceiling - state.cost;
    if (opponentCapacity < order.capacity || rivalPassRate > 0.45) {
      return clampBid(state, state.cost + Math.max(3, rich - 1)); // uncontested: take the ceiling
    }
    if (rivalTypical !== null && rivalTypical <= 1) {
      // Rival bids the minimum: match it only for rich orders or late, else save capacity.
      if (ordersLeft > 10 && rich < 5 && capacityPerOrder < 1.2) return null;
      return clampBid(state, state.cost + 1);
    }
    if (rivalTypical !== null) {
      if (ordersLeft > 8 && capacityPerOrder < 0.9 && rich < 7) return null; // pace capacity for richer orders
      return clampBid(state, state.cost + Math.max(1, Math.min(rivalTypical - 1, 6)));
    }
    return clampBid(state, state.cost + 2); // no read yet: probe
  };
}
export function zufallFixBidder(seed, seat, playing) {
  const random = createSeededRandom(`zufall:${seed}:${seat}:${playing}`);
  return (state) => {
    if (random() < 0.18) return null;
    const span = Math.max(1, state.order.ceiling - state.cost);
    return clampBid(state, state.cost + 1 + Math.floor(random() * span * 0.7));
  };
}
export function sparsamBidder() {
  return (state) => (state.order.ceiling - state.cost >= 6 ? clampBid(state, state.cost + 3) : null);
}

export const BUILT_IN_BOTS = [
  MUSE_PRIME_BOT,
  { id: 'sprint', name: 'Sprint', tagline: 'Lowest valid bid — wins on volume', color: '#ffb454', createBidder: sprintBidder },
  { id: 'marge', name: 'Marge', tagline: 'Fat margin or nothing', color: '#ff6b9d', createBidder: margeBidder },
  { id: 'taktik-v1', name: 'Taktik v1', tagline: 'Adapts margin to capacity & orders left', color: '#4cc9f0', createBidder: taktikV1Bidder },
  { id: 'taktik-v2', name: 'Taktik v2', tagline: 'Value density, rival capacity, late chase', color: '#4361ee', createBidder: taktikV2Bidder },
  { id: 'zufall-fix', name: 'Zufall-fix', tagline: 'Seeded random bids — same seed, same chaos', color: '#b388ff', createBidder: zufallFixBidder },
  { id: 'sparsam', name: 'Sparsam', tagline: 'Only rich orders, never overpays', color: '#80ed99', createBidder: sparsamBidder },
];

export function botById(id) { return BUILT_IN_BOTS.find((b) => b.id === id) || BUILT_IN_BOTS[0]; }
export { orderCost };
