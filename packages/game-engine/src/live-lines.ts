import type { KiroEvent } from '@kiro-boss/protocol';
import { CODE_PER_LINE, CODE_PER_LINE_CAP, GIT_LINE_CODE_CAP } from './tuning.js';
import type { World } from './types.js';
/**
 * Live line Code with git reconciliation. A provisional write (inside a git repository)
 * earns its line Code at once and is noted in its session's open bucket. The session's
 * next GitContribution replaces the bucket with the git truth: the difference is added,
 * or, when live counted more, kept as `debt` and taken from the next line Code. Banked
 * Code never goes down, and live plus reconciled line Code always equals the git result.
 */
export interface LineLedger {
  /** Live lines and the line Code they earned, per session, since its last contribution. */
  live: Record<string, { lines: number; code: number }>;
  /** Line Code counted live above the git truth, still to be taken from later line Code. */
  debt: number;
}
export function createLineLedger(): LineLedger {
  return { live: {}, debt: 0 };
}
/** Pays debt out of `code`; returns what is left to award. */
function payDebt(ledger: LineLedger, code: number): number {
  const paid = Math.min(ledger.debt, code);
  ledger.debt -= paid;
  return code - paid;
}
/** Line Code of a git delta: lines x CODE_PER_LINE, capped per contribution. */
export function gitLineCode(lines: number): number {
  return Math.min(GIT_LINE_CODE_CAP, Math.round(Math.max(0, lines) * CODE_PER_LINE));
}
/**
 * Line Code a scored write event adds to its foes. Non-provisional lines (non-git folders,
 * older recorders) count as before. A provisional write is noted in its session's bucket;
 * a bucket never earns more than one contribution's cap, so a long round needs no take-back.
 */
export function writeLineCode(world: World, event: KiroEvent, lines: number): number {
  const code = Math.min(CODE_PER_LINE_CAP, Math.round(lines * CODE_PER_LINE));
  if (event.provisional !== true) return code;
  const ledger = world.lineLedger;
  const bucket = (ledger.live[event.sessionId] ??= { lines: 0, code: 0 });
  const earned = Math.min(code, Math.max(0, GIT_LINE_CODE_CAP - bucket.code));
  bucket.lines += lines;
  bucket.code += earned;
  return payDebt(ledger, earned);
}
/** Net effect of one git contribution on lines and line Code, after its session's live bucket. */
export interface Reconciled {
  /** Lines to add to the stats; negative when live counted more than git. */
  lines: number;
  /** Line Code to award now; never negative. */
  code: number;
}
/**
 * Trues the session's live lines up to the git truth of a contribution. A `baseline`
 * contribution (the worker's first run in a repository) has no truth: live lines stand.
 */
export function reconcileLines(world: World, event: KiroEvent, gitLines: number): Reconciled {
  const ledger = world.lineLedger;
  const bucket = ledger.live[event.sessionId] ?? { lines: 0, code: 0 };
  delete ledger.live[event.sessionId];
  if (event.baseline === true) return { lines: 0, code: 0 };
  const diff = gitLineCode(gitLines) - bucket.code;
  const lines = gitLines - bucket.lines;
  if (diff < 0) {
    ledger.debt += -diff;
    return { lines, code: 0 };
  }
  return { lines, code: payDebt(ledger, diff) };
}
