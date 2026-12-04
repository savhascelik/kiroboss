import type * as vscode from 'vscode';
import { addReport, isScoreTotals, nextSubmission, type ScoreTotals, type WorldReport } from './totals.js';
/**
 * Score totals across views. Every view sees the same events, so only one view
 * (the scorer: the oldest open one) adds to the totals. A view that takes over
 * starts from its next report as a baseline, so nothing is counted twice.
 */
const TOTALS_KEY = 'kiroBoss.totals';
const SUBMITTED_KEY = 'kiroBoss.submitted';
export class Scoring {
  private totalsValue: ScoreTotals;
  private submitted: ScoreTotals | null;
  private scorer: number | null = null;
  private takeover = false;
  private readonly last = new Map<number, WorldReport>();
  private latestCode = 0;
  constructor(private readonly state: vscode.Memento) {
    const saved = state.get<unknown>(TOTALS_KEY);
    this.totalsValue = isScoreTotals(saved) ? saved : { points: 0, credits: 0 };
    const sent = state.get<unknown>(SUBMITTED_KEY);
    this.submitted = isScoreTotals(sent) ? sent : null;
  }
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
  /** Returns true when the totals changed. */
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
    const next = addReport(this.totalsValue, before, report);
    if (next.points === this.totalsValue.points && next.credits === this.totalsValue.credits) return false;
    this.totalsValue = next;
    void this.state.update(TOTALS_KEY, next);
    return true;
  }
  /** Next `score.submit` payload while online; remembered as sent. */
  takeSubmission(): ScoreTotals | null {
    const next = nextSubmission(this.totalsValue, this.submitted);
    if (!next) return null;
    this.submitted = next;
    void this.state.update(SUBMITTED_KEY, next);
    return next;
  }
}
