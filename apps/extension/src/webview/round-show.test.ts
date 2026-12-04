import type { RoundSummary } from '@kiro-boss/game-engine';
import { describe, expect, it } from 'vitest';
import { summaryLines } from './round-show.js';
const summary: RoundSummary = {
  round: 3,
  code: 41.6,
  credits: 2.4,
  efficiency: 1733.3,
  bestCombo: 7,
  harvests: 12,
  best: null,
  grade: 'B',
  perfectDodges: 0,
  hitsTaken: 0,
  codeRecovered: 0,
  essence: 0,
};
describe('summaryLines', () => {
  it('lists this round Code, efficiency per 100 credits, the best combo, the grade and perfect dodges', () => {
    expect(summaryLines(summary)).toEqual([
      { label: 'Code this round', value: '42' },
      { label: 'Efficiency', value: '1,733 per 100 credits' },
      { label: 'Best combo', value: '7' },
      { label: 'Grade', value: 'B' },
      { label: 'Perfect dodges', value: '0' },
    ]);
  });
  it('shows a dash when the round spent no credits', () => {
    const lines = summaryLines({ ...summary, code: 0, credits: 0, efficiency: null, bestCombo: 0 });
    expect(lines.map((l) => l.value)).toEqual(['0', '–', '0', 'B', '0']);
  });
  it('shows an S grade with its perfect dodges, and never lists essence', () => {
    const lines = summaryLines({ ...summary, grade: 'S', perfectDodges: 1234, essence: 40 });
    expect(lines.slice(3)).toEqual([
      { label: 'Grade', value: 'S' },
      { label: 'Perfect dodges', value: '1,234' },
    ]);
    expect(lines.some((l) => /essence/i.test(l.label))).toBe(false);
  });
});
