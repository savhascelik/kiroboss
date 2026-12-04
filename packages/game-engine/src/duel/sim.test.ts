import { DUEL_RULES, isDuelResult, isDuelSnapshot, type DuelFx, type DuelSnapshot } from '@kiro-boss/protocol';
import { describe, expect, it } from 'vitest';
import { DuelSim } from './sim.js';

const PLAY_TICKS = DUEL_RULES.countdownSeconds * 60;

/** Runs the sim tick by tick, letting `drive` send inputs from the latest snapshot. */
function play(sim: DuelSim, maxSeconds: number, drive: (snap: DuelSnapshot, tick: number) => void): DuelSnapshot[] {
  const snaps: DuelSnapshot[] = [];
  let snap = sim.snapshot();
  for (let i = 0; i < maxSeconds * 60 && !sim.result; i++) {
    if (sim.tickCount >= PLAY_TICKS) drive(snap, sim.tickCount);
    sim.tick();
    snap = sim.snapshot();
    snaps.push(snap);
  }
  return snaps;
}

/** Side 1 stays passive: one move far right, then charge-less frost inputs keep the auto brain away. */
function passive(sim: DuelSim, tick: number): void {
  if (tick === PLAY_TICKS) sim.input(1, { kind: 'aim', x: 10, z: 0 });
  else if (tick % 30 === 0) sim.input(1, { kind: 'frost' });
}

describe('DuelSim', () => {
  it('replays the same seed and inputs into the same snapshots', () => {
    const run = () => {
      const sim = new DuelSim({ seed: 99, ghost: 1 });
      return JSON.stringify(
        play(sim, 30, (snap, tick) => {
          if (tick % 20 === 0) sim.input(0, { kind: 'aim', x: snap.spirits[1].x, z: snap.spirits[1].z });
        }),
      );
    };
    expect(run()).toBe(run());
  });

  it('finishes an idle side against the ghost with a valid result', () => {
    const sim = new DuelSim({ seed: 5, ghost: 1 });
    sim.runFor(64);
    expect(sim.result).not.toBeNull();
    expect(isDuelResult(sim.result)).toBe(true);
    expect(isDuelSnapshot(sim.snapshot())).toBe(true);
    expect(sim.tickCount).toBeLessThanOrEqual((DUEL_RULES.countdownSeconds + DUEL_RULES.roundSeconds) * 60);
  });

  it('ignores inputs during the countdown', () => {
    const sim = new DuelSim({ seed: 3 });
    sim.input(0, { kind: 'aim', x: 0, z: 8 });
    sim.runFor(1);
    expect(sim.snapshot().spirits[0]).toMatchObject({ x: -DUEL_RULES.startX, z: 0 });
  });

  it('turns harvests into charge and releases frost for 10 x charge', () => {
    const sim = new DuelSim({ seed: 21 });
    let chargeBefore = 0;
    const seen: { hit: Extract<DuelFx, { kind: 'hit' }> | null; charge: number } = { hit: null, charge: 0 };
    let harvested = false;
    play(sim, 60, (snap, tick) => {
      if (seen.hit) return;
      const me = snap.spirits[0];
      const foe = snap.spirits[1];
      const hit = snap.fx.find((fx): fx is Extract<DuelFx, { kind: 'hit' }> => fx.kind === 'hit' && fx.from === 0 && fx.frost);
      if (hit) {
        seen.hit = hit;
        seen.charge = chargeBefore;
        return;
      }
      if (snap.fx.some((fx) => fx.kind === 'harvest' && fx.by === 0)) harvested = true;
      chargeBefore = me.charge;
      if (tick % 15 !== 0) return;
      if (me.charge < 2) {
        const ripe = snap.pumpkins.filter((p) => p.phase === 'ripe');
        ripe.sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z));
        if (ripe[0]) sim.input(0, { kind: 'aim', x: ripe[0].x, z: ripe[0].z });
        else sim.input(0, { kind: 'aim', x: me.x, z: me.z });
      } else if (Math.hypot(foe.x - me.x, foe.z - me.z) <= 6.5) sim.input(0, { kind: 'frost' });
      else sim.input(0, { kind: 'aim', x: foe.x, z: foe.z });
    });
    expect(harvested).toBe(true);
    expect(seen.hit).not.toBeNull();
    expect(seen.charge).toBeGreaterThanOrEqual(1);
    expect(seen.hit!.damage).toBe(DUEL_RULES.frostDamagePerCharge * seen.charge);
  });

  it('ends at once on a knockout', () => {
    const sim = new DuelSim({ seed: 8 });
    const snaps = play(sim, 63, (snap, tick) => {
      passive(sim, tick);
      if (tick % 15 === 0) sim.input(0, { kind: 'aim', x: snap.spirits[1].x, z: snap.spirits[1].z });
    });
    const result = sim.result!;
    expect(result).toMatchObject({ winner: 0, reason: 'knockout' });
    expect(result.hp[1]).toBe(0);
    const last = snaps[snaps.length - 1]!;
    expect(last.spirits[1].hp).toBe(0);
    expect(last.timeLeft).toBeGreaterThan(0);
    const ticks = sim.tickCount;
    sim.runFor(2);
    expect(sim.tickCount).toBe(ticks);
  });

  it('picks the higher HP at time-out', () => {
    const sim = new DuelSim({ seed: 13 });
    let landed = false;
    play(sim, 64, (snap, tick) => {
      passive(sim, tick);
      if (snap.fx.some((fx) => fx.kind === 'hit' && fx.from === 0)) landed = true;
      if (tick % 15 !== 0) return;
      if (landed) sim.input(0, { kind: 'aim', x: -10, z: 0 });
      else sim.input(0, { kind: 'aim', x: snap.spirits[1].x, z: snap.spirits[1].z });
    });
    expect(sim.result).toMatchObject({ winner: 0, reason: 'time' });
    expect(sim.result!.hp[0]).toBe(DUEL_RULES.maxHp);
    expect(sim.result!.hp[1]).toBeLessThan(DUEL_RULES.maxHp);
  });

  it('gives a forfeit to the other side', () => {
    const sim = new DuelSim({ seed: 2, ghost: 1 });
    sim.runFor(5);
    sim.forfeit(0, 'forfeit');
    expect(sim.result).toMatchObject({ winner: 1, reason: 'forfeit' });
    sim.forfeit(1, 'disconnect');
    expect(sim.result!.reason).toBe('forfeit');
  });
});
