import { describe, expect, it } from 'vitest';
import { BOSS_PATTERN } from '../combat-tuning.js';
import { stepFoe } from '../foes.js';
import { markSessionStopped } from '../sessions.js';
import { addFoe, addHero, fieldWorld, runTicks } from '../testing/combat-fixtures.js';
import { TICK } from '../tuning.js';
import type { FxEvent, World } from '../types.js';

/** Steps only the foes, so heroes hold still where the test put them. */
function stepFoes(world: World, ticks: number, fx: FxEvent[] = []): FxEvent[] {
  for (let i = 0; i < ticks; i++) {
    const seen = world.fxSeq;
    world.tick += 1;
    world.time += TICK;
    for (const foe of world.foes) stepFoe(world, foe, TICK);
    for (const record of world.fx) if (record.seq > seen) fx.push(record.fx);
  }
  return fx;
}

describe('telegraphed foe attacks', () => {
  it('a boss telegraphs at a hero in range and resolves exactly its wind-up later', () => {
    const world = fieldWorld(3);
    addHero(world, 0, 8);
    const boss = addFoe(world, 'boss', 0, 0, { attackT: 0.2, look: 0 });
    let telegraphAt = -1;
    let resolveAt = -1;
    let duration = 0;
    runTicks(world, 180, (fx, tick) => {
      if (fx.type === 'telegraph' && fx.foeId === boss.id && telegraphAt < 0) {
        telegraphAt = tick;
        duration = fx.duration;
      }
      if (fx.type === 'foeAttack' && fx.foeId === boss.id && resolveAt < 0) resolveAt = tick;
    });
    expect(telegraphAt).toBeGreaterThan(0);
    expect(duration).toBe(BOSS_PATTERN[0]!.windup);
    expect(Math.abs(resolveAt - telegraphAt - duration / TICK)).toBeLessThanOrEqual(1);
  });

  it('keeps the slam effect and walks the boss pattern', () => {
    const world = fieldWorld(3);
    addHero(world, 0, 3);
    const boss = addFoe(world, 'boss', 0, 0, { attackT: 0, look: 0 });
    const fx = stepFoes(world, 60 * 20);
    const kinds = fx.filter((f) => f.type === 'telegraph').map((f) => (f.type === 'telegraph' ? f.kind : ''));
    expect(kinds.slice(0, 4)).toEqual(['slam', 'sweep', 'slam', 'roll']);
    expect(fx.some((f) => f.type === 'slam' && f.foeId === boss.id)).toBe(true);
  });

  it('hits a hero standing inside and misses one a unit outside', () => {
    const world = fieldWorld(5);
    const inside = addHero(world, 0, 3);
    const outside = addHero(world, 0, -(BOSS_PATTERN[0]!.radius + 1), { sessionId: 'sess_b', role: 'cli' });
    addFoe(world, 'boss', 0, 0, { attackT: 0, look: 0 });
    const fx = stepFoes(world, Math.ceil(1.2 / TICK));
    const hits = fx.filter((f) => f.type === 'heroHit');
    expect(hits.map((f) => (f.type === 'heroHit' ? f.heroId : 0))).toEqual([inside.id]);
    expect(inside.action).toBe('stagger');
    expect(inside.combat.daze).toBeCloseTo(1.2, 6);
    expect(outside.action).toBe('idle');
    expect(world.combat.hitsTaken).toBe(1);
    expect(world.round.hitsTaken).toBe(1);
  });

  it('starts and resolves nothing after Stop', () => {
    const world = fieldWorld(7);
    addHero(world, 0, 3);
    const boss = addFoe(world, 'boss', 0, 0, { attackT: 0, look: 0 });
    stepFoes(world, 10);
    expect(boss.attack).not.toBeNull();
    markSessionStopped(world, 'sess_main');
    expect(world.running).toBe(false);
    expect(boss.attack).toBeNull();
    const fx = stepFoes(world, 60 * 10);
    expect(fx.some((f) => f.type === 'telegraph' || f.type === 'foeAttack' || f.type === 'heroHit')).toBe(false);
  });

  it('a sprout bites only within its trigger range', () => {
    const world = fieldWorld(9);
    addHero(world, 0, 6);
    const sprout = addFoe(world, 'sprout', 0, 0, { attackT: 0 });
    stepFoes(world, 30);
    expect(sprout.attack).toBeNull();
    world.heroes[0]!.pos.z = 1.6;
    sprout.pos.z = 0;
    const fx = stepFoes(world, 60);
    expect(fx.some((f) => f.type === 'telegraph' && f.kind === 'bite')).toBe(true);
    expect(fx.some((f) => f.type === 'heroHit')).toBe(true);
  });
});
