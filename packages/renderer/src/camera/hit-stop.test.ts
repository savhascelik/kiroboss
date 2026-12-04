import type { FxEvent } from '@kiro-boss/game-engine';
import { describe, expect, it } from 'vitest';
import { HIT_STOP_SCALE, HitStop, hitStopFrames } from './hit-stop.js';
type StrikeFx = Extract<FxEvent, { type: 'strike' }>;
function strike(over: Partial<StrikeFx> = {}): StrikeFx {
  return { type: 'strike', heroId: 1, foeId: 2, style: 'blade', x: 0, z: 0, facing: 0, crit: false, weapon: 'crescent', technique: 'basic', combo: 0, ...over };
}
describe('hitStopFrames', () => {
  it('holds heavy hits longest and quick daggers shortest', () => {
    expect(hitStopFrames(strike({ crit: true }), false)).toBe(4);
    expect(hitStopFrames(strike({ combo: 2 }), false)).toBe(4);
    expect(hitStopFrames(strike({ weapon: 'hammer', style: 'nova' }), false)).toBe(4);
    expect(hitStopFrames(strike({ weapon: 'daggers', style: 'swift' }), false)).toBe(2);
    expect(hitStopFrames(strike(), false)).toBe(3);
    expect(hitStopFrames(strike({ weapon: 'lance', style: 'lance', combo: 1 }), false)).toBe(3);
  });
  it('never stops the screen for a remote spirit', () => {
    expect(hitStopFrames(strike({ crit: true }), true)).toBe(0);
  });
});
describe('HitStop', () => {
  it('nearly freezes inside the window and runs at full speed after', () => {
    const stop = new HitStop();
    expect(stop.scale(0)).toBe(1);
    stop.trigger(3, 10);
    expect(stop.scale(10)).toBe(HIT_STOP_SCALE);
    expect(stop.scale(10 + 2.9 / 60)).toBe(HIT_STOP_SCALE);
    expect(stop.scale(10 + 3.1 / 60)).toBe(1);
  });
  it('caps a retrigger at four frames from now', () => {
    const stop = new HitStop();
    stop.trigger(4, 0);
    stop.trigger(4, 1 / 60);
    stop.trigger(4, 2 / 60);
    expect(stop.scale(2 / 60 + 3.9 / 60)).toBe(HIT_STOP_SCALE);
    expect(stop.scale(2 / 60 + 4.1 / 60)).toBe(1);
    stop.trigger(2, 2 / 60);
    expect(stop.scale(2 / 60 + 3.9 / 60)).toBe(HIT_STOP_SCALE);
    stop.trigger(0, 1);
    expect(stop.scale(1)).toBe(1);
  });
});
