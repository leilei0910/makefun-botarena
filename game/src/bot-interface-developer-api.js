// Developer bot interface: defineBot(name, bidFunction) — bidFunction(visibleState) returns a bid or null to pass.
import { validateBid } from './engine-sealed-bid-duel.js';

export function defineBot({ id, name, tagline, color, bid }) {
  if (typeof bid !== 'function') throw new Error('defineBot needs a bid(state) function');
  return {
    id: id || name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    name, tagline: tagline || 'Custom bot', color: color || '#ffd166',
    createBidder: () => (state) => bid(state),
  };
}

// visibleState = { seat, order:{index,capacity,ceiling}, cost, ordersLeft,
//   myCapacity, opponentCapacity, myScore, opponentScore, history, rules }
// Return an integer bid with cost < bid <= ceiling and order.capacity <= myCapacity, or null to pass.
export const EXAMPLE_CUSTOM_BOT_SOURCE = `defineBot({
  name: 'MyBot',
  bid(state) {
    const { order, cost, ordersLeft, myCapacity } = state;
    if (order.capacity > myCapacity) return null;      // pass
    if (ordersLeft > 10 && order.ceiling - cost < 4) return null;
    return cost + 2;                                     // sealed bid
  },
});`;

export function checkCustomBid(bid, state) {
  return validateBid(bid, state.order, state.myCapacity);
}
