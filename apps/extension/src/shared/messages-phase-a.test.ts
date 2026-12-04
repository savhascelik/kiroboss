import { WEAPON_FAMILIES } from '@kiro-boss/protocol';
import { describe, expect, it } from 'vitest';
import { isHostMessage, isWebviewMessage, type InitState } from './messages.js';
const init: InitState = {
  version: '1.0.0',
  credits: { used: 0, allowance: 1000, source: 'estimated' },
  model: null,
  muted: true,
  demo: false,
  setup: { status: 'untrusted' },
  online: { status: 'off' },
  windows: [],
  fullTab: true,
  whispers: true,
};
describe('whisper setting', () => {
  it('needs a boolean whispers flag in init', () => {
    expect(isHostMessage({ type: 'init', state: init })).toBe(true);
    expect(isHostMessage({ type: 'init', state: { ...init, whispers: false } })).toBe(true);
    const { whispers: _drop, ...without } = init;
    expect(isHostMessage({ type: 'init', state: without })).toBe(false);
    expect(isHostMessage({ type: 'init', state: { ...init, whispers: 'on' } })).toBe(false);
  });
  it('accepts the whispers message and nothing looser', () => {
    expect(isHostMessage({ type: 'whispers', on: true })).toBe(true);
    expect(isHostMessage({ type: 'whispers', on: false })).toBe(true);
    for (const bad of [{ type: 'whispers' }, { type: 'whispers', on: 1 }, { type: 'whispers', on: true, word: 'write' }]) {
      expect(isHostMessage(bad), JSON.stringify(bad)).toBe(false);
    }
  });
});
describe('window refs with folder labels', () => {
  it('accepts a basename, null or no folder', () => {
    const windows = [{ windowId: 'w1' }, { windowId: 'w2', folder: null }, { windowId: 'w3', folder: 'kiro-boss' }, { windowId: 'w4', folder: 'a'.repeat(64) }];
    expect(isHostMessage({ type: 'windows', windows })).toBe(true);
    expect(isHostMessage({ type: 'init', state: { ...init, windows } })).toBe(true);
  });
  it('rejects paths, empty or long labels and extra keys', () => {
    const bad = [
      { windowId: 'w1', folder: 'C:\\work\\app' },
      { windowId: 'w1', folder: '/home/a/app' },
      { windowId: 'w1', folder: '' },
      { windowId: 'w1', folder: 'a'.repeat(65) },
      { windowId: 'w1', folder: 7 },
      { windowId: 'w1', folder: 'app', cwd: 'C:/work/app' },
    ];
    for (const ref of bad) expect(isHostMessage({ type: 'windows', windows: [ref] }), JSON.stringify(ref)).toBe(false);
  });
});
describe('duel weapon choice', () => {
  const send = (message: unknown) => isWebviewMessage({ type: 'arenaSend', message });
  it('accepts every weapon family, and no weapon for older clients', () => {
    for (const weapon of WEAPON_FAMILIES) {
      expect(send({ t: 'duel.bot', weapon })).toBe(true);
      expect(send({ t: 'duel.request', to: 'pabc1234', weapon })).toBe(true);
      expect(send({ t: 'duel.answer', duelId: 'dabc1234', accept: true, weapon })).toBe(true);
    }
    expect(send({ t: 'duel.bot' })).toBe(true);
    expect(send({ t: 'duel.request', to: 'pabc1234' })).toBe(true);
    expect(send({ t: 'duel.answer', duelId: 'dabc1234', accept: false })).toBe(true);
  });
  it('rejects unknown weapons and extra keys', () => {
    const bad = [
      { t: 'duel.bot', weapon: 'sword' },
      { t: 'duel.bot', weapon: null },
      { t: 'duel.request', to: 'pabc1234', weapon: 'Hammer' },
      { t: 'duel.answer', duelId: 'dabc1234', accept: true, weapon: 3 },
      { t: 'duel.bot', weapon: 'hammer', folder: 'app' },
    ];
    for (const message of bad) expect(send(message), JSON.stringify(message)).toBe(false);
  });
});
