import { describe, expect, it } from 'vitest';
import {
  DUEL_CLASH,
  DUEL_RULES,
  DUEL_WEAPONS,
  isClientMessage,
  isServerMessage,
  PEAK_ATTACKS,
  strikesClash,
  type DuelSnapshot,
} from './index.js';

const duelId = 'dabc1234';
const opponent = { kind: 'ghost', handle: 'duel-champion-ghost', color: 'violet' } as const;
const start = { t: 'duel.start', duelId, seed: 42, you: 0, opponent } as const;
const spirit = { x: -1, z: 0, facing: 1.57, action: 'clash', hp: 90, charge: 2, harvests: 2 } as const;
const snapshot = (fx: unknown[]): unknown => ({
  tick: 400,
  countdown: 0,
  timeLeft: 50,
  spirits: [spirit, { ...spirit, x: 1 }],
  pumpkins: [],
  fx,
});

describe('duel weapon wire messages', () => {
  it('accepts duel requests, answers and bot calls with and without a weapon', () => {
    const ok = [
      { t: 'duel.request', to: 'pabc1234' },
      { t: 'duel.request', to: 'pabc1234', weapon: 'hammer' },
      { t: 'duel.answer', duelId, accept: true },
      { t: 'duel.answer', duelId, accept: true, weapon: 'daggers' },
      { t: 'duel.answer', duelId, accept: false, weapon: 'lance' },
      { t: 'duel.bot' },
      { t: 'duel.bot', weapon: 'crescent' },
    ];
    for (const m of ok) expect(isClientMessage(m), JSON.stringify(m)).toBe(true);
  });

  it('rejects unknown weapons and extra keys', () => {
    const bad = [
      { t: 'duel.request', to: 'pabc1234', weapon: 'sword' },
      { t: 'duel.answer', duelId, accept: true, weapon: 'sword' },
      { t: 'duel.bot', weapon: 'sword' },
      { t: 'duel.bot', weapon: null },
      { t: 'duel.bot', weapon: 'hammer', extra: 1 },
      { t: 'duel.request', to: 'pabc1234', weapons: ['hammer'] },
      { t: 'duel.answer', duelId, accept: true, style: 'blade' },
    ];
    for (const m of bad) expect(isClientMessage(m), JSON.stringify(m)).toBe(false);
  });

  it('accepts duel.start with and without weapons', () => {
    expect(isServerMessage(start)).toBe(true);
    expect(isServerMessage({ ...start, weapons: ['hammer', 'lance'] })).toBe(true);
  });

  it('rejects duel.start with a bad weapons pair', () => {
    expect(isServerMessage({ ...start, weapons: ['hammer'] })).toBe(false);
    expect(isServerMessage({ ...start, weapons: ['hammer', 'lance', 'daggers'] })).toBe(false);
    expect(isServerMessage({ ...start, weapons: ['hammer', 'sword'] })).toBe(false);
    expect(isServerMessage({ ...start, weapons: 'hammer' })).toBe(false);
  });
});

describe('duel snapshots with clash and peak attacks', () => {
  const state = (fx: unknown[]) => ({ t: 'duel.state', duelId, snapshot: snapshot(fx) });

  it('accepts the clash action and the clash and peak effects', () => {
    const fx = [{ kind: 'clash' }, { kind: 'peak', by: 1, charge: 3, hit: true }, { kind: 'peak', by: 0, charge: 1, hit: false }];
    expect(isServerMessage(state(fx))).toBe(true);
  });

  it('rejects peak charges outside 1..maxCharge and extra keys', () => {
    expect(isServerMessage(state([{ kind: 'peak', by: 0, charge: 0, hit: true }]))).toBe(false);
    expect(isServerMessage(state([{ kind: 'peak', by: 0, charge: DUEL_RULES.maxCharge + 1, hit: true }]))).toBe(false);
    expect(isServerMessage(state([{ kind: 'peak', by: 0, charge: 2 }]))).toBe(false);
    expect(isServerMessage(state([{ kind: 'clash', by: 0 }]))).toBe(false);
  });

  it('accepts the wind-up and dodge actions and the dodge effect', () => {
    const snap = snapshot([{ kind: 'dodge', by: 1, perfect: true }, { kind: 'dodge', by: 0, perfect: false }]) as DuelSnapshot;
    snap.spirits = [{ ...spirit, action: 'windup' }, { ...spirit, x: 1, action: 'dodge' }];
    expect(isServerMessage({ t: 'duel.state', duelId, snapshot: snap })).toBe(true);
  });

  it('rejects a dodge effect without perfect, with a bad side or an extra key', () => {
    expect(isServerMessage(state([{ kind: 'dodge', by: 0 }]))).toBe(false);
    expect(isServerMessage(state([{ kind: 'dodge', by: 2, perfect: true }]))).toBe(false);
    expect(isServerMessage(state([{ kind: 'dodge', by: 0, perfect: 1 }]))).toBe(false);
    expect(isServerMessage(state([{ kind: 'dodge', by: 0, perfect: true, x: 1 }]))).toBe(false);
  });

  it('keeps the typed snapshot shape', () => {
    const typed: DuelSnapshot = snapshot([{ kind: 'clash' }]) as DuelSnapshot;
    expect(typed.spirits[0].action).toBe('clash');
  });
});

describe('shared duel weapon rules', () => {
  it('keeps the crescent blade equal to the old duel rules', () => {
    expect(DUEL_WEAPONS.crescent).toEqual({
      damage: DUEL_RULES.strikeDamage,
      reach: DUEL_RULES.strikeReach,
      cooldown: DUEL_RULES.strikeCooldown,
    });
    expect(PEAK_ATTACKS.crescent.damagePerCharge).toBe(DUEL_RULES.frostDamagePerCharge);
    expect(PEAK_ATTACKS.crescent.range).toBe(DUEL_RULES.frostRange);
    expect(PEAK_ATTACKS.daggers.hits).toBe(3);
  });

  it('clashes strikes that start within the window', () => {
    expect(strikesClash(100, 100)).toBe(true);
    expect(strikesClash(100, 100 + DUEL_CLASH.windowTicks)).toBe(true);
    expect(strikesClash(100 + DUEL_CLASH.windowTicks + 1, 100)).toBe(false);
  });
});
