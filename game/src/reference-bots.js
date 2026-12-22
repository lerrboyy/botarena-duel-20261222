// reference-bots.js — six deterministic built-in bots, plus the older
// Taktik v1 that the version-comparison screen races against v2.
// Every bot is a pure function of the visible state (and the seeded
// rng in that state), so any duel replays bit for bit.

import { lowestValidBid } from './bot-interface.js';

function clampBid(wanted, state) {
  const floor = lowestValidBid(state.order, state.capacityLeft);
  if (floor === null) return null;
  // Never bid past the ceiling: take the ceiling itself when the
  // target margin does not fit, as long as it still beats cost.
  return Math.min(state.order.ceiling, Math.max(floor, Math.round(wanted)));
}

// Sprint: bids two points over cost on almost everything it can carry.
// Wins volume early, then runs dry — the classic capacity trap.
export const sprintBot = {
  id: 'sprint', name: 'Sprint', version: '1.0',
  tagline: 'Bids cost + 2 on nearly every order. Volume first, capacity be damned.',
  decideBotBid(state) {
    const { order, ordersLeft } = state;
    // Even Sprint skips a bulky order with almost no headroom early:
    // five units for one point starves the rest of the seating.
    if (order.units >= 5 && order.ceiling - order.cost <= 2 && ordersLeft > 8) return null;
    return clampBid(order.cost + 2, state);
  },
};

// Marge: only plays when the margin per unit is worth the capacity,
// and prices that margin in instead of racing to the floor.
export const margeBot = {
  id: 'marge', name: 'Marge', version: '1.0',
  tagline: 'Margin first: passes thin orders, charges a point per unit plus one.',
  decideBotBid(state) {
    const { order } = state;
    const headroom = order.ceiling - order.cost;
    if (headroom < order.units * 2 + 2) return null; // only rich orders are worth the capacity
    return clampBid(order.cost + order.units + 1, state);
  },
};

// Taktik v2: reads the clock. Rations capacity while orders are
// plentiful, then spends down hard in the endgame so no unit is wasted.
export const taktikBot = {
  id: 'taktik', name: 'Taktik', version: '2.0',
  tagline: 'Adapts to capacity vs orders left; endgame spend-down, nothing wasted.',
  decideBotBid(state) {
    const { order, capacityLeft, ordersLeft } = state;
    if (order.units > capacityLeft) return null;
    const headroom = order.ceiling - order.cost;
    if (headroom < 1) return null;
    // Capacity pressure: units we could still spend per remaining order.
    const pressure = capacityLeft / Math.max(1, ordersLeft);
    if (ordersLeft <= 6) {
      // Endgame: leftover capacity is worthless, win at any margin.
      return clampBid(order.cost + 1, state);
    }
    if (pressure < 0.55) {
      // Capacity is scarce: only rich orders, and charge for them.
      if (headroom < order.units * 2) return null;
      return clampBid(order.cost + order.units + 1, state);
    }
    if (headroom >= order.units * 2) {
      // Rich order: capacity is the scarce asset, so price it up —
      // but stay a point under a margin bidder's per-unit charge.
      return clampBid(order.cost + order.units + 1, state);
    }
    if (pressure > 1.15) {
      // Capacity is plentiful: grab volume cheaply.
      return clampBid(order.cost + 1, state);
    }
    // Balanced: one point of margin per unit, capped by the ceiling.
    return clampBid(order.cost + order.units, state);
  },
};

// Taktik v1: last season's build. A flat cost+2 on everything, blind
// to the clock — the comparison screen shows what v2 fixed.
export const taktikV1Bot = {
  id: 'taktik', name: 'Taktik', version: '1.0',
  tagline: 'Flat cost + 2 on every order, whatever the clock says.',
  decideBotBid(state) {
    const { order, capacityLeft } = state;
    if (order.units >= 4 && capacityLeft < 10) return null;
    return clampBid(order.cost + 2, state);
  },
};

// Zufall-fix: seeded pseudo-random bids inside the valid range.
// "Fix" because the seed fixes every throw — chaos you can replay.
export const zufallFixBot = {
  id: 'zufall-fix', name: 'Zufall-fix', version: '1.0',
  tagline: 'Seeded random bids in the valid range. Unpredictable, perfectly replayable.',
  decideBotBid(state) {
    const floor = lowestValidBid(state.order, state.capacityLeft);
    if (floor === null) return null;
    if (state.rng() < 0.15) return null; // sometimes just watches
    const span = state.order.ceiling - floor;
    const roll = state.rng();
    return floor + Math.floor(roll * roll * (span + 1));
  },
};

// Falke (the falcon): a patient sniper. Ignores ordinary orders and
// strikes only where the ceiling leaves real money on the table.
export const falkeBot = {
  id: 'falke', name: 'Falke', version: '1.0',
  tagline: 'Patient sniper: waits for high ceilings, charges per unit.',
  decideBotBid(state) {
    const { order, ordersLeft } = state;
    const headroom = order.ceiling - order.cost;
    const richEnough = headroom >= 8 || order.ceiling >= 23;
    if (!richEnough && ordersLeft > 5) return null;
    return clampBid(order.cost + order.units, state);
  },
};

// Tresor (the vault): rations every unit. Small orders only while the
// seating is young, so it is still bidding when rivals run dry.
export const tresorBot = {
  id: 'tresor', name: 'Tresor', version: '1.0',
  tagline: 'Capacity guardian: rations units early, still bidding at order 30.',
  decideBotBid(state) {
    const { order, capacityLeft, ordersLeft } = state;
    if (order.units > capacityLeft) return null;
    if (ordersLeft > 10 && order.units > 3) return null;      // no big early loads
    if (ordersLeft > 6 && capacityLeft - order.units < 6) return null; // keep a reserve
    const margin = ordersLeft <= 6 ? 1 : order.units;
    return clampBid(order.cost + margin, state);
  },
};

export const BUILT_IN_BOTS = [
  sprintBot, margeBot, taktikBot, zufallFixBot, falkeBot, tresorBot,
];

export function botById(id) {
  if (id === 'taktik-v1') return taktikV1Bot;
  return BUILT_IN_BOTS.find((bot) => bot.id === id) || sprintBot;
}
