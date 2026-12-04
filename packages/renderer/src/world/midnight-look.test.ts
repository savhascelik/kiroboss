import { describe, expect, it } from 'vitest';
import { PALETTE } from '../palette.js';
import { FOG_DUSK, FOG_MIDNIGHT, MIDNIGHT_LIGHT, midnightLook, mixColor } from './midnight-look.js';

const blueShare = (c: number) => (c & 255) / Math.max(1, ((c >> 16) & 255) + ((c >> 8) & 255) + (c & 255));

describe('midnightLook', () => {
  it('is the autumn dusk at 0', () => {
    const look = midnightLook(0);
    expect(look.fogDensity).toBe(FOG_DUSK);
    expect(look.fogColor).toBe(PALETTE.fog);
    expect(look.sunColor).toBe(PALETTE.sunLight);
    expect(look.hemiColor).toBe(PALETTE.hemiSky);
    expect(look.lightScale).toBe(1);
  });

  it('is denser fog and cool blue light at 0.6 intensity at 1', () => {
    const look = midnightLook(1);
    expect(look.fogDensity).toBeCloseTo(0.05, 10);
    expect(FOG_MIDNIGHT).toBe(0.05);
    expect(look.sunColor).toBe(PALETTE.midnightLight);
    expect(look.hemiColor).toBe(PALETTE.midnightSky);
    expect(look.lightScale).toBeCloseTo(MIDNIGHT_LIGHT, 10);
    expect(MIDNIGHT_LIGHT).toBe(0.6);
    expect(blueShare(look.sunColor)).toBeGreaterThan(blueShare(PALETTE.sunLight));
  });

  it('changes monotonically with the amount', () => {
    let prev = midnightLook(0);
    for (let i = 1; i <= 20; i++) {
      const look = midnightLook(i / 20);
      expect(look.fogDensity).toBeGreaterThanOrEqual(prev.fogDensity);
      expect(look.lightScale).toBeLessThanOrEqual(prev.lightScale);
      expect(look.emberOpacity).toBeLessThanOrEqual(prev.emberOpacity);
      expect(blueShare(look.sunColor)).toBeGreaterThanOrEqual(blueShare(prev.sunColor) - 1e-9);
      prev = look;
    }
  });

  it('clamps out-of-range and non-finite amounts', () => {
    expect(midnightLook(-2)).toEqual(midnightLook(0));
    expect(midnightLook(5)).toEqual(midnightLook(1));
    expect(midnightLook(Number.NaN)).toEqual(midnightLook(0));
  });

  it('mixes colors per channel', () => {
    expect(mixColor(0x000000, 0xffffff, 0.5)).toBe(0x808080);
    expect(mixColor(0x102030, 0x102030, 0.7)).toBe(0x102030);
  });
});
