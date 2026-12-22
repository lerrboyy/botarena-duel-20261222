// arena-app.js — every BotArena screen, all driven by the duel engine.
// Arena (live duel), Replay (why each order was won or lost),
// Leaderboard (round-robin), Version comparison (v1 vs v2 on identical
// seeds), Developer (bot interface + duel-log export/import).
// Demo links: ?screen=arena|replay|leaderboard|compare|developer
//             &seed=20261222&step=14&a=taktik&b=marge

import { runDuel, explainStep } from './duel-engine.js';
import { BUILT_IN_BOTS, botById, taktikBot, taktikV1Bot } from './reference-bots.js';
import { describeBotInterface } from './bot-interface.js';
import { downloadDuelLog, importDuelLogJson } from './duel-log-export-import.js';

const LEADERBOARD_SEEDS = ['20261222', 'alpha', 'bravo', 'charlie', 'delta', 'echo', 'foxtrot', 'golf'];
const COMPARE_SEEDS = ['20261222', 'alpha', 'bravo', 'charlie', 'delta', 'echo'];
const COMPARE_OPPONENTS = ['sprint', 'marge', 'falke'];

const params = new URLSearchParams(location.search);
const state = {
  screen: params.get('screen') || 'arena',
  botXId: params.get('a') || 'taktik',
  botYId: params.get('b') || 'marge',
  seed: params.get('seed') || '20261222',
  revealed: clampStep(Number(params.get('step') || 14)),
  playing: false,
  timer: null,
  importedLog: null,
  notice: null,
};
let duel = computeDuel();

function clampStep(n) {
  return Number.isFinite(n) ? Math.max(0, Math.min(60, Math.round(n))) : 0;
}
function computeDuel() {
  return runDuel(state.seed, botById(state.botXId), botById(state.botYId));
}
function activeLog() {
  return state.screen === 'replay' && state.importedLog ? state.importedLog : duel;
}
function esc(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

// Which bot sits where at a given revealed-step count, and what the
// running totals are. Colour follows the bot (X cyan, Y amber); the
// seat letter flips between seatings.
function viewAt(log, revealed) {
  const seatingIdx = revealed > 30 ? 1 : 0;
  const stepIdx = revealed === 0 ? 0 : (revealed - 1) % 30;
  const seating = log.seatings[seatingIdx];
  const step = seating.steps[stepIdx];
  const botX = log.bots[0];
  const botY = log.bots[1];
  const seatOfX = seatingIdx === 0 ? 'A' : 'B';
  const totals = { [botX.id]: 0, [botY.id]: 0 };
  log.seatings.forEach((s, si) => {
    s.steps.forEach((st, i) => {
      if (si * 30 + i < revealed && st.winnerSeat) {
        totals[st.winnerSeat === 'A' ? s.seatA : s.seatB] += st.earned;
      }
    });
  });
  return { seatingIdx, stepIdx, seating, step, botX, botY, seatOfX, totals, shown: revealed > 0 };
}

function botOptions(selectedId) {
  return BUILT_IN_BOTS.map((bot) => (
    `<option value="${bot.id}"${bot.id === selectedId ? ' selected' : ''}>`
    + `${esc(bot.name)} v${esc(bot.version)}</option>`
  )).join('');
}

function controlsHtml(log, revealed, extra = '') {
  const v = viewAt(log, revealed);
  return `
  <div class="controls">
    <div class="field cyan"><label for="bot-x">Bot X · cyan</label>
      <select id="bot-x">${botOptions(state.botXId)}</select></div>
    <div class="field amber"><label for="bot-y">Bot Y · amber</label>
      <select id="bot-y">${botOptions(state.botYId)}</select></div>
    <div class="field"><label for="seed">Seed</label>
      <input id="seed" value="${esc(state.seed)}" spellcheck="false"></div>
    <button class="btn ghost" id="new-duel">New duel</button>
    ${extra}
  </div>
  <div class="seed-hash">
    <div><span class="k">SEED</span><span class="v">${esc(log.seed)}</span></div>
    <div><span class="k">LOG HASH</span><span class="v hash">${esc(log.hash)}</span></div>
    <div class="progress-note">Seating <b>${v.seatingIdx + 1} of 2</b> · seats ${v.seatingIdx === 0 ? 'as drawn' : 'swapped'}<br>
      Order <b>${revealed === 0 ? '—' : v.step.order} / 30</b> · revealed <b>${revealed} / 60</b></div>
  </div>`;
}

function botCardHtml(log, revealed, side) {
  const v = viewAt(log, revealed);
  const isX = side === 'x';
  const meta = isX ? v.botX : v.botY;
  const bot = botById(meta.id === 'taktik' && meta.version === '1.0' ? 'taktik-v1' : meta.id);
  const seat = isX ? v.seatOfX : (v.seatOfX === 'A' ? 'B' : 'A');
  const bidInfo = v.step.bids[seat === 'A' ? 0 : 1];
  const won = v.shown && v.step.winnerSeat === seat;
  const lost = v.shown && v.step.winnerSeat && v.step.winnerSeat !== seat;
  const capacity = v.shown ? v.step.capacityAfter[seat]
    : (v.seatingIdx === 0 ? 24 : 24);
  const seatingScore = v.shown ? v.step.scoreAfter[seat] : 0;
  let bidHtml;
  if (!v.shown) bidHtml = '<div class="bid-num pass">SEALED</div>';
  else if (bidInfo.bid === null) bidHtml = '<div class="bid-num pass">PASS</div>';
  else bidHtml = `<div class="bid-num${bidInfo.valid ? '' : ' invalid'}">${bidInfo.bid}</div>`;
  return `
  <section class="bot-card ${isX ? 'cyan' : 'amber'}${won ? ' winner' : ''}${lost ? ' loser' : ''}">
    <div class="bot-head">
      <div class="bot-name">${esc(meta.name)}</div>
      <div class="bot-ver">v${esc(meta.version)}</div>
      <div class="seat-badge${seat === 'A' ? ' priority' : ''}">SEAT ${seat}${seat === 'A' ? ' · tie priority' : ''}</div>
    </div>
    <p class="bot-tag">${esc(bot.tagline)}</p>
    <div class="bid-row">
      <div class="bid-label">BID</div>${bidHtml}
      ${won ? `<div class="earned-chip">+${v.step.earned} pts</div>` : ''}
    </div>
    <div class="bid-reason${v.shown && !bidInfo.valid ? ' bad' : ''}">${
      v.shown ? esc(bidInfo.reason) : 'hidden bid — revealed together with the rival’s'
    }</div>
    <div class="meters">
      <div>
        <div class="meter-label">CAPACITY LEFT</div>
        <div class="cap-bar"><div class="cap-fill" style="width:${(capacity / 24) * 100}%"></div></div>
      </div>
      <div class="cap-num">${capacity}<small style="font-size:14px;color:var(--muted)"> / 24</small></div>
      <div class="meter-label">SEATING SCORE · DUEL TOTAL</div>
      <div class="score-num">${seatingScore} <small>· total ${v.totals[meta.id]}</small></div>
    </div>
  </section>`;
}

function orderCardHtml(log, revealed) {
  const v = viewAt(log, revealed);
  const s = v.step;
  const blocks = Array.from({ length: 5 }, (_, i) => (
    `<div class="unit-block${i < s.units ? '' : ' empty'}"></div>`
  )).join('');
  let banner;
  if (!v.shown) banner = '<div class="winner-banner nobody">Bids sealed — step forward to reveal</div>';
  else if (!s.winnerSeat) banner = '<div class="winner-banner nobody">✕ Nobody — no valid bid</div>';
  else {
    const winnerIsX = (s.winnerSeat === v.seatOfX);
    const name = winnerIsX ? v.botX.name : v.botY.name;
    banner = `<div class="winner-banner ${winnerIsX ? 'cyan' : 'amber'}">★ ${esc(name)} wins the order</div>`;
  }
  return `
  <section class="order-card">
    <div class="order-kicker">DELIVERY ORDER <b>${s.order} / 30</b> · SEATING ${v.seatingIdx + 1}</div>
    <div class="units" aria-label="${s.units} capacity units">${blocks}</div>
    <div class="order-facts">
      <div class="fact"><div class="fk">UNITS</div><div class="fv">${s.units}</div></div>
      <div class="fact"><div class="fk">CEILING</div><div class="fv">${s.ceiling}</div></div>
      <div class="fact"><div class="fk">COST 3×${s.units}</div><div class="fv">${s.cost}</div></div>
    </div>
    ${banner}
  </section>`;
}

function timelineHtml(log, revealed) {
  const rows = log.seatings.map((seating, si) => {
    const cells = seating.steps.map((st, i) => {
      const globalIdx = si * 30 + i;
      let cls = 'tl-cell';
      if (globalIdx < revealed) {
        if (!st.winnerSeat) cls += ' nobody';
        else cls += (st.winnerSeat === 'A') === (si === 0) ? ' cyan' : ' amber';
      } else cls += ' future';
      if (revealed > 0 && globalIdx === revealed - 1) cls += ' current';
      const title = `Seating ${si + 1} order ${st.order}: ${st.units}u ceiling ${st.ceiling}`;
      return `<button class="${cls}" data-goto="${globalIdx + 1}" title="${title}">${st.order}</button>`;
    }).join('');
    const seatNote = si === 0
      ? `<b>${esc(log.bots[0].name)}</b> = Seat A`
      : `<b>${esc(log.bots[1].name)}</b> = Seat A (swapped)`;
    return `<div class="tl-row"><div class="tl-label">SEATING ${si + 1}<br>${seatNote}</div>
      <div class="tl-cells">${cells}</div></div>`;
  }).join('');
  return `<div class="timeline">${rows}</div>`;
}

function whyHtml(log, revealed) {
  if (revealed === 0) {
    return '<div class="why-line">Both bots see the order size, the ceiling and their own '
      + 'capacity — then bid blind. Press <b>Play</b> or step forward to reveal both bids together.</div>';
  }
  const v = viewAt(log, revealed);
  const nameOfSeat = (seat) => {
    const isX = seat === v.seatOfX;
    return `<b class="${isX ? 'cyan' : 'amber'}">${esc(isX ? v.botX.name : v.botY.name)}</b>`;
  };
  // explainStep returns plain text with bot names; re-wrap names in colour.
  let text = esc(explainStep(v.step, (seat) => (seat === v.seatOfX ? v.botX.name : v.botY.name)));
  text = text.split(esc(v.botX.name)).join(nameOfSeat(v.seatOfX));
  text = text.split(esc(v.botY.name)).join(nameOfSeat(v.seatOfX === 'A' ? 'B' : 'A'));
  return `<div class="why-line">${text}</div>`;
}

function totalsHtml(log, revealed) {
  const v = viewAt(log, revealed);
  const done = revealed >= 60;
  let verdict;
  if (done) {
    verdict = log.result === 'draw'
      ? '<span>🤝 Draw — equal totals</span>'
      : `<span class="${log.result === log.bots[0].id ? 'cyan' : 'amber'}">🏆 ${
        esc(log.bots.find((b) => b.id === log.result).name)} wins the duel</span>`;
  } else {
    verdict = `<span class="muted">final: ${esc(log.bots[0].name)} ${log.totals[log.bots[0].id]} — `
      + `${log.totals[log.bots[1].id]} ${esc(log.bots[1].name)} (same seed always replays to this)</span>`;
  }
  return `<div class="totals-strip">
    <span class="cyan">${esc(log.bots[0].name)}</span><span class="big cyan">${v.totals[log.bots[0].id]}</span>
    <span class="muted">duel total so far</span>
    <span class="big amber">${v.totals[log.bots[1].id]}</span><span class="amber">${esc(log.bots[1].name)}</span>
    ${verdict}</div>`;
}

function noticeHtml() {
  if (!state.notice) return '';
  return `<div class="notice ${state.notice.ok ? 'ok' : 'err'}">${esc(state.notice.text)}</div>`;
}

// --- screen 1: arena -----------------------------------------------------

function renderArena() {
  const log = duel;
  return `
    ${controlsHtml(log, state.revealed, `
      <button class="btn big" id="play">${state.playing ? '⏸ Pause' : '▶ Play'}</button>
      <button class="btn ghost" id="step-back" ${state.revealed === 0 ? 'disabled' : ''}>◀ Step back</button>
      <button class="btn ghost" id="step-fwd" ${state.revealed >= 60 ? 'disabled' : ''}>Step forward ▶</button>
      <button class="btn ghost" id="reset">↺ Reset</button>`)}
    <div class="stage">
      ${botCardHtml(log, state.revealed, 'x')}
      ${orderCardHtml(log, state.revealed)}
      ${botCardHtml(log, state.revealed, 'y')}
    </div>
    ${whyHtml(log, state.revealed)}
    ${timelineHtml(log, state.revealed)}
    ${totalsHtml(log, state.revealed)}`;
}

// --- screen 2: replay ----------------------------------------------------

function renderReplay() {
  const log = activeLog();
  const v = viewAt(log, Math.max(1, state.revealed));
  const rows = log.seatings.flatMap((seating, si) => seating.steps.map((st, i) => {
    const globalIdx = si * 30 + i;
    const winnerName = !st.winnerSeat ? 'nobody'
      : (st.winnerSeat === 'A' ? seating.seatA : seating.seatB);
    const winnerMeta = log.bots.find((b) => b.id === winnerName);
    const cls = !st.winnerSeat ? 'win-none'
      : (winnerName === log.bots[0].id ? 'win-cyan' : 'win-amber');
    const bidText = st.bids.map((b) => (b.bid === null ? 'pass' : b.bid)).join(' vs ');
    return `<button class="step-row${globalIdx + 1 === state.revealed ? ' current' : ''}" data-goto="${globalIdx + 1}">
      <span class="mono">S${si + 1} · #${st.order}</span>
      <span>${st.units}u · ceiling ${st.ceiling} · bids ${bidText}</span>
      <span class="${cls}">${st.winnerSeat ? `${esc(winnerMeta.name)} +${st.earned}` : 'nobody'}</span>
    </button>`;
  })).join('');
  return `
    ${controlsHtml(log, Math.max(1, state.revealed), `
      <button class="btn ghost" id="step-back" ${state.revealed <= 1 ? 'disabled' : ''}>◀ Prev order</button>
      <button class="btn ghost" id="step-fwd" ${state.revealed >= 60 ? 'disabled' : ''}>Next order ▶</button>
      <input type="range" id="scrub" min="1" max="60" value="${Math.max(1, state.revealed)}" aria-label="Replay position">
      <button class="btn" id="export-log">⬇ Export JSON log</button>
      <label class="btn ghost" for="import-file" style="display:inline-block">⬆ Import log</label>
      <input type="file" id="import-file" accept="application/json" hidden>`)}
    ${noticeHtml()}
    <div class="stage">
      ${botCardHtml(log, Math.max(1, state.revealed), 'x')}
      ${orderCardHtml(log, Math.max(1, state.revealed))}
      ${botCardHtml(log, Math.max(1, state.revealed), 'y')}
    </div>
    ${whyHtml(log, Math.max(1, state.revealed))}
    <div class="two-col" style="grid-template-columns:1.6fr 1fr;margin-top:9px">
      <div>
        ${timelineHtml(log, Math.max(1, state.revealed))}
        ${totalsHtml(log, Math.max(1, state.revealed))}
      </div>
      <section class="panel" style="padding:10px 14px">
        <h3 style="margin:0 0 4px;font-size:16px">Every order — click to jump
          <span style="color:var(--muted);font-size:13px">(seating ${v.seatingIdx + 1}, order ${v.step.order} shown;
          import verifies the hash first)</span></h3>
        <div class="step-list">${rows}</div>
      </section>
    </div>`;
}

// --- screen 3: leaderboard ----------------------------------------------

function computeLeaderboard() {
  const table = new Map(BUILT_IN_BOTS.map((bot) => [bot.id, {
    bot, w: 0, d: 0, l: 0, pts: 0, score: 0, duels: 0,
  }]));
  for (const seed of LEADERBOARD_SEEDS) {
    for (const a of BUILT_IN_BOTS) {
      for (const b of BUILT_IN_BOTS) {
        if (a.id === b.id) continue; // each pair in both seat orders
        const log = runDuel(seed, a, b);
        for (const bot of [a, b]) {
          const row = table.get(bot.id);
          row.score += log.totals[bot.id];
          row.duels += 1;
        }
        if (log.result === 'draw') {
          for (const bot of [a, b]) { table.get(bot.id).d += 1; table.get(bot.id).pts += 1; }
        } else {
          const loser = log.result === a.id ? b : a;
          table.get(log.result).w += 1; table.get(log.result).pts += 3;
          table.get(loser.id).l += 1;
        }
      }
    }
  }
  return [...table.values()].sort((x, y) => y.pts - x.pts || y.score - x.score);
}

function renderLeaderboard() {
  const rows = computeLeaderboard();
  const maxPts = rows[0].pts;
  const body = rows.map((row, i) => `
    <tr class="${i === 0 ? 'top-row' : ''}">
      <td><span class="rank-num">${i + 1}</span><span class="board-name">${esc(row.bot.name)}</span>
        <span class="board-tag">${esc(row.bot.tagline)}</span></td>
      <td><b>${row.w}</b> W</td><td>${row.d} D</td><td>${row.l} L</td>
      <td><div class="pts-bar"><div class="pts-fill" style="width:${(row.pts / maxPts) * 100}%"></div></div></td>
      <td style="font-size:25px;font-weight:900">${row.pts}</td>
      <td>${(row.score / row.duels).toFixed(1)}</td>
    </tr>`).join('');
  return `
  <section class="panel">
    <h2>🏆 Leaderboard — round-robin of all six built-in bots</h2>
    <p>Every pair duels in <b>both seat orders</b> on the same ${LEADERBOARD_SEEDS.length} seeds
    (${rows[0].duels} duels per bot, ${rows[0].duels * 3} duels total). League points: <b>3 per win,
    1 per draw, 0 per loss</b>. Fully deterministic — reload and the table is identical.</p>
    <table class="board">
      <thead><tr><th>Bot</th><th>Wins</th><th>Draws</th><th>Losses</th><th>League points</th><th>Pts</th><th>Avg score</th></tr></thead>
      <tbody>${body}</tbody>
    </table>
    <div class="chips">${LEADERBOARD_SEEDS.map((s) => `<span class="chip">seed ${esc(s)}</span>`).join('')}</div>
    <p style="margin-top:12px">Reading it: capacity is the scarce asset (24 units against ~90 units of
    orders), so margin per unit beats raw volume — <b>Sprint</b> wins orders and still finishes last,
    while <b>Marge</b> and <b>Taktik</b> protect their units for orders that pay.</p>
  </section>`;
}

// --- screen 4: version comparison ---------------------------------------

function compareVersions() {
  return COMPARE_OPPONENTS.map((oppId) => {
    const opponent = botById(oppId);
    let v1Total = 0; let v2Total = 0; let v1Wins = 0; let v2Wins = 0;
    const changed = [];
    for (const seed of COMPARE_SEEDS) {
      const logV1 = runDuel(seed, taktikV1Bot, opponent);
      const logV2 = runDuel(seed, taktikBot, opponent);
      v1Total += logV1.totals.taktik; v2Total += logV2.totals.taktik;
      if (logV1.result === 'taktik') v1Wins += 1;
      if (logV2.result === 'taktik') v2Wins += 1;
      logV1.seatings.forEach((seating, si) => {
        seating.steps.forEach((stepV1, i) => {
          const stepV2 = logV2.seatings[si].steps[i];
          const outcome = (step, seatingRef) => (!step.winnerSeat ? 'nobody'
            : (step.winnerSeat === 'A' ? seatingRef.seatA : seatingRef.seatB));
          const out1 = outcome(stepV1, seating);
          const out2 = outcome(stepV2, logV2.seatings[si]);
          const taktikBid = (step, seatingRef) => step.bids[seatingRef.seatA === 'taktik' ? 0 : 1].bid;
          if (out1 !== out2) {
            changed.push({
              seed, seating: si + 1, order: stepV1.order,
              units: stepV1.units, ceiling: stepV1.ceiling,
              bidV1: taktikBid(stepV1, seating), bidV2: taktikBid(stepV2, logV2.seatings[si]),
              out1, out2, opponent: opponent.name,
            });
          }
        });
      });
    }
    return {
      opponent, changed,
      v1Avg: v1Total / COMPARE_SEEDS.length,
      v2Avg: v2Total / COMPARE_SEEDS.length,
      v1Wins, v2Wins,
    };
  });
}

function renderCompare() {
  const results = compareVersions();
  const allChanged = results.flatMap((r) => r.changed);
  const totalV1 = results.reduce((sum, r) => sum + r.v1Avg, 0) / results.length;
  const totalV2 = results.reduce((sum, r) => sum + r.v2Avg, 0) / results.length;
  const rows = results.map((r) => {
    const diff = r.v2Avg - r.v1Avg;
    return `<tr>
      <td><span class="board-name">${esc(r.opponent.name)}</span>
        <span class="board-tag">${esc(r.opponent.tagline)}</span></td>
      <td>${r.v1Avg.toFixed(1)} <small style="color:var(--muted)">(${r.v1Wins}W)</small></td>
      <td><b>${r.v2Avg.toFixed(1)}</b> <small style="color:var(--muted)">(${r.v2Wins}W)</small></td>
      <td class="${diff >= 0 ? 'diff-pos' : 'diff-neg'}" style="font-size:23px">${diff >= 0 ? '+' : ''}${diff.toFixed(1)}</td>
      <td>${r.changed.length} orders</td>
    </tr>`;
  }).join('');
  const changedItems = allChanged.slice(0, 6).map((c) => `
    <li><span class="mono">seed ${esc(c.seed)} · seating ${c.seating} · order ${c.order}</span>
      (${c.units}u, ceiling ${c.ceiling}) vs ${esc(c.opponent)}:
      v1 bid <b>${c.bidV1 ?? 'pass'}</b> → ${c.out1 === 'taktik' ? 'Taktik' : esc(c.out1 === 'nobody' ? 'nobody' : c.opponent)};
      v2 bid <b>${c.bidV2 ?? 'pass'}</b> → <b>${c.out2 === 'taktik' ? 'Taktik ★' : esc(c.out2 === 'nobody' ? 'nobody' : c.opponent)}</b></li>`).join('');
  return `
  <section class="panel">
    <h2>⇄ Taktik v1.0 → v2.0 — same opponents, same seeds, only the bot changed</h2>
    <p>v1 bid a flat <b>cost + 2</b> on everything. v2 reads capacity against orders left:
    rations when units are scarce, prices rich orders per unit, and spends down in the endgame
    so no capacity is stranded. Both versions face the <b>same three opponents</b> on the
    <b>same ${COMPARE_SEEDS.length} seeds</b> (${COMPARE_SEEDS.join(', ')}).</p>
    <div class="totals-strip" style="margin:14px 0">
      <span>Taktik v1 avg</span><span class="big" style="color:var(--muted)">${totalV1.toFixed(1)}</span>
      <span class="muted">→</span>
      <span>Taktik v2 avg</span><span class="big" style="color:var(--green)">${totalV2.toFixed(1)}</span>
      <span class="diff-pos" style="font-size:24px">+${(totalV2 - totalV1).toFixed(1)} pts per duel</span>
    </div>
    <table class="board">
      <thead><tr><th>Opponent</th><th>v1 avg score</th><th>v2 avg score</th><th>Difference</th><th>Changed orders</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <div class="two-col">
      <div>
        <h3>Orders where the result changed (${allChanged.length} total, first 6)</h3>
        <ul class="changed-list">${changedItems}</ul>
      </div>
      <div>
        <h3>How to read this</h3>
        <p>Because the seeds, opponents and seat order are identical, every changed order is
        caused by the version change alone — that is the point of a replayable arena.
        Export either version's duel log from the Replay screen and its hash proves
        exactly which build produced it.</p>
        <p><b>What v2 fixed:</b> v1 stranded capacity in the endgame and underpriced rich
        orders; v2 spends its last units at any margin and charges per unit while
        capacity is scarce.</p>
        <div class="chips">${COMPARE_SEEDS.map((s) => `<span class="chip">seed ${esc(s)}</span>`).join('')}</div>
      </div>
    </div>
  </section>`;
}

// --- screen 5: developer --------------------------------------------------

function renderDeveloper() {
  const roster = BUILT_IN_BOTS.map((bot) => `
    <div class="roster-card"><h4>${esc(bot.name)} <small style="color:var(--muted);font-family:var(--mono);font-size:13px">v${esc(bot.version)}</small></h4>
    <p>${esc(bot.tagline)}</p></div>`).join('');
  return `
  <section class="panel">
    <h2>&lt;/&gt; Developer — write a bot, replay anything</h2>
    <p>A bot is one JavaScript object with a <b>decideBotBid(state)</b> function. It sees the
    order, its own capacity and score, its seat and the seating history — never the rival's
    bid — and returns one integer bid or <b>null</b> to pass. Any randomness must come from
    <b>state.rng</b> (seeded by the duel), or the duel stops being replayable.</p>
    <div class="two-col">
      <div>
        <h3>The bot interface</h3>
        <pre class="code">${esc(describeBotInterface())}</pre>
        <h3>Add your bot in three steps</h3>
        <p><b>1.</b> Copy the object above into <b>game/src/reference-bots.js</b> and give it a
        unique <b>id</b>.<br>
        <b>2.</b> Add it to the <b>BUILT_IN_BOTS</b> list — it appears in the arena pickers
        and the leaderboard round-robin automatically.<br>
        <b>3.</b> Pick a seed, duel it against Marge and Taktik, then export the log:
        the hash is your regression test. Change the bot, re-run the seed, compare hashes.</p>
      </div>
      <div>
        <h3>Bid validity (enforced by the engine)</h3>
        <p>A bid counts only if it is <b>strictly above cost</b> (3 pts × units),
        <b>at or below the ceiling</b>, and the bot has <b>enough capacity</b> left.
        Lowest valid bid wins; equal bids go to <b>Seat A</b> (fixed priority, shown on
        every card). Winner earns <b>bid − cost</b>. No valid bid: the order goes to nobody.</p>
        <h3>Duel-log export / import</h3>
        <p>The full log — seed, bots, both seatings, every bid — as JSON. Import verifies
        the hash <b>and</b> re-runs the seed; a tampered log is rejected, never replayed.</p>
        <p>
          <button class="btn" id="export-log">⬇ Export current duel (${esc(duel.seed)} · ${esc(duel.hash)})</button>
          <label class="btn ghost" for="import-file" style="display:inline-block">⬆ Import a log</label>
          <input type="file" id="import-file" accept="application/json" hidden>
        </p>
        ${noticeHtml()}
        <h3>Determinism contract</h3>
        <p>Same seed + same two bots ⇒ identical orders, bids, scores and log hash,
        in any browser, forever. The order sequence and each bot's rng stream are
        derived from the seed alone; nothing reads the clock or the network.</p>
      </div>
    </div>
    <h3>The six reference bots</h3>
    <div class="roster">${roster}</div>
  </section>`;
}

// --- wiring ---------------------------------------------------------------

const RENDERERS = {
  arena: renderArena, replay: renderReplay, leaderboard: renderLeaderboard,
  compare: renderCompare, developer: renderDeveloper,
};

function stopPlaying() {
  state.playing = false;
  if (state.timer) { clearInterval(state.timer); state.timer = null; }
}

function render() {
  document.querySelectorAll('#tabs .tab').forEach((tab) => {
    tab.classList.toggle('active', tab.dataset.screen === state.screen);
  });
  document.getElementById('screen').innerHTML = RENDERERS[state.screen]();
  wire();
}

function wire() {
  const on = (id, event, fn) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener(event, fn);
  };
  on('bot-x', 'change', (e) => { state.botXId = e.target.value; state.importedLog = null; duel = computeDuel(); render(); });
  on('bot-y', 'change', (e) => { state.botYId = e.target.value; state.importedLog = null; duel = computeDuel(); render(); });
  on('new-duel', 'click', () => {
    state.seed = document.getElementById('seed').value.trim() || '20261222';
    state.importedLog = null; state.notice = null;
    duel = computeDuel(); state.revealed = state.screen === 'replay' ? 1 : 0;
    stopPlaying(); render();
  });
  on('seed', 'keydown', (e) => { if (e.key === 'Enter') document.getElementById('new-duel').click(); });
  on('play', 'click', () => {
    if (state.playing) { stopPlaying(); render(); return; }
    if (state.revealed >= 60) state.revealed = 0;
    state.playing = true;
    state.timer = setInterval(() => {
      state.revealed += 1;
      if (state.revealed >= 60) stopPlaying();
      render();
    }, 750);
    render();
  });
  on('step-fwd', 'click', () => { stopPlaying(); state.revealed = clampStep(state.revealed + 1); render(); });
  on('step-back', 'click', () => {
    stopPlaying();
    state.revealed = clampStep(state.revealed - 1);
    if (state.screen === 'replay' && state.revealed < 1) state.revealed = 1;
    render();
  });
  on('reset', 'click', () => { stopPlaying(); state.revealed = 0; render(); });
  on('scrub', 'input', (e) => { state.revealed = clampStep(Number(e.target.value)); render(); });
  on('export-log', 'click', () => downloadDuelLog(activeLog()));
  on('import-file', 'change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const result = importDuelLogJson(await file.text());
    if (result.ok) {
      state.importedLog = result.log;
      state.seed = result.log.seed;
      state.botXId = result.log.bots[0].id;
      state.botYId = result.log.bots[1].id;
      duel = computeDuel();
      state.screen = 'replay';
      state.revealed = 60;
      state.notice = { ok: true, text: result.note };
    } else {
      state.notice = { ok: false, text: result.error };
    }
    render();
  });
  document.querySelectorAll('[data-goto]').forEach((el) => {
    el.addEventListener('click', () => {
      stopPlaying();
      state.revealed = clampStep(Number(el.dataset.goto));
      render();
    });
  });
}

document.querySelectorAll('#tabs .tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    stopPlaying();
    state.screen = tab.dataset.screen;
    if (state.screen === 'replay' && state.revealed < 1) state.revealed = 1;
    render();
  });
});

if (!RENDERERS[state.screen]) state.screen = 'arena';
if (state.screen === 'replay' && state.revealed < 1) state.revealed = 1;
render();
