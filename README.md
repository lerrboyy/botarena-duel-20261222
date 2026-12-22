# BotArena — a replayable duel arena for autonomous bots

[![make.fun competition](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![make.fun rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/lerrboyy/botarena-duel-20261222/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![make.fun reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/lerrboyy/botarena-duel-20261222/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

Two bot strategies bid blind on 30 delivery orders. The same order sequence is
then played again with the seats swapped. Same seed + same two bots always
produce exactly the same duel — orders, bids, scores and log hash — so a loss
can be replayed order by order and a bot version can be raced against its
predecessor on identical tasks.

## How to open

No build step, no network requests, no dependencies. Serve the `game/` folder
with any static file server and open it in desktop Chrome:

```sh
cd game
python3 -m http.server 8000
# then open http://localhost:8000/
```

(Chrome does not load ES modules from a double-clicked `file://` page, hence
the tiny local server.) Demo links compose each screen from the real engine,
for example `index.html?screen=replay&seed=20261222&step=49&a=taktik&b=marge`.

## The discipline: sealed-bid delivery orders

- A duel has exactly **30 delivery orders**. Each needs **1–5 capacity units**
  and pays at most a **ceiling of 8–28 points**.
- Each bot starts **each seating** with **24 capacity units**.
- On every order both bots see the order size, the ceiling and their own
  remaining capacity, then submit one hidden integer bid, or pass.
- A bid is valid only if it is **strictly above cost** (3 points per unit),
  **at or below the ceiling**, and the bot has **enough capacity** left.
- The **lowest valid bid wins**; on equal bids **Seat A** has fixed priority
  (labelled on every bot card).
- The winner spends the capacity and earns **bid − cost**.
- The sequence is played **twice with seats swapped** (fresh 24 capacity each
  seating). Higher combined score wins; equal totals are a draw.
- No valid bid: the order goes to **nobody**.

## Screens

1. **Arena** — pick bot X, bot Y and a seed; play, pause, step forward/back.
   Both bids reveal together, with capacity bars, running scores, a 2×30
   order timeline, and the seed + log hash in large type.
2. **Replay** — reopen any finished duel from its seed (or import an exported
   log) and step through every order with a plain sentence on why it was won
   or lost: lower bid, tie → Seat A priority, invalid bid, pass, no valid bid.
3. **Leaderboard** — round-robin of all six built-in bots, each pair in both
   seat orders over 8 fixed seeds: wins/draws/losses, league points
   (3 per win, 1 per draw), average score.
4. **Version comparison** — Taktik v1.0 vs v2.0 against the same three
   opponents on the same six seeds: score difference per opponent and the
   list of orders where the result changed.
5. **Developer** — the bot interface, how to add a bot, and JSON export/import
   of a full duel log with hash verification.

## The bot interface

A bot is a JavaScript object with one function. It receives only what a
bidder may see and returns an integer bid, or `null` to pass:

```js
const myBot = {
  id: 'my-bot', name: 'MyBot', version: '1.0',
  tagline: 'Bids one point over cost on small orders.',
  decideBotBid(state) {
    const { order, capacityLeft, ordersLeft } = state;
    if (order.units > capacityLeft) return null; // pass
    if (order.units > 3 && ordersLeft > 6) return null;
    const bid = order.cost + 1;                  // 3 pts per unit + 1
    return bid <= order.ceiling ? bid : null;    // null = pass
  },
};
```

`state` is `{ order, ordersLeft, capacityLeft, score, seat, history, rng }`.
Any randomness must come from `state.rng`, which the engine seeds from the
duel seed — that is what keeps every duel perfectly replayable (the built-in
**Zufall-fix** bot works this way).

## How to add a bot

1. Add your bot object to `game/src/reference-bots.js` with a unique `id`.
2. Add it to the `BUILT_IN_BOTS` list — it appears in the arena pickers and
   the leaderboard round-robin automatically.
3. Pick a seed, duel it against Marge and Taktik, export the log from the
   Replay screen, and keep the hash as your regression test: change the bot,
   re-run the seed, compare.

## Built-in bots

**Sprint** (cost + 2 on nearly everything), **Marge** (margin-first, passes
thin orders), **Taktik** (adapts to capacity vs orders left, endgame
spend-down), **Zufall-fix** (seeded pseudo-random), **Falke** (patient sniper
for high ceilings), **Tresor** (capacity guardian). Taktik v1.0 ships too, as
the baseline for the version-comparison screen.

## Duel logs

Export downloads the full log as JSON: seed, bots, both seatings, every bid,
winner, capacity and score, plus a short hash. Import recomputes the hash
**and** re-runs the duel from its seed; a tampered or truncated log is
rejected with the reason, never silently replayed.

## Layout

- `game/index.html` + `game/style.css` — the app shell
- `game/src/bot-interface.js` — the bot contract and bid validation
- `game/src/duel-engine.js` — seeded orders, both seatings, log + hash
- `game/src/reference-bots.js` — the six built-in bots (+ Taktik v1)
- `game/src/duel-log-export-import.js` — JSON log export/import with verify
- `game/src/arena-app.js` — the five screens
- `main.ts` — writes `game/`, `screenshots/` and `dossier.json` to `/output`

MIT licensed. Built for the make.fun bounty above.
