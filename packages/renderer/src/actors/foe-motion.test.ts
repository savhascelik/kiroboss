import { describe, expect, it } from 'vitest';
import { FoeJolt, JOLT_PEAK } from './foe-motion.js';
describe('FoeJolt', () => {
  it('pushes back along the hit, peaks near 0.35 x strength and settles within 0.6 s', () => {
    for (const strength of [1, 1.6]) {
      const jolt = new FoeJolt();
      jolt.hit(0, 2, strength);
      let peak = 0;
      let t = 0;
      while (t < 0.6 - 1e-9) {
        const f = jolt.update(1 / 60);
        t += 1 / 60;
        expect(f.dx).toBeCloseTo(0, 9);
        expect(f.dz).toBeGreaterThanOrEqual(-1e-6);
        peak = Math.max(peak, f.dz);
      }
      expect(peak).toBeGreaterThan(JOLT_PEAK * strength * 0.9);
      expect(peak).toBeLessThan(JOLT_PEAK * strength * 1.1);
      const end = jolt.update(0);
      expect(Math.hypot(end.dx, end.dz)).toBeLessThan(0.01);
    }
  });
  it('keeps the squash in bounds and recovers it within 0.35 s', () => {
    const jolt = new FoeJolt();
    jolt.hit(1, 0, 1.6);
    jolt.hit(1, 0, 1.6);
    for (let i = 0; i < 30; i++) {
      const f = jolt.update(1 / 60);
      expect(f.squashY).toBeGreaterThanOrEqual(0.78 - 1e-9);
      expect(f.squashY).toBeLessThanOrEqual(1);
      expect(f.squashXZ).toBeGreaterThanOrEqual(1);
      expect(f.squashXZ).toBeLessThanOrEqual(1.12 + 1e-9);
      if ((i + 1) / 60 >= 0.35 + 1e-9) {
        expect(f.squashY).toBe(1);
        expect(f.squashXZ).toBe(1);
      }
    }
  });
  it('rests untouched before any hit and survives a long frame', () => {
    const jolt = new FoeJolt();
    expect(jolt.update(0.016)).toEqual({ dx: 0, dz: 0, squashY: 1, squashXZ: 1 });
    jolt.hit(0, 1, 1);
    const f = jolt.update(0.1);
    expect(Number.isFinite(f.dz)).toBe(true);
    expect(f.dz).toBeLessThan(JOLT_PEAK * 1.1);
  });
});
