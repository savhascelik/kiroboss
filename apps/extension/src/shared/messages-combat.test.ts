import { describe, expect, it } from 'vitest';
import { isHostMessage, isWebviewMessage } from './messages.js';

const duelId = 'dabc1234';
const spirit = { x: -1, z: 0, facing: 1.57, action: 'windup', hp: 92, charge: 1, harvests: 1 } as const;
const snapshot = (fx: unknown[]) => ({
  tick: 420,
  countdown: 0,
  timeLeft: 48,
  spirits: [spirit, { ...spirit, x: 1, action: 'dodge' }],
  pumpkins: [],
  fx,
});
const arena = (fx: unknown[]) => ({ type: 'arena', message: { t: 'duel.state', duelId, snapshot: snapshot(fx) } });

describe('duel dodge across host and webview', () => {
  const send = (input: unknown) => isWebviewMessage({ type: 'arenaSend', message: { t: 'duel.input', duelId, input } });

  it('lets the webview send a dodge duel input', () => {
    expect(send({ kind: 'dodge', x: 2.5, z: -1 })).toBe(true);
  });

  it('rejects dodge inputs with extra keys, missing or out-of-range coordinates', () => {
    for (const input of [{ kind: 'dodge', x: 1, z: 1, power: 2 }, { kind: 'dodge', x: 1 }, { kind: 'dodge', x: 1, z: 999 }, { kind: 'roll', x: 1, z: 1 }]) {
      expect(send(input), JSON.stringify(input)).toBe(false);
    }
    expect(isWebviewMessage({ type: 'arenaSend', message: { t: 'duel.input', duelId, input: { kind: 'dodge', x: 1, z: 1 } }, extra: 1 })).toBe(false);
  });

  it('lets the host forward duel state with the wind-up and dodge actions and dodge effects', () => {
    expect(isHostMessage(arena([{ kind: 'dodge', by: 1, perfect: true }, { kind: 'hit', from: 1, damage: 8, frost: true }]))).toBe(true);
    expect(isHostMessage(arena([{ kind: 'dodge', by: 0, perfect: false }]))).toBe(true);
  });

  it('rejects a dodge effect without perfect or with extra keys', () => {
    expect(isHostMessage(arena([{ kind: 'dodge', by: 1 }]))).toBe(false);
    expect(isHostMessage(arena([{ kind: 'dodge', by: 1, perfect: true, damage: 3 }]))).toBe(false);
  });
});
