import { closeSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { isScoreTotals, type ScoreTotals } from './totals.js';
/**
 * One score file shared by every Kiro window of this user, so their Code adds up
 * instead of overwriting each other. Each change is a read-modify-write under a
 * lock file; a busy lock returns null and the caller tries again on its next turn.
 */
export interface StoredScore {
  totals: ScoreTotals;
  submitted: ScoreTotals | null;
}
export interface ScoreStore {
  read(): StoredScore;
  /** Applies `change` atomically; null when the lock is busy or the write failed. */
  update(change: (score: StoredScore) => StoredScore): StoredScore | null;
}
const LOCK_STALE_MS = 5_000;
const EMPTY: StoredScore = { totals: { points: 0, credits: 0 }, submitted: null };
export function parseStoredScore(value: unknown): StoredScore {
  if (typeof value !== 'object' || value === null) return EMPTY;
  const v = value as Record<string, unknown>;
  return { totals: isScoreTotals(v.totals) ? v.totals : EMPTY.totals, submitted: isScoreTotals(v.submitted) ? v.submitted : null };
}
export class ScoreFile implements ScoreStore {
  private readonly lock: string;
  constructor(private readonly file: string, private readonly now: () => number = Date.now) {
    this.lock = `${file}.lock`;
  }
  read(): StoredScore {
    try {
      return parseStoredScore(JSON.parse(readFileSync(this.file, 'utf8')));
    } catch {
      return EMPTY;
    }
  }
  update(change: (score: StoredScore) => StoredScore): StoredScore | null {
    if (!this.acquire()) return null;
    try {
      const next = change(this.read());
      this.write(`${JSON.stringify({ v: 1, ...next })}\n`);
      return next;
    } catch {
      return null;
    } finally {
      rmSync(this.lock, { force: true });
    }
  }
  private write(text: string): void {
    const tmp = `${this.file}.${process.pid}.tmp`;
    writeFileSync(tmp, text, 'utf8');
    try {
      renameSync(tmp, this.file);
    } catch {
      // a reader holds the file open (Windows): write in place, still under the lock
      rmSync(tmp, { force: true });
      writeFileSync(this.file, text, 'utf8');
    }
  }
  private acquire(): boolean {
    try {
      mkdirSync(dirname(this.file), { recursive: true });
      closeSync(openSync(this.lock, 'wx'));
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') return false;
    }
    try {
      // a window that died inside the lock leaves it behind
      if (this.now() - statSync(this.lock).mtimeMs < LOCK_STALE_MS) return false;
      rmSync(this.lock, { force: true });
      closeSync(openSync(this.lock, 'wx'));
      return true;
    } catch {
      return false;
    }
  }
}
