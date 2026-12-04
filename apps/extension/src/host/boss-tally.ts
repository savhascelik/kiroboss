/** Where the cumulative count lives (the extension's global state in the host, a map in tests). */
export interface TallyStore {
  get<T>(key: string): T | undefined;
  update(key: string, value: unknown): PromiseLike<void>;
}
const KEY = 'kiroBoss.bossesCut';
const SENT_KEY = 'kiroBoss.bossesSent';
const count = (v: unknown): number => (Number.isInteger(v) && (v as number) >= 0 ? (v as number) : 0);
/** The arena accepts at most this many more bosses per score submit. */
export const BOSS_STEP = 50;

/**
 * Cumulative bosses cut on the live field, for the public profile. Every view of
 * a window sees the same events, so only one view (the oldest open) counts; a view
 * that takes over starts from its next report as a baseline. Only the number
 * leaves this process, as `score.submit.bosses`.
 */
export class BossTally {
  private scorer: number | null = null;
  private takeover = false;
  private readonly last = new Map<number, number>();
  private total: number;
  private sent = 0;
  constructor(private readonly store: TallyStore) {
    this.total = count(store.get(KEY));
    this.sent = Math.min(this.total, count(store.get(SENT_KEY)));
  }
  get count(): number {
    return this.total;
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
  report(viewId: number, bosses: number): void {
    if (this.scorer === null) this.scorer = viewId;
    const before = this.last.get(viewId) ?? 0;
    this.last.set(viewId, bosses);
    if (viewId !== this.scorer) return;
    if (this.takeover) {
      this.takeover = false;
      return;
    }
    if (bosses <= before) return;
    this.total += bosses - before;
    void this.store.update(KEY, this.total);
  }
  /** The value for the next submit: the total, but at most BOSS_STEP above the last one sent. */
  next(): number {
    const next = Math.min(this.total, this.sent + BOSS_STEP);
    if (next !== this.sent) void this.store.update(SENT_KEY, next);
    this.sent = next;
    return next;
  }
}
