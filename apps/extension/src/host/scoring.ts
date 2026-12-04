import type { ScoreStore } from './score-store.js';
import { addReport, addTotals, nextSubmission, type ScoreTotals, type WorldReport } from './totals.js';
/**
 * Score totals across views and windows. Every view of a window sees the same
 * events, so only one view (the scorer: the oldest open one) counts. A view that
 * takes over starts from its next report as a baseline, so nothing is counted twice.
 * Each window adds only its own delta to the shared store; a delta that meets a
 * busy store waits in `pending` for the next report.
 */
const ZERO: ScoreTotals = { points: 0, credits: 0 };
export class Scoring {
  private totalsValue: ScoreTotals;
  private pending: ScoreTotals = ZERO;
  private scorer: number | null = null;
  private takeover = false;
  private readonly last = new Map<number, WorldReport>();
  private latestCode = 0;
  constructor(private readonly store: ScoreStore) {
    this.totalsValue = store.read().totals;
  }
  /** Totals of every window as last seen in the store. */
  get totals(): ScoreTotals {
    return this.totalsValue;
  }
  /** Session Code of the scoring view, for the status bar. */
  get sessionCode(): number {
    return this.latestCode;
  }
  open(viewId: number): void {
    if (this.scorer === null) this.scorer = viewId;
  }
  close(viewId: number, remaining: readonly number[]): void {
    this.last.delete(viewId);
    if (this.scorer !== viewId) return;
    this.scorer = remaining.length > 0 ? Math.min(...remaining) : null;
    this.takeover = this.scorer !== null;
  }
  /** Returns true when this report added to the totals. */
  report(viewId: number, report: WorldReport): boolean {
    if (this.scorer === null) this.scorer = viewId;
    const before = this.last.get(viewId) ?? null;
    this.last.set(viewId, report);
    if (viewId !== this.scorer) return false;
    this.latestCode = report.code;
    if (this.takeover) {
      this.takeover = false;
      return false;
    }
    const added = addReport(ZERO, before, report);
    if (added.points === 0 && added.credits === 0) return false;
    this.pending = addTotals(this.pending, added);
    this.flush();
    return true;
  }
  /** Final Kiro credits of this window (real when known), added once. */
  addCredits(credits: number): void {
    if (!(credits > 0)) return;
    this.pending = addTotals(this.pending, { points: 0, credits });
    this.flush();
  }
  /** Next `score.submit` payload while online; remembered as sent. Only one window submits. */
  takeSubmission(): ScoreTotals | null {
    this.flush();
    let next: ScoreTotals | null = null;
    const saved = this.store.update((score) => {
      next = nextSubmission(score.totals, score.submitted);
      return next ? { ...score, submitted: next } : score;
    });
    if (saved) this.totalsValue = saved.totals;
    return saved ? next : null;
  }
  /** Writes a delta that met a busy store. */
  flush(): void {
    if (this.pending.points === 0 && this.pending.credits === 0) return;
    const pending = this.pending;
    const saved = this.store.update((score) => ({ ...score, totals: addTotals(score.totals, pending) }));
    if (!saved) return;
    this.pending = ZERO;
    this.totalsValue = saved.totals;
  }
}
