// bot-interface.js — the contract every BotArena bot implements.
//
// A bot is a plain object:
//   { id, name, tagline, version, decideBotBid(state) }
// decideBotBid receives only what a bidder may see and returns one
// hidden integer bid, or null to pass. It never sees the rival's bid.
//
// state = {
//   order:        { index, units, ceiling, cost }  // cost = 3 * units
//   ordersLeft:   orders still to play in this seating, this one included
//   capacityLeft: this bot's remaining capacity units (starts at 24)
//   score:        this bot's score so far in this seating
//   seat:         'A' or 'B'  (Seat A wins equal bids — fixed priority)
//   history:      finished steps of this seating, oldest first
//   rng:          a seeded random function in [0, 1); the only randomness
//                 a bot may use, so a duel stays perfectly replayable
// }
//
// A bid counts only when it is strictly above cost, at or below the
// ceiling, and the bot still has enough capacity for the order.

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const TIE_PRIORITY_SEAT = 'A';

export function orderCost(units) {
  return COST_PER_UNIT * units;
}

// Judge one submitted bid. Returns { valid, reason } where reason is a
// short human sentence the replay screen shows verbatim.
export function validateBid(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) {
    return { valid: false, passed: true, reason: 'passed — no bid submitted' };
  }
  if (!Number.isInteger(bid)) {
    return { valid: false, passed: false, reason: `invalid — bid ${bid} is not an integer` };
  }
  if (order.units > capacityLeft) {
    return {
      valid: false, passed: false,
      reason: `invalid — needs ${order.units} capacity, only ${capacityLeft} left`,
    };
  }
  if (bid <= order.cost) {
    return {
      valid: false, passed: false,
      reason: `invalid — bid ${bid} is not above cost ${order.cost} (3 × ${order.units} units)`,
    };
  }
  if (bid > order.ceiling) {
    return {
      valid: false, passed: false,
      reason: `invalid — bid ${bid} is above the ceiling ${order.ceiling}`,
    };
  }
  return { valid: true, passed: false, reason: `valid — above cost ${order.cost}, within ceiling ${order.ceiling}` };
}

// The cheapest bid that can ever count on this order, or null when no
// valid bid exists at all (cost already meets the ceiling, or the bot
// cannot carry the order).
export function lowestValidBid(order, capacityLeft) {
  if (order.units > capacityLeft) return null;
  const bid = order.cost + 1;
  return bid <= order.ceiling ? bid : null;
}

export function describeBotInterface() {
  return [
    'const myBot = {',
    "  id: 'my-bot', name: 'MyBot', version: '1.0',",
    "  tagline: 'Bids one point over cost on small orders.',",
    '  decideBotBid(state) {',
    '    const { order, capacityLeft, ordersLeft } = state;',
    '    if (order.units > capacityLeft) return null; // pass',
    '    if (order.units > 3 && ordersLeft > 6) return null;',
    '    const bid = order.cost + 1;                  // 3 pts per unit + 1',
    '    return bid <= order.ceiling ? bid : null;    // null = pass',
    '  },',
    '};',
  ].join('\n');
}
