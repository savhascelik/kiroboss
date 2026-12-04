import type { WeaponFamily } from '@kiro-boss/protocol';
import { describe, expect, it } from 'vitest';
import { bodyMotion } from './body-motion.js';
const FAMILIES: WeaponFamily[] = ['hammer', 'crescent', 'daggers', 'lance'];
/** The engine's hit points as shares of the swing, one per strike style. */
const HITS = [0.35, 0.4, 0.45, 0.5];
describe('bodyMotion', () => {
  it('is all zeros outside a strike', () => {
    for (const family of FAMILIES) expect(bodyMotion(family, -1, 0.4)).toEqual({ twist: 0, lean: 0, squash: 0, arms: 0 });
  });
  it('winds up against the strike direction', () => {
    for (const family of FAMILIES) {
      for (const hitAt of HITS) {
        const windUp = bodyMotion(family, hitAt * 0.9, hitAt).twist;
        const strike = bodyMotion(family, hitAt + 0.15, hitAt).twist;
        expect(windUp).toBeLessThan(0);
        expect(strike).toBeGreaterThan(0);
      }
    }
  });
  it('grows the arms in, holds them through the hit and melts them by the end', () => {
    for (const family of FAMILIES) {
      for (const hitAt of HITS) {
        expect(bodyMotion(family, 0, hitAt).arms).toBe(0);
        expect(bodyMotion(family, hitAt, hitAt).arms).toBe(1);
        expect(bodyMotion(family, 1, hitAt).arms).toBeLessThan(0.05);
      }
    }
  });
  it('moves smoothly from one sample to the next', () => {
    for (const family of FAMILIES) {
      for (const hitAt of HITS) {
        let prev = bodyMotion(family, 0, hitAt);
        for (let i = 1; i <= 100; i++) {
          const next = bodyMotion(family, i / 100, hitAt);
          for (const key of ['twist', 'lean', 'squash', 'arms'] as const) expect(Math.abs(next[key] - prev[key])).toBeLessThan(0.1);
          prev = next;
        }
      }
    }
  });
});
