import { describe, expect, it } from 'vitest';
import { FramePacer, FULL_FPS, IDLE_FPS, performanceFor } from './pacing.js';

const FRAME = 1000 / 60;

function rendered(pacer: FramePacer, frames: number): number {
  let count = 0;
  for (let i = 0; i < frames; i++) if (pacer.shouldRender(i * FRAME)) count++;
  return count;
}

describe('performanceFor', () => {
  it('keeps bloom only for the full tab on mains', () => {
    expect(performanceFor({ fullTab: true, onBattery: false })).toEqual({ bloom: true, maxPixelRatio: 2 });
    expect(performanceFor({ fullTab: false, onBattery: false })).toEqual({ bloom: false, maxPixelRatio: 1.5 });
    expect(performanceFor({ fullTab: true, onBattery: true })).toEqual({ bloom: false, maxPixelRatio: 1 });
  });
});

describe('FramePacer', () => {
  it('renders every frame when focused and visible', () => {
    const pacer = new FramePacer();
    expect(pacer.targetFps).toBe(FULL_FPS);
    expect(rendered(pacer, 120)).toBe(120);
  });

  it('renders about every second frame when unfocused', () => {
    const pacer = new FramePacer();
    pacer.focused = false;
    expect(pacer.targetFps).toBe(IDLE_FPS);
    expect(rendered(pacer, 120)).toBe(60);
  });

  it('renders about every second frame when hidden', () => {
    const pacer = new FramePacer();
    pacer.hidden = true;
    expect(rendered(pacer, 120)).toBe(60);
  });
});
