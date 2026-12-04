import { isFreshTimestamp, SIGNED_SKEW_MS } from '@kiro-boss/protocol';

export type ReplayVerdict = 'ok' | 'stale' | 'replayed';

/**
 * Replay protection for signed messages: a timestamp outside the skew window
 * is stale, and a nonce seen inside the window is a replay. A nonce is only
 * remembered after its signature checked out, so garbage cannot fill the
 * cache; it is forgotten once its timestamp could no longer pass anyway.
 */
export class ReplayGuard {
  private readonly seen = new Map<string, number>();
  constructor(
    private readonly now: () => number,
    private readonly skewMs = SIGNED_SKEW_MS,
    private readonly maxEntries = 200_000,
  ) {}

  check(nonce: string, ts: number): ReplayVerdict {
    if (!isFreshTimestamp(ts, this.now(), this.skewMs)) return 'stale';
    const until = this.seen.get(nonce);
    return until !== undefined && until > this.now() ? 'replayed' : 'ok';
  }

  /** Records a verified nonce. */
  remember(nonce: string, ts: number): void {
    if (this.seen.size >= this.maxEntries) this.sweep();
    // Still full of live nonces: drop the oldest rather than grow without bound.
    if (this.seen.size >= this.maxEntries) this.seen.delete(this.seen.keys().next().value as string);
    this.seen.set(nonce, ts + this.skewMs + 1);
  }

  sweep(): void {
    const t = this.now();
    for (const [nonce, until] of this.seen) if (until <= t) this.seen.delete(nonce);
  }

  get size(): number {
    return this.seen.size;
  }
}
