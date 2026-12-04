import { sessionKey } from '@kiro-boss/hook-core';
import type { KiroEvent } from '@kiro-boss/protocol';
/**
 * Per-turn credits of this window's scored sessions. Pure: no `vscode` import.
 * A turn opens on a prompt and collects the model-weighted estimates of its events.
 * When Kiro's local record of that session exists, the estimate stays open until the
 * turn's real credits arrive and replace it; otherwise (or when none arrives in time)
 * the estimate becomes final. `settled` only ever counts final credits.
 */
export interface Settlement {
  /** Hook session id, as the world knows it. */
  sessionId: string;
  credits: number;
  /** Estimate of the turn that the real value replaces. */
  replaces: number;
}
interface Turn {
  start: number;
  last: number;
  estimate: number;
  state: 'open' | 'real' | 'estimate';
}
interface Session {
  sessionId: string;
  turns: Turn[];
}
/** An open estimate with no event and no real value for this long becomes final. */
export const TURN_SETTLE_MS = 10 * 60_000;
/** Clock skew allowed between the recorder's time and Kiro's record time. */
const SKEW_MS = 2_000;
const MAX_TURNS = 64;
const round4 = (n: number) => Math.round(n * 1e4) / 1e4;
export class CreditLedger {
  private readonly sessions = new Map<string, Session>();
  private settledValue = 0;
  private estimatedValue = 0;
  /** Final credits: real values plus estimates that no real value replaced. */
  get settled(): number {
    return round4(this.settledValue);
  }
  /** The final estimates in `settled` (no local record, or none arrived in time). */
  get estimated(): number {
    return round4(this.estimatedValue);
  }
  /** Estimates still waiting for their real value. */
  get open(): number {
    let sum = 0;
    for (const s of this.sessions.values()) for (const t of s.turns) if (t.state === 'open') sum += t.estimate;
    return round4(sum);
  }
  /** Notes one tagged event. `expectReal`: the session's local record exists. */
  note(event: KiroEvent, expectReal: boolean): void {
    if (event.scored === false || event.trigger === 'CreditUsage' || event.trigger === 'GitContribution') return;
    const key = sessionKey(event.sessionId);
    let session = this.sessions.get(key);
    if (!session) this.sessions.set(key, (session = { sessionId: event.sessionId, turns: [] }));
    let turn = session.turns.at(-1);
    if (!turn || event.trigger === 'UserPromptSubmit') {
      turn = { start: event.at, last: event.at, estimate: 0, state: expectReal ? 'open' : 'estimate' };
      session.turns.push(turn);
      if (session.turns.length > MAX_TURNS) session.turns.shift();
    }
    turn.last = Math.max(turn.last, event.at);
    const credits = event.credits ?? 0;
    if (credits <= 0) return;
    turn.estimate += credits;
    // Past its real value (or with none to come) an estimate is final at once.
    if (turn.state !== 'open') this.addEstimate(credits);
  }
  /**
   * Real credits of one turn of a local session. Returns what the world must change,
   * or null when the turn is not one of this window's (another window, or before it was seen).
   */
  settle(session: string, at: number, credits: number): Settlement | null {
    const s = this.sessions.get(sessionKey(session));
    if (!s) return null;
    let index = -1;
    for (let i = s.turns.length - 1; i >= 0; i--) {
      if (s.turns[i]!.start <= at + SKEW_MS) {
        index = i;
        break;
      }
    }
    if (index < 0) return null;
    for (let i = 0; i < index; i++) this.finalize(s.turns[i]!);
    const turn = s.turns[index]!;
    // A turn whose estimate was already final takes it back, so nothing counts twice.
    const replaces = turn.state === 'real' ? 0 : turn.estimate;
    if (turn.state === 'estimate') this.addEstimate(-turn.estimate);
    turn.state = 'real';
    turn.estimate = 0;
    this.settledValue += credits;
    return { sessionId: s.sessionId, credits: round4(credits), replaces: round4(replaces) };
  }
  /** Makes open estimates final once their turn has been quiet past TURN_SETTLE_MS. */
  expire(now: number): void {
    for (const s of this.sessions.values()) for (const t of s.turns) if (t.state === 'open' && now - t.last > TURN_SETTLE_MS) this.finalize(t);
  }
  private finalize(turn: Turn): void {
    if (turn.state !== 'open') return;
    turn.state = 'estimate';
    this.addEstimate(turn.estimate);
  }
  private addEstimate(credits: number): void {
    this.settledValue += credits;
    this.estimatedValue = Math.max(0, this.estimatedValue + credits);
  }
}
