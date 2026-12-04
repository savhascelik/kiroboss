import {
  DUEL_RULES,
  DUEL_WEAPONS,
  duelDamage,
  ghostWeapon,
  PEAK_ATTACKS,
  styleForWeapon,
  type DuelFx,
  type DuelSnapshot,
  type DuelStartMessage,
  type WeaponFamily,
} from '@kiro-boss/protocol';
import { describe, expect, it } from 'vitest';
import type { FxEvent } from '../types.js';
import { createRemoteDuel } from './session.js';
import { DuelSim } from './sim.js';
import { createSpirit, type DuelState } from './spirit.js';
import { releasePeak } from './strikes.js';

const PLAY_TICKS = DUEL_RULES.countdownSeconds * 60;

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

/** Side 1 walks away and keeps sending charge-less frost, so the auto brain never takes over. */
function passive(sim: DuelSim, tick: number): void {
  if (tick === PLAY_TICKS) sim.input(1, { kind: 'aim', x: 10, z: 0 });
  else if (tick % 30 === 0) sim.input(1, { kind: 'frost' });
}

const hits = (snaps: DuelSnapshot[]) =>
  snaps.flatMap((s) => s.fx).filter((fx): fx is Extract<DuelFx, { kind: 'hit' }> => fx.kind === 'hit');

describe('duel weapons', () => {
  it('honors the chosen weapons and gives the ghost its seeded one', () => {
    expect(new DuelSim({ seed: 4, weapons: ['hammer', 'lance'] }).weapons).toEqual(['hammer', 'lance']);
    expect(new DuelSim({ seed: 4, ghost: 1 }).weapons).toEqual(['crescent', ghostWeapon(4)]);
    expect(new DuelSim({ seed: 4 }).weapons).toEqual(['crescent', 'crescent']);
  });

  it('scales a landed strike by the rock-paper-scissors edge', () => {
    const firstHit = (weapons: [WeaponFamily, WeaponFamily]) => {
      const sim = new DuelSim({ seed: 8, weapons });
      const snaps = play(sim, 20, (snap, tick) => {
        passive(sim, tick);
        if (tick % 15 === 0) sim.input(0, { kind: 'aim', x: snap.spirits[1].x, z: snap.spirits[1].z });
      });
      return hits(snaps).find((h) => h.from === 0)!;
    };
    expect(firstHit(['lance', 'daggers']).damage).toBe(duelDamage(DUEL_WEAPONS.lance.damage, 'lance', 'daggers'));
    expect(firstHit(['lance', 'daggers']).damage).toBe(7.2);
    expect(firstHit(['daggers', 'lance']).damage).toBe(duelDamage(DUEL_WEAPONS.daggers.damage, 'daggers', 'lance'));
    expect(firstHit(['crescent', 'hammer']).damage).toBe(DUEL_WEAPONS.crescent.damage);
  });

  it('locks weapons on a mutual strike: no damage, both pushed apart', () => {
    const sim = new DuelSim({ seed: 31, weapons: ['crescent', 'crescent'] });
    let gapBefore = 0;
    let clashAt = -1;
    const snaps = play(sim, 12, (snap) => {
      if (clashAt >= 0) return;
      if (snap.fx.some((fx) => fx.kind === 'clash')) {
        clashAt = snap.tick;
        return;
      }
      const [a, b] = snap.spirits;
      gapBefore = Math.hypot(b.x - a.x, b.z - a.z);
      sim.input(0, { kind: 'aim', x: b.x, z: b.z });
      sim.input(1, { kind: 'aim', x: a.x, z: a.z });
    });
    const index = snaps.findIndex((s) => s.fx.some((fx) => fx.kind === 'clash'));
    expect(index).toBeGreaterThanOrEqual(0);
    const at = snaps[index]!;
    expect(at.spirits.map((s) => s.action)).toEqual(['clash', 'clash']);
    expect(at.spirits.map((s) => s.hp)).toEqual([DUEL_RULES.maxHp, DUEL_RULES.maxHp]);
    expect(hits(snaps.slice(0, index + 1))).toEqual([]);
    const gapAfter = Math.hypot(at.spirits[1].x - at.spirits[0].x, at.spirits[1].z - at.spirits[0].z);
    expect(gapAfter).toBeGreaterThan(gapBefore + 1);
  });

  it('replays the same seed, weapons and inputs into the same snapshots', () => {
    const run = () => {
      const sim = new DuelSim({ seed: 77, ghost: 1, weapons: ['daggers', 'hammer'] });
      return JSON.stringify(
        play(sim, 40, (snap, tick) => {
          if (tick % 20 === 0) sim.input(0, { kind: 'aim', x: snap.spirits[1].x, z: snap.spirits[1].z });
          if (tick % 90 === 0) sim.input(0, { kind: 'frost' });
        }),
      );
    };
    expect(run()).toBe(run());
  });
});

function duelState(a: WeaponFamily, b: WeaponFamily, gap: number): DuelState {
  const spirits: DuelState['spirits'] = [createSpirit(0, null, 0, a), createSpirit(1, null, 0, b)];
  spirits[0].x = 0;
  spirits[1].x = gap;
  return { tick: 300, time: 5, rng: { seed: 1 }, spirits, pumpkins: [], nextPumpkinId: 1, spawnT: 1, fx: [], result: null };
}

describe('peak attacks', () => {
  it('splits the daggers chain over three hits worth damage x charge x edge', () => {
    const state = duelState('daggers', 'hammer', 4);
    state.spirits[0].charge = 2;
    releasePeak(state, state.spirits[0]);
    expect(state.fx[0]).toEqual({ kind: 'peak', by: 0, charge: 2, hit: true });
    const chain = state.fx.filter((fx): fx is Extract<DuelFx, { kind: 'hit' }> => fx.kind === 'hit');
    expect(chain).toHaveLength(3);
    expect(chain.every((h) => h.frost && h.from === 0)).toBe(true);
    const total = PEAK_ATTACKS.daggers.damagePerCharge * 2 * 1.2;
    expect(chain.reduce((sum, h) => sum + h.damage, 0)).toBeCloseTo(total, 6);
    expect(state.spirits[1].hp).toBeCloseTo(DUEL_RULES.maxHp - total, 6);
    expect(state.spirits[1].frozen).toBeCloseTo(PEAK_ATTACKS.daggers.freezePerCharge * 2);
    expect(state.spirits[0].charge).toBe(0);
  });

  it('misses out of range and keeps the crescent equal to the old frost release', () => {
    const far = duelState('hammer', 'crescent', PEAK_ATTACKS.hammer.range + 0.5);
    far.spirits[0].charge = 3;
    releasePeak(far, far.spirits[0]);
    expect(far.fx).toEqual([{ kind: 'peak', by: 0, charge: 3, hit: false }]);
    expect(far.spirits[1].hp).toBe(DUEL_RULES.maxHp);
    const mirror = duelState('crescent', 'crescent', 6);
    mirror.spirits[0].charge = 3;
    releasePeak(mirror, mirror.spirits[0]);
    expect(mirror.fx[1]).toEqual({ kind: 'hit', from: 0, damage: DUEL_RULES.frostDamagePerCharge * 3, frost: true });
  });
});

describe('duel projection words', () => {
  const start: DuelStartMessage = {
    t: 'duel.start',
    duelId: 'dwords001',
    seed: 9,
    you: 0,
    opponent: { kind: 'player', peerId: 'pmira0001', handle: 'mira', color: 'amber' },
    weapons: ['hammer', 'daggers'],
  };

  it('shows weapons, CLASH and K.O., then replays the knockout', () => {
    const base = new DuelSim({ seed: 9, ghost: 1 });
    base.runFor(10);
    const snap = base.snapshot();
    const duel = createRemoteDuel(start, () => {});
    const world = duel.world;
    expect(world.mode).toBe('duel');
    expect(duel.weapons).toEqual(['hammer', 'daggers']);
    expect(world.heroes.map((h) => h.style)).toEqual([styleForWeapon('hammer'), styleForWeapon('daggers')]);
    const seen: FxEvent[] = [];
    let last = 0;
    const run = (seconds: number) => {
      for (let i = 0; i < seconds * 60; i++) {
        duel.advance(1 / 60);
        for (const r of world.fx) if (r.seq > last) seen.push(r.fx);
        last = world.fxSeq;
      }
    };
    duel.applySnapshot({ ...snap, fx: [{ kind: 'clash' }] });
    run(0.5);
    duel.applySnapshot({ ...snap, tick: snap.tick + 6, fx: [{ kind: 'peak', by: 1, charge: 2, hit: true }] });
    run(4);
    const ko = { ...snap, tick: snap.tick + 300, fx: [{ kind: 'hit', from: 0, damage: 9, frost: false } as const] };
    ko.spirits = [snap.spirits[0], { ...snap.spirits[1], hp: 0 }];
    duel.applySnapshot(ko);
    duel.finish({ winner: 0, reason: 'knockout', hp: [snap.spirits[0].hp, 0], harvests: [0, 0] });
    run(0.2);
    const words = seen.filter((fx) => fx.type === 'headline').map((fx) => (fx.type === 'headline' ? fx.word : ''));
    expect(words).toEqual(['CLASH', 'K.O.']);
    expect(seen.some((fx) => fx.type === 'weaponClash')).toBe(true);
    expect(seen.find((fx) => fx.type === 'peakAttack')).toMatchObject({ weapon: 'daggers', attack: 'shadowChain', charge: 2 });
    expect(seen.some((fx) => fx.type === 'knockout')).toBe(true);
    const replay = duel.knockoutReplay();
    expect(replay).not.toBeNull();
    expect(replay!.kind).toBe('knockout');
    expect(replay!.world.replay).toMatchObject({ kind: 'knockout', speed: 0.4 });
    expect(replay!.world).not.toBe(world);
    for (let i = 0; i < 600 && !replay!.done; i++) replay!.advance(1 / 60);
    expect(replay!.done).toBe(true);
    const replayed = replay!.world.fx.map((r) => r.fx);
    expect(replayed.some((fx) => fx.type === 'headline' && fx.word === 'K.O.')).toBe(true);
    expect(replayed.some((fx) => fx.type === 'headline' && fx.word === 'CLASH')).toBe(false);
  });

  it('has no knockout replay for a duel that ran out of time', () => {
    const duel = createRemoteDuel(start, () => {});
    duel.finish({ winner: 0, reason: 'time', hp: [80, 40], harvests: [1, 0] });
    expect(duel.knockoutReplay()).toBeNull();
  });
});
