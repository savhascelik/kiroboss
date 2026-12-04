/**
 * Cumulative score totals since install, kept by the host. Pure: no `vscode` import.
 * A webview reports its world totals; the host adds the delta since that view's
 * last report. A lower report means the world was reset (reload), so it counts whole.
 */
export interface ScoreTotals {
  points: number;
  credits: number;
}
export interface WorldReport {
  code: number;
  credits: number;
}
/** Per-submit caps the arena accepts. */
export const SUBMIT_MAX_POINTS = 20_000;
export const SUBMIT_MAX_CREDITS = 2_000;
export const SUBMIT_EVERY_MS = 10_000;
const round4 = (n: number) => Math.round(n * 1e4) / 1e4;
const delta = (now: number, before: number) => (now >= before ? now - before : now);
/**
 * Adds a report to the totals. `last` null means the view's world started empty.
 * A view that takes over scoring later starts from its current report instead
 * (the caller sets `last` without adding), so no world is counted twice.
 */
export function addReport(totals: ScoreTotals, last: WorldReport | null, report: WorldReport): ScoreTotals {
  const before = last ?? { code: 0, credits: 0 };
  return {
    points: Math.floor(totals.points + delta(report.code, before.code)),
    credits: round4(totals.credits + delta(report.credits, before.credits)),
  };
}
export function addTotals(a: ScoreTotals, b: ScoreTotals): ScoreTotals {
  return { points: Math.floor(a.points + b.points), credits: round4(a.credits + b.credits) };
}
/** The next `score.submit` payload, capped per submit; null when nothing grew. */
export function nextSubmission(totals: ScoreTotals, submitted: ScoreTotals | null): ScoreTotals | null {
  const base = submitted ?? { points: 0, credits: 0 };
  const points = Math.min(totals.points, base.points + SUBMIT_MAX_POINTS);
  const credits = round4(Math.min(totals.credits, base.credits + SUBMIT_MAX_CREDITS));
  if (points <= base.points && credits <= base.credits) return null;
  return { points: Math.max(points, base.points), credits: Math.max(credits, base.credits) };
}
export function isScoreTotals(value: unknown): value is ScoreTotals {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  const ok = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n >= 0;
  return ok(v.points) && ok(v.credits);
}
