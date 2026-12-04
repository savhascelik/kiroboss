import { describe, expect, it } from 'vitest';
import { creditText, creditTooltip } from './hud.js';
describe('credits readout', () => {
  it('shows what is left, and plainly how far over the allowance the month is', () => {
    const left = creditText({ used: 436.84, allowance: 1000, source: 'real' });
    expect(left).toMatchObject({ value: '563.2 left', sub: '436.8 of 1,000 used this month', over: false });
    expect(left.fill).toBeCloseTo(0.56316);
    const over = creditText({ used: 1012.4, allowance: 1000, source: 'mixed' });
    expect(over).toMatchObject({ value: '12.4 over', fill: 0, over: true });
    expect(over.sub).toBe('1,012.4 of 1,000 used · incl. estimate');
    expect(creditText({ used: 436, allowance: 100, source: 'estimated' }).value).toBe('336.0 over');
  });
  it('says where the numbers come from', () => {
    expect(creditTooltip({ used: 1, allowance: 1000, source: 'real' }, null)).toMatch(/local Kiro session records on this machine.*Other machines and the web are not included/);
    expect(creditTooltip({ used: 1, allowance: 1000, source: 'estimated' }, 'auto')).toMatch(/^Estimated credits/);
  });
});
