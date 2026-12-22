// duel-log-export-import.js — a finished duel as portable JSON.
//
// Export downloads the full log (seed, bots, both seatings, every bid).
// Import reads such a file back, recomputes the hash, and only accepts
// the log when the fingerprint matches — a tampered or truncated log
// is rejected with the reason, never silently replayed.

import { canonicalJson, hashDuelLog, runDuel } from './duel-engine.js';
import { botById } from './reference-bots.js';

export function exportDuelLogJson(log) {
  return `${JSON.stringify(log, null, 2)}\n`;
}

export function downloadDuelLog(log) {
  const blob = new Blob([exportDuelLogJson(log)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `botarena-duel-${log.seed}-${log.hash}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

// Parse + verify an imported log. Verification is twofold: the stored
// hash must match the content, and re-running the duel from its seed
// with the named built-in bots must reproduce the identical log.
export function importDuelLogJson(text) {
  let log;
  try {
    log = JSON.parse(text);
  } catch {
    return { ok: false, error: 'That file is not valid JSON.' };
  }
  if (!log || log.schema !== 'botarena/duel-log/v1') {
    return { ok: false, error: 'Not a BotArena duel log (schema mismatch).' };
  }
  if (!Array.isArray(log.seatings) || log.seatings.length !== 2
      || log.seatings.some((s) => !Array.isArray(s.steps) || s.steps.length !== 30)) {
    return { ok: false, error: 'Duel log is incomplete: expected 2 seatings of 30 orders.' };
  }
  const recomputed = hashDuelLog(log);
  if (recomputed !== log.hash) {
    return {
      ok: false,
      error: `Hash mismatch — file says ${log.hash}, content hashes to ${recomputed}. Log rejected.`,
    };
  }
  const [botX, botY] = log.bots.map((b) => botById(
    b.id === 'taktik' && b.version === '1.0' ? 'taktik-v1' : b.id,
  ));
  const rerun = runDuel(log.seed, botX, botY);
  if (canonicalJson(rerun) !== canonicalJson(log)) {
    return { ok: false, error: 'Re-running this seed does not reproduce the log. Log rejected.' };
  }
  return { ok: true, log, note: `Hash ${log.hash} verified — re-run from seed ${log.seed} is identical.` };
}
