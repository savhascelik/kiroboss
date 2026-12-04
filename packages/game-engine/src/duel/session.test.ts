import { GHOST_NAME, type DuelInput, type DuelStartMessage } from '@kiro-boss/protocol';
import { describe, expect, it } from 'vitest';
import { createGhostDuel, createRemoteDuel } from './session.js';
import { DuelSim } from './sim.js';
describe('duel sessions', () => {
  it('runs a ghost duel to a result within 63 s with two spirits on the field', () => {
    const duel = createGhostDuel(77);
    expect(duel.duelId).toMatch(/^dlocal\d+$/);
    expect(duel.world.heroes).toHaveLength(2);
    const [you, ghost] = duel.world.heroes;
    expect(you).toMatchObject({ role: 'main', spirit: 'pearl', label: null });
    expect(ghost).toMatchObject({ role: 'window', spirit: 'violet', label: GHOST_NAME });
    const kinds = new Set<string>();
    let lastSeq = 0;
    for (let t = 0; t < 63 && !duel.result; t += 1 / 30) {
      if (Math.abs(t - 5) < 0.02) duel.input({ kind: 'aim', x: 0, z: 0 });
      duel.advance(1 / 30);
      for (const r of duel.world.fx) if (r.seq > lastSeq) kinds.add(r.fx.type);
      lastSeq = duel.world.fxSeq;
    }
    expect(duel.result).not.toBeNull();
    expect(duel.world.heroes).toHaveLength(2);
    expect(kinds.has('clash')).toBe(true);
    expect(kinds.has('spawn')).toBe(true);
    const hp = duel.hud.hp;
    expect(Math.min(hp[0], hp[1])).toBeLessThan(100);
  });
  it('shows duel pumpkins as zero-value foes', () => {
    const duel = createGhostDuel(5);
    for (let i = 0; i < 60 * 8; i++) duel.advance(1 / 60);
    expect(duel.world.foes.length).toBeGreaterThan(0);
    expect(duel.world.foes.every((f) => f.value === 0 && f.kind === 'sprout')).toBe(true);
    expect(duel.world.stats.code).toBe(0);
  });
  it('mirrors server snapshots and sends inputs', () => {
    const sim = new DuelSim({ seed: 9, ghost: 1 });
    const sent: DuelInput[] = [];
    const start: DuelStartMessage = {
      t: 'duel.start',
      duelId: 'dabc1234',
      seed: 9,
      you: 0,
      opponent: { kind: 'ghost', handle: 'duel-champion-ghost', color: 'violet' },
    };
    const duel = createRemoteDuel(start, (input) => sent.push(input));
    expect(duel.hud.opponent).toMatchObject({ ghost: true, name: GHOST_NAME });
    sim.runFor(10);
    const snap = sim.snapshot();
    duel.applySnapshot(snap);
    for (let i = 0; i < 60; i++) duel.advance(1 / 60);
    const you = duel.world.heroes[0]!;
    expect(you.pos.x).toBeCloseTo(snap.spirits[0].x, 1);
    expect(you.pos.z).toBeCloseTo(snap.spirits[0].z, 1);
    expect(duel.hud.timeLeft).toBe(snap.timeLeft);
    duel.applySnapshot({ ...snap, tick: snap.tick - 5, timeLeft: 59 });
    expect(duel.hud.timeLeft).toBe(snap.timeLeft);
    duel.input({ kind: 'frost' });
    expect(sent).toEqual([{ kind: 'frost' }]);
    duel.finish({ winner: 0, reason: 'forfeit', hp: [80, 40], harvests: [1, 0] });
    expect(duel.result?.winner).toBe(0);
    expect(duel.hud.hp).toEqual([80, 40]);
    duel.input({ kind: 'frost' });
    expect(sent).toHaveLength(1);
  });
  it('puts the local spirit on side 1 when the server says so', () => {
    const duel = createRemoteDuel(
      { t: 'duel.start', duelId: 'dxyz9876', seed: 3, you: 1, opponent: { kind: 'player', peerId: 'pabc1234', handle: 'mira', color: 'amber' } },
      () => {},
    );
    const main = duel.world.heroes.find((h) => h.role === 'main')!;
    expect(main.pos.x).toBeGreaterThan(0);
    expect(duel.world.heroes.find((h) => h.role === 'window')?.label).toBe('@mira');
  });
});
