import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { coarseTime, type ReportBody } from '@kiro-boss/protocol';

/**
 * Player reports, appended one JSON line each to `<dataDir>/reports.jsonl`
 * for the operator to read (and act on with the ban list). Only the handle,
 * a fixed reason and a coarse time are kept; no free text, no IP.
 */
export class Reports {
  private readonly file: string | null;
  /** Reports since start (tests read it). */
  readonly recent: Array<ReportBody & { at: number }> = [];
  constructor(dataDir: string | undefined) {
    this.file = dataDir ? join(dataDir, 'reports.jsonl') : null;
    if (dataDir) mkdirSync(dataDir, { recursive: true });
  }

  add(report: ReportBody, now: number): void {
    const line = { handle: report.handle, reason: report.reason, at: coarseTime(now) };
    if (this.recent.length >= 1000) this.recent.shift();
    this.recent.push(line);
    if (!this.file) return;
    try {
      appendFileSync(this.file, `${JSON.stringify(line)}\n`, 'utf8');
    } catch {
      // The in-memory copy stays; a full disk must not take the server down.
    }
  }
}
