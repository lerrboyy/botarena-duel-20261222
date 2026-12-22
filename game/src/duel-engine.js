// duel-engine.js — the deterministic heart of BotArena.
//
// One seed fixes the 30 delivery orders. The same sequence is played
// twice with the seats swapped; each seating starts fresh on 24
// capacity. Lowest valid bid wins an order, equal bids go to Seat A
// (fixed priority), the winner spends the capacity and earns
// bid minus cost (3 points per unit). No valid bid: nobody wins.
// Same seed + same two bots always produce the identical duel log.

import {
  ORDERS_PER_DUEL, START_CAPACITY, orderCost, validateBid,
} from './bot-interface.js';

// --- seeded randomness, written from scratch ---------------------------

export function hashSeedText(text) {
  let h = 0x811c9dc5;
  const s = String(text);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function makeSeededRng(seedText) {
  let a = hashSeedText(seedText) || 0x9e3779b9;
  return function nextRandom() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- the order sequence -------------------------------------------------

export function ordersForSeed(seed) {
  const rng = makeSeededRng(`botarena/orders/${seed}`);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    const units = 1 + Math.floor(rng() * 5);        // 1..5 capacity units
    const ceiling = 8 + Math.floor(rng() * 21);     // 8..28 points
    orders.push({ index: i + 1, units, ceiling, cost: orderCost(units) });
  }
  return orders;
}

// --- one seating: 30 orders, Seat A vs Seat B ---------------------------

function playSeating(orders, botSeatA, botSeatB, seed, seatingNumber) {
  const sides = [
    { seat: 'A', bot: botSeatA, capacityLeft: START_CAPACITY, score: 0, won: 0 },
    { seat: 'B', bot: botSeatB, capacityLeft: START_CAPACITY, score: 0, won: 0 },
  ];
  // Each bot gets its own seeded stream, so a random bot replays exactly.
  for (const side of sides) {
    side.rng = makeSeededRng(
      `botarena/bot/${seed}/${seatingNumber}/${side.bot.id}@${side.bot.version}/${side.seat}`,
    );
  }
  const steps = [];
  for (const order of orders) {
    const bids = sides.map((side) => {
      const state = {
        order,
        ordersLeft: ORDERS_PER_DUEL - order.index + 1,
        capacityLeft: side.capacityLeft,
        score: side.score,
        seat: side.seat,
        history: steps.slice(),
        rng: side.rng,
      };
      let bid = null;
      try { bid = side.bot.decideBotBid(state); } catch { bid = null; }
      const verdict = validateBid(bid, order, side.capacityLeft);
      return {
        seat: side.seat, botId: side.bot.id, bid: bid ?? null,
        valid: verdict.valid, passed: verdict.passed, reason: verdict.reason,
      };
    });
    const [a, b] = bids;
    let winnerSeat = null;
    let decidedBy = 'no-valid-bid';
    if (a.valid && b.valid) {
      if (a.bid < b.bid) { winnerSeat = 'A'; decidedBy = 'lower-bid'; }
      else if (b.bid < a.bid) { winnerSeat = 'B'; decidedBy = 'lower-bid'; }
      else { winnerSeat = 'A'; decidedBy = 'tie-seat-a-priority'; }
    } else if (a.valid) { winnerSeat = 'A'; decidedBy = 'only-valid-bid'; }
    else if (b.valid) { winnerSeat = 'B'; decidedBy = 'only-valid-bid'; }

    let earned = 0;
    if (winnerSeat) {
      const winner = sides[winnerSeat === 'A' ? 0 : 1];
      const winningBid = winnerSeat === 'A' ? a.bid : b.bid;
      earned = winningBid - order.cost;
      winner.capacityLeft -= order.units;
      winner.score += earned;
      winner.won += 1;
    }
    steps.push({
      order: order.index, units: order.units, ceiling: order.ceiling,
      cost: order.cost, bids, winnerSeat, decidedBy, earned,
      capacityAfter: { A: sides[0].capacityLeft, B: sides[1].capacityLeft },
      scoreAfter: { A: sides[0].score, B: sides[1].score },
    });
  }
  return {
    seating: seatingNumber,
    seatA: botSeatA.id, seatB: botSeatB.id,
    steps,
    score: { A: sides[0].score, B: sides[1].score },
    capacityLeft: { A: sides[0].capacityLeft, B: sides[1].capacityLeft },
    ordersWon: { A: sides[0].won, B: sides[1].won },
  };
}

// --- a full duel: sequence played twice, seats swapped ------------------

export function runDuel(seed, botX, botY) {
  const orders = ordersForSeed(seed);
  const first = playSeating(orders, botX, botY, seed, 1);
  const second = playSeating(orders, botY, botX, seed, 2);
  const totals = {
    [botX.id]: first.score.A + second.score.B,
    [botY.id]: first.score.B + second.score.A,
  };
  const result = totals[botX.id] === totals[botY.id]
    ? 'draw'
    : (totals[botX.id] > totals[botY.id] ? botX.id : botY.id);
  const log = {
    schema: 'botarena/duel-log/v1',
    seed: String(seed),
    rules: {
      orders: ORDERS_PER_DUEL, startCapacity: START_CAPACITY,
      costPerUnit: 3, tiePrioritySeat: 'A',
    },
    bots: [botX, botY].map((bot) => ({
      id: bot.id, name: bot.name, version: bot.version,
    })),
    orders,
    seatings: [first, second],
    totals,
    result,
  };
  log.hash = hashDuelLog(log);
  return log;
}

// Canonical JSON: object keys sorted at every depth, so the hash never
// depends on key insertion order.
export function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const keys = Object.keys(value).filter((k) => k !== 'hash').sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
}

// Short fingerprint of the whole log (two FNV-1a passes, 12 hex chars).
export function hashDuelLog(log) {
  const text = canonicalJson(log);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b);
  }
  const part = (h) => (h >>> 0).toString(16).padStart(8, '0');
  return (part(h1) + part(h2)).slice(0, 12);
}

// One plain sentence on why a step ended the way it did — the replay
// screen shows this under every order.
export function explainStep(step, nameOfSeat) {
  const [a, b] = step.bids;
  const nameA = nameOfSeat('A');
  const nameB = nameOfSeat('B');
  if (step.decidedBy === 'no-valid-bid') {
    return `Nobody wins order ${step.order}: ${nameA} ${a.reason}; ${nameB} ${b.reason}.`;
  }
  const winnerName = nameOfSeat(step.winnerSeat);
  const loser = step.winnerSeat === 'A' ? b : a;
  const loserName = step.winnerSeat === 'A' ? nameB : nameA;
  const winBid = step.winnerSeat === 'A' ? a.bid : b.bid;
  if (step.decidedBy === 'tie-seat-a-priority') {
    return `Equal bids at ${winBid} — fixed Seat A priority gives order ${step.order} `
      + `to ${winnerName}, who earns ${winBid} − ${step.cost} = ${step.earned} pts.`;
  }
  if (step.decidedBy === 'only-valid-bid') {
    return `${winnerName} takes order ${step.order} with the only valid bid (${winBid}); `
      + `${loserName} ${loser.reason}. Earns ${step.earned} pts.`;
  }
  return `${winnerName} underbids ${loserName} ${winBid} to ${loser.bid} on order ${step.order} `
    + `and earns ${winBid} − ${step.cost} = ${step.earned} pts.`;
}
