import type { KiroEvent } from '@kiro-boss/protocol';
import { describe, expect, it } from 'vitest';
import { CreditLedger, TURN_SETTLE_MS } from './credit-ledger.js';
import { creditView, CreditMonth, resetStart } from './credit-month.js';
const ev = (at: number, trigger: KiroEvent['trigger'], credits: number, extra: Partial<KiroEvent> = {}): KiroEvent => ({ v: 1, at, trigger, sessionId: 'sess_a', credits, origin: 'self', scored: true, ...extra });
function turn(ledger: CreditLedger, at: number, expectReal = true): void {
  ledger.note(ev(at, 'UserPromptSubmit', 2.2), expectReal);
  ledger.note(ev(at + 1000, 'PostToolUse', 0.44), expectReal);
  ledger.note(ev(at + 2000, 'Stop', 0), expectReal);
}
describe('CreditLedger', () => {
  it('keeps an estimate open until the real value replaces it', () => {
    const ledger = new CreditLedger();
    turn(ledger, 10_000);
    expect(ledger.open).toBeCloseTo(2.64);
    expect(ledger.settled).toBe(0);
    expect(ledger.settle('a', 12_500, 0.76)).toEqual({ sessionId: 'sess_a', credits: 0.76, replaces: 2.64 });
    expect(ledger.open).toBe(0);
    expect(ledger.settled).toBeCloseTo(0.76);
    expect(ledger.estimated).toBe(0);
  });
  it('matches a late real value to its own turn, not the next one', () => {
    const ledger = new CreditLedger();
    turn(ledger, 10_000);
    turn(ledger, 20_000);
    expect(ledger.settle('a', 12_500, 1)?.replaces).toBeCloseTo(2.64);
    expect(ledger.open).toBeCloseTo(2.64);
    expect(ledger.settle('a', 22_500, 0.5)?.replaces).toBeCloseTo(2.64);
    expect(ledger.settled).toBeCloseTo(1.5);
  });
  it('makes estimates final without a local record, or when no real value comes in time', () => {
    const ledger = new CreditLedger();
    turn(ledger, 10_000, false);
    expect(ledger.settled).toBeCloseTo(2.64);
    expect(ledger.estimated).toBeCloseTo(2.64);
    turn(ledger, 20_000);
    ledger.expire(22_000 + TURN_SETTLE_MS - 1);
    expect(ledger.open).toBeCloseTo(2.64);
    ledger.expire(22_000 + TURN_SETTLE_MS + 1);
    expect(ledger.open).toBe(0);
    expect(ledger.settled).toBeCloseTo(5.28);
  });
  it('takes back a final estimate when its real value arrives after all, so nothing counts twice', () => {
    const ledger = new CreditLedger();
    turn(ledger, 10_000, false);
    expect(ledger.settle('a', 12_500, 0.9)).toEqual({ sessionId: 'sess_a', credits: 0.9, replaces: 2.64 });
    expect(ledger.settled).toBeCloseTo(0.9);
    expect(ledger.estimated).toBe(0);
  });
  it('ignores other windows, unscored events and turns from before it saw the session', () => {
    const ledger = new CreditLedger();
    expect(ledger.settle('a', 5, 1)).toBeNull();
    ledger.note(ev(10_000, 'UserPromptSubmit', 1, { scored: false, origin: 'other' }), true);
    expect(ledger.settle('a', 10_500, 1)).toBeNull();
    turn(ledger, 10_000);
    expect(ledger.settle('a', 1_000, 1)).toBeNull();
    expect(ledger.settle('b', 12_000, 1)).toBeNull();
  });
});
describe('monthly credits', () => {
  it('finds the start of the allowance period, clamping short months', () => {
    expect(resetStart(new Date(2026, 11, 4, 12).getTime(), 1)).toBe(new Date(2026, 11, 1).getTime());
    expect(resetStart(new Date(2026, 11, 4, 12).getTime(), 15)).toBe(new Date(2026, 10, 15).getTime());
    expect(resetStart(new Date(2026, 2, 10).getTime(), 31)).toBe(new Date(2026, 1, 28).getTime());
    expect(resetStart(new Date(2026, 0, 3).getTime(), 5)).toBe(new Date(2025, 11, 5).getTime());
  });
  it('sums only usage since the reset', () => {
    const month = new CreditMonth();
    month.add(100, 5);
    month.add(200, 1.5);
    expect(month.used(150)).toBe(1.5);
  });
  it('labels real, mixed and estimated numbers and never clamps the used total', () => {
    expect(creditView({ monthReal: 1012.345, open: 0, estimated: 0, available: true, allowance: 1000 })).toEqual({ used: 1012.35, allowance: 1000, source: 'real' });
    expect(creditView({ monthReal: 436, open: 2.2, estimated: 0, available: true, allowance: 1000 }).source).toBe('mixed');
    expect(creditView({ monthReal: 9, open: 2.2, estimated: 1, available: false, allowance: 1000 })).toEqual({ used: 3.2, allowance: 1000, source: 'estimated' });
  });
});
