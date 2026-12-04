import { isDuelInput } from '@kiro-boss/protocol';
import { describe, expect, it } from 'vitest';
import { DUEL_AIM_LIMIT, dodgeCommand } from './scene-input.js';

const hero = { pos: { x: 3, z: -2 } };

describe('dodgeCommand', () => {
  it('dodges toward the ground point under the pointer', () => {
    expect(dodgeCommand({ x: 1.5, z: 4 }, hero)).toEqual({ x: 1.5, z: 4 });
  });
  it('falls back to the hero spot without a pointer, and gives nothing without either', () => {
    expect(dodgeCommand(null, hero)).toEqual({ x: 3, z: -2 });
    expect(dodgeCommand(null, null)).toBeNull();
    expect(dodgeCommand({ x: Number.NaN, z: 0 }, null)).toBeNull();
  });
  it('clamps duel dodges to coordinates the wire guard accepts', () => {
    const far = dodgeCommand({ x: 1e4, z: -1e4 }, hero, DUEL_AIM_LIMIT)!;
    expect(far).toEqual({ x: DUEL_AIM_LIMIT, z: -DUEL_AIM_LIMIT });
    expect(isDuelInput({ kind: 'dodge', ...far })).toBe(true);
  });
});
