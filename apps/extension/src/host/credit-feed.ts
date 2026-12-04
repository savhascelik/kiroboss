import { SessionUsageReader } from '@kiro-boss/hook-core';
import type { KiroEvent } from '@kiro-boss/protocol';
import type { CreditView } from '../shared/messages.js';
import { CreditLedger } from './credit-ledger.js';
import { CreditMonth, creditView, resetStart } from './credit-month.js';
/**
 * Real Kiro credits for this window. Pure: no `vscode` import. Polls the local session
 * records, replaces each finished turn's estimate in the world with its real value
 * (a CreditUsage event), adds final credits to the score once, and keeps the HUD view.
 * Without local records everything falls back to the estimates, labeled as such.
 */
export interface CreditFeedOptions {
  home?: string;
  allowance(): number;
  resetDay(): number;
  /** CreditUsage events for the world. */
  onUsage(events: KiroEvent[]): void;
  /** Final credits to add to the score; never negative. */
  onSettled(credits: number): void;
  onView(view: CreditView): void;
}
const round4 = (n: number) => Math.round(n * 1e4) / 1e4;
export class CreditFeed {
  private reader: SessionUsageReader;
  private month = new CreditMonth();
  private readonly ledger = new CreditLedger();
  /** Highest `settled` already handed to the score, so a lower real value never subtracts. */
  private scored = 0;
  private lastView = '';
  /** Usage records already handed to the ledger, so a re-read never settles one twice. */
  private readonly seen = new Set<string>();
  /** Usage records already in the month, cleared when the month is read again. */
  private monthSeen = new Set<string>();
  private resetDay: number;
  constructor(private readonly options: CreditFeedOptions, now = Date.now()) {
    this.resetDay = options.resetDay();
    this.reader = this.makeReader(now);
  }
  get view(): CreditView {
    return creditView({
      monthReal: this.month.used(resetStart(Date.now(), this.options.resetDay())),
      open: this.ledger.open,
      estimated: this.ledger.estimated,
      available: this.reader.available,
      allowance: this.options.allowance(),
    });
  }
  /** Real model of a session, from its local record. */
  modelOf(sessionId: string): string | null {
    return this.reader.modelOf(sessionId);
  }
  /** Tagged events of this window, as sent to the world. */
  note(events: readonly KiroEvent[], now = Date.now()): void {
    for (const event of events) {
      if (event.scored === false || event.origin === 'other') continue;
      // A new turn's estimate waits for a real value only when the session's record exists.
      this.ledger.note(event, this.reader.has(event.sessionId, now));
    }
    this.settleScore();
    this.publish();
  }
  /** Polls the records; call every couple of seconds. */
  tick(now = Date.now()): void {
    const usage: KiroEvent[] = [];
    for (const turn of this.reader.poll(now)) {
      const key = `${turn.session}|${turn.at}|${turn.credits}`;
      if (!this.monthSeen.has(key)) {
        this.monthSeen.add(key);
        this.month.add(turn.at, turn.credits);
      }
      if (this.seen.has(key)) continue;
      this.seen.add(key);
      const s = this.ledger.settle(turn.session, turn.at, turn.credits);
      if (s) usage.push({ v: 1, at: turn.at, trigger: 'CreditUsage', sessionId: s.sessionId, credits: s.credits, replaces: s.replaces, origin: 'self', scored: true });
    }
    this.ledger.expire(now);
    if (usage.length > 0) this.options.onUsage(usage);
    this.settleScore();
    this.publish();
  }
  /** The allowance or reset day changed. Only a new reset day reads the month again. */
  reconfigure(now = Date.now()): void {
    const resetDay = this.options.resetDay();
    if (resetDay !== this.resetDay) {
      this.resetDay = resetDay;
      this.reader = this.makeReader(now);
      this.month = new CreditMonth();
      this.monthSeen = new Set();
    }
    this.publish(true);
  }
  private makeReader(now: number): SessionUsageReader {
    const since = resetStart(now, this.options.resetDay());
    return new SessionUsageReader(this.options.home === undefined ? { since } : { since, home: this.options.home });
  }
  private settleScore(): void {
    const settled = this.ledger.settled;
    if (settled <= this.scored) return;
    const add = round4(settled - this.scored);
    this.scored = settled;
    if (add > 0) this.options.onSettled(add);
  }
  private publish(force = false): void {
    const view = this.view;
    const key = `${view.used}|${view.allowance}|${view.source}`;
    if (!force && key === this.lastView) return;
    this.lastView = key;
    this.options.onView(view);
  }
}
