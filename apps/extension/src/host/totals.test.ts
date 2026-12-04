import { describe, expect, it } from 'vitest';
import { addReport, isScoreTotals, nextSubmission, SUBMIT_MAX_CREDITS, SUBMIT_MAX_POINTS } from './totals.js';

describe('addReport', () => {
  it('adds the delta since the last report', () => {
    const t1 = addReport({ points: 100, credits: 5 }, null, { code: 40, credits: 2 });
    expect(t1).toEqual({ points: 140, credits: 7 });
    expect(addReport(t1, { code: 40, credits: 2 }, { code: 70, credits: 2.5 })).toEqual({ points: 170, credits: 7.5 });
  });
  it('counts a reset world whole instead of subtracting', () => {
    expect(addReport({ points: 100, credits: 5 }, { code: 80, credits: 4 }, { code: 10, credits: 1 })).toEqual({ points: 110, credits: 6 });
  });
  it('changes nothing for a repeated report', () => {
    expect(addReport({ points: 9, credits: 1 }, { code: 3, credits: 1 }, { code: 3, credits: 1 })).toEqual({ points: 9, credits: 1 });
  });
});

describe('nextSubmission', () => {
  it('returns null until something grew', () => {
    expect(nextSubmission({ points: 0, credits: 0 }, null)).toBeNull();
    expect(nextSubmission({ points: 5, credits: 1 }, { points: 5, credits: 1 })).toBeNull();
  });
  it('submits non-decreasing totals capped per submit', () => {
    expect(nextSubmission({ points: 50, credits: 2 }, null)).toEqual({ points: 50, credits: 2 });
    const big = nextSubmission({ points: 90_000, credits: 9_000 }, { points: 1_000, credits: 10 });
    expect(big).toEqual({ points: 1_000 + SUBMIT_MAX_POINTS, credits: 10 + SUBMIT_MAX_CREDITS });
  });
  it('validates stored totals', () => {
    expect(isScoreTotals({ points: 1, credits: 0 })).toBe(true);
    expect(isScoreTotals({ points: -1, credits: 0 })).toBe(false);
    expect(isScoreTotals(null)).toBe(false);
  });
});
