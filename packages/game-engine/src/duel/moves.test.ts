import { DUEL_CLASH, DUEL_MOVES, DUEL_RULES, DUEL_WEAPONS, type DuelFx, type DuelSnapshot } from '@kiro-boss/protocol';
import { describe, expect, it } from 'vitest';
import { TICK } from '../tuning.js';
import type { FxEvent } from '../types.js';
import { constrain } from './moves.js';
import { DuelProjection } from './project.js';
import { DuelSim } from './sim.js';
import { createSpirit, stepSpirit, type DuelState } from './spirit.js';

const PLAY_TICKS = DUEL_RULES.countdownSeconds * 60;
/** A strike that winds up at tick W lands (or misses) at W + LAND. */
const LAND = DUEL_MOVES.windupTicks + DUEL_CLASH.windowTicks;

function play(sim: DuelSim, seconds: number, drive: (snap: DuelSnapshot, tick: number) => void): DuelSnapshot[] {
  const snaps: DuelSnapshot[] = [];
  let snap = sim.snapshot();
  for (let i = 0; i < seconds * 60 && !sim.result; i++) {
    if (sim.tickCount >= PLAY_TICKS) drive(snap, sim.tickCount);
    sim.tick();
    snap = sim.snapshot();
    snaps.push(snap);
  }
  return snaps;
}

/**
 * Side 0 chases a passive side 1 until its first wind-up at tick W. Side 1 dodges sideways
 * at tick W + dodgeAt (or never). Returns W and the snapshots.
 */
function firstStrike(dodgeAt: number | null) {
  const sim = new DuelSim({ seed: 8 });
  let windup = -1;
  const snaps = play(sim, 6, (snap, tick) => {
    if (tick === PLAY_TICKS) sim.input(1, { kind: 'aim', x: 10, z: 0 });
    else if (tick % 30 === 0) sim.input(1, { kind: 'frost' });
    if (windup < 0 && snap.spirits[0].action === 'windup') windup = snap.tick;
    if (windup < 0 && tick % 15 === 0) sim.input(0, { kind: 'aim', x: snap.spirits[1].x, z: snap.spirits[1].z });
    if (windup >= 0 && dodgeAt !== null && tick + 1 === windup + dodgeAt) {
      sim.input(1, { kind: 'dodge', x: snap.spirits[1].x, z: snap.spirits[1].z + 3 });
    }
  });
  expect(windup).toBeGreaterThan(PLAY_TICKS);
  const at = (tick: number) => snaps.find((s) => s.tick === tick)!;
  return { windup, at, landing: at(windup + LAND) };
}

const hitFrom = (snap: DuelSnapshot, side: 0 | 1) =>
  snap.fx.find((fx): fx is Extract<DuelFx, { kind: 'hit' }> => fx.kind === 'hit' && fx.from === side);
const dodgeFx = (snap: DuelSnapshot) => snap.fx.find((fx): fx is Extract<DuelFx, { kind: 'dodge' }> => fx.kind === 'dodge');

describe('duel wind-up and dodge', () => {
  it('winds up for windupTicks, then lands after the clash window', () => {
    const { windup, at, landing } = firstStrike(null);
    expect(at(windup + DUEL_MOVES.windupTicks - 1).spirits[0].action).toBe('windup');
    expect(at(windup + DUEL_MOVES.windupTicks).spirits[0].action).toBe('strike');
    expect(hitFrom(landing, 0)).toMatchObject({ damage: DUEL_WEAPONS.crescent.damage, frost: false });
    expect(landing.spirits[1].hp).toBe(DUEL_RULES.maxHp - DUEL_WEAPONS.crescent.damage);
  });

  it('makes a strike miss when the target dodges during the wind-up', () => {
    const { windup, at, landing } = firstStrike(5);
    expect(at(windup + 5).spirits[1].action).toBe('dodge');
    expect(at(windup + 5).spirits[0].action).toBe('windup');
    expect(dodgeFx(landing)).toEqual({ kind: 'dodge', by: 1, perfect: false });
    expect(hitFrom(landing, 0)).toBeUndefined();
    expect(landing.spirits[1].hp).toBe(DUEL_RULES.maxHp);
  });

  it('is perfect within perfectWindowTicks: the attacker staggers and takes the frost counter', () => {
    for (const before of [DUEL_MOVES.perfectWindowTicks, 0]) {
      const { windup, at, landing } = firstStrike(LAND - before);
      expect(dodgeFx(landing)).toEqual({ kind: 'dodge', by: 1, perfect: true });
      expect(hitFrom(landing, 0)).toBeUndefined();
      expect(hitFrom(landing, 1)).toEqual({ kind: 'hit', from: 1, damage: DUEL_MOVES.counterDamage, frost: true });
      expect(landing.spirits[0].hp).toBe(DUEL_RULES.maxHp - DUEL_MOVES.counterDamage);
      expect(landing.spirits[1].hp).toBe(DUEL_RULES.maxHp);
      expect(at(windup + LAND + 1).spirits[0].action).toBe('frozen');
      const afterFreeze = windup + LAND + Math.round(DUEL_MOVES.counterFreeze * 60) + 4;
      expect(at(afterFreeze).spirits[0].action).toBe('stagger');
    }
  });

  it('is a plain miss when begun 9 to 11 ticks before landing', () => {
    for (const before of [9, 10, 11]) {
      const { landing } = firstStrike(LAND - before);
      expect(dodgeFx(landing), `${before}`).toEqual({ kind: 'dodge', by: 1, perfect: false });
      expect(landing.fx.some((fx) => fx.kind === 'hit')).toBe(false);
      expect(landing.spirits.map((s) => s.hp)).toEqual([DUEL_RULES.maxHp, DUEL_RULES.maxHp]);
    }
  });

  it('does not stop a strike that already landed', () => {
    const { windup, at, landing } = firstStrike(LAND + 1);
    expect(hitFrom(landing, 0)).toBeDefined();
    expect(dodgeFx(landing)).toBeUndefined();
    expect(at(windup + LAND + 1).spirits[1].hp).toBe(DUEL_RULES.maxHp - DUEL_WEAPONS.crescent.damage);
  });
});

describe('duel move determinism', () => {
  it('replays the same seed and inputs, dodges included, into the same snapshots', () => {
    const run = () => {
      const sim = new DuelSim({ seed: 41, weapons: ['daggers', 'lance'] });
      return JSON.stringify(
        play(sim, 30, (snap, tick) => {
          const [a, b] = snap.spirits;
          if (tick % 20 === 0) sim.input(0, { kind: 'aim', x: b.x, z: b.z });
          if (tick % 25 === 0) sim.input(1, { kind: 'aim', x: a.x, z: a.z });
          if (tick % 47 === 0) sim.input(0, { kind: 'dodge', x: a.x + 2, z: a.z - 2 });
          if (tick % 53 === 0) sim.input(1, { kind: 'dodge', x: a.x, z: a.z });
        }),
      );
    };
    const first = run();
    expect(first).toContain('"kind":"dodge"');
    expect(run()).toBe(first);
  });

  it('gives a ghost vs auto duel the same dodges on every run', () => {
    const run = () => {
      const sim = new DuelSim({ seed: 12, ghost: 1 });
      const snaps = play(sim, 64, () => {});
      return snaps.flatMap((s) => s.fx.filter((fx) => fx.kind === 'dodge').map((fx) => ({ tick: s.tick, fx })));
    };
    const first = run();
    expect(first.length).toBeGreaterThanOrEqual(1);
    expect(run()).toEqual(first);
  });
});

describe('duel spacing', () => {
  it('keeps at least reach away and sidesteps while the strike cools down', () => {
    const spirits: DuelState['spirits'] = [createSpirit(0, null, 0, 'crescent'), createSpirit(1, null, 0, 'crescent')];
    spirits[0].x = 0;
    spirits[1].x = 1.2;
    const [me, foe] = spirits;
    const state: DuelState = { tick: 300, time: 5, rng: { seed: 1 }, spirits, pumpkins: [], nextPumpkinId: 1, spawnT: 1, fx: [], result: null };
    me.intent = { kind: 'opponent' };
    me.strikeCd = 0.9;
    const gap = () => Math.hypot(foe.x - me.x, foe.z - me.z);
    let outside = false;
    let minGap = Infinity;
    let maxGap = 0;
    let ticks = 0;
    while (me.strikeCd > 0 && ticks++ < 120) {
      state.tick += 1;
      state.time = state.tick * TICK;
      stepSpirit(state, me, TICK);
      stepSpirit(state, foe, TICK);
      constrain(state, TICK);
      if (gap() >= me.reach) outside = true;
      if (outside) minGap = Math.min(minGap, gap());
      maxGap = Math.max(maxGap, gap());
    }
    expect(outside).toBe(true);
    expect(minGap).toBeGreaterThanOrEqual(me.reach);
    expect(maxGap).toBeLessThanOrEqual(me.reach * DUEL_MOVES.spacing + 0.1);
    expect(Math.abs(me.z)).toBeGreaterThan(0.5);
    for (let i = 0; i < 60 && me.action !== 'windup'; i++) {
      state.tick += 1;
      state.time = state.tick * TICK;
      stepSpirit(state, me, TICK);
    }
    expect(me.action).toBe('windup');
  });
});

describe('duel dodge projection', () => {
  const opponent = { handle: 'mira', name: '@mira', color: 'amber', ghost: false } as const;
  const seen = (fx: DuelFx[]) => {
    const base = new DuelSim({ seed: 9 });
    base.runFor(6);
    const view = new DuelProjection(9, 0, opponent, ['crescent', 'crescent']);
    const snap = base.snapshot();
    view.apply({ ...snap, spirits: [{ ...snap.spirits[0], action: 'windup' }, { ...snap.spirits[1], action: 'dodge' }], fx });
    view.step(TICK);
    return { events: view.world.fx.map((r) => r.fx), view };
  };

  it('turns a perfect dodge into a field dodge and the PERFECT headline', () => {
    const { events, view } = seen([{ kind: 'dodge', by: 1, perfect: true }]);
    const dodge = events.find((fx): fx is Extract<FxEvent, { type: 'dodge' }> => fx.type === 'dodge');
    expect(dodge).toMatchObject({ heroId: view.heroFor(1).id, perfect: true, player: false });
    expect(events.filter((fx) => fx.type === 'headline').map((fx) => (fx.type === 'headline' ? fx.word : ''))).toEqual(['PERFECT']);
    expect(view.heroFor(0).action).toBe('strike');
    expect(view.heroFor(1).action).toBe('dodge');
  });

  it('shows a plain dodge without a headline', () => {
    const { events } = seen([{ kind: 'dodge', by: 0, perfect: false }]);
    expect(events.some((fx) => fx.type === 'dodge' && !fx.perfect)).toBe(true);
    expect(events.some((fx) => fx.type === 'headline')).toBe(false);
  });
});
