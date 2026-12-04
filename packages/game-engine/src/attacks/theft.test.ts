import { describe, expect, it } from 'vitest';
import { damageFoe } from '../combat.js';
import { markSessionStopped } from '../sessions.js';
import { addFoe, addHero, fieldWorld, runTicks, sumStolen } from '../testing/combat-fixtures.js';
import type { Hero, World } from '../types.js';
import { allocId } from '../world.js';
import { stealFrom } from './theft.js';

/** Puts Code orbs in flight to `hero`, counted as pending like a harvest would. */
function inFlight(world: World, hero: Hero, values: number[]): void {
  for (const value of values) {
    world.orbs.push({ id: allocId(world), from: { x: 0, z: 0 }, heroId: hero.id, t: -0.5, value });
    world.stats.pendingCode += value;
  }
}

const held = (world: World) => world.stats.code + world.stats.pendingCode;

/** Holds a hero dazed where it stands, so it can neither walk out nor dodge. */
function pin(hero: Hero): void {
  hero.action = 'stagger';
  hero.actionT = 0;
  hero.combat.daze = 10;
}

describe('recoverable Code theft', () => {
  it('moves exactly floor(share x in-flight Code) and keeps code + pending', () => {
    const world = fieldWorld(1);
    const hero = addHero(world, 0, 3);
    const boss = addFoe(world, 'boss', 0, 0);
    inFlight(world, hero, [10, 7, 5]);
    const before = held(world);
    expect(stealFrom(world, boss, hero, 0.35)).toBe(7);
    expect(world.orbs.map((o) => o.value)).toEqual([3, 7, 5]);
    expect(boss.stolen).toBe(7);
    expect(world.combat.stolen).toBe(7);
    expect(world.round.codeStolen).toBe(7);
    expect(held(world)).toBe(before);
    expect(world.fx.some((r) => r.fx.type === 'steal' && r.fx.value === 7)).toBe(true);
    expect(stealFrom(world, boss, hero, 1)).toBe(15);
    expect(world.orbs).toHaveLength(0);
  });

  it('a resolved boss hit steals from the Code flying to the hero', () => {
    const world = fieldWorld(2);
    const hero = addHero(world, 0, 3);
    pin(hero);
    addFoe(world, 'boss', 0, 0, { attackT: 0, look: 0 });
    inFlight(world, hero, [20, 20]);
    world.orbs.forEach((o) => (o.t = -2));
    const before = held(world);
    const steals: number[] = [];
    runTicks(world, 80, (fx) => {
      if (fx.type === 'steal') steals.push(fx.value);
    });
    expect(steals).toEqual([Math.floor(0.35 * 40)]);
    expect(held(world)).toBe(before);
  });

  it('harvesting the thief lands its value plus the stolen Code, never more', () => {
    const world = fieldWorld(3);
    const hero = addHero(world, 0, 3);
    const boss = addFoe(world, 'boss', 0, 0);
    inFlight(world, hero, [10, 7, 5]);
    stealFrom(world, boss, hero, 0.35);
    damageFoe(world, boss, 1000, hero);
    expect(world.fx.some((r) => r.fx.type === 'recover' && r.fx.value === 7 && !r.fx.flee)).toBe(true);
    runTicks(world, 60 * 4);
    expect(world.stats.code).toBe(22 + 120);
    expect(world.stats.pendingCode).toBe(0);
    expect(world.combat.recovered).toBe(7);
    expect(world.round.codeRecovered).toBe(7);
  });

  it('a theft followed by Stop drops the Code back to the hero', () => {
    const world = fieldWorld(4);
    const hero = addHero(world, 0, 3);
    const boss = addFoe(world, 'boss', 0, 0);
    inFlight(world, hero, [10, 7, 5]);
    stealFrom(world, boss, hero, 0.35);
    markSessionStopped(world, 'sess_main');
    expect(world.fx.some((r) => r.fx.type === 'recover' && r.fx.flee)).toBe(true);
    runTicks(world, 60 * 10);
    expect(world.stats.code).toBe(22);
    expect(world.stats.pendingCode).toBe(120);
    expect(sumStolen(world)).toBe(0);
  });

  it('grades only Code won back by cutting the thief, not the drop at Stop', () => {
    const play = (cut: boolean) => {
      const world = fieldWorld(6);
      const hero = addHero(world, 0, 3);
      const boss = addFoe(world, 'boss', 0, 0);
      inFlight(world, hero, [10, 7, 5]);
      stealFrom(world, boss, hero, 0.35);
      if (cut) damageFoe(world, boss, 1000, hero);
      markSessionStopped(world, 'sess_main');
      runTicks(world, 60 * 10);
      return world;
    };
    const dropped = play(false);
    const cut = play(true);
    expect(dropped.round.codeRecovered).toBe(0);
    expect(dropped.lastRound?.codeRecovered).toBe(0);
    expect(dropped.combat.recovered).toBe(7);
    expect(dropped.stats.code).toBe(22);
    expect(dropped.stats.pendingCode).toBe(120);
    expect(cut.round.codeRecovered).toBe(7);
    expect(cut.lastRound?.codeRecovered).toBe(7);
    // Uncut: 0 recovery + 2 unhit = 2 points (C). Cut: 2 + 2 = 4 points (B).
    expect(dropped.lastRound?.grade).toBe('C');
    expect(cut.lastRound?.grade).toBe('B');
  });

  it('keeps stolen - recovered equal to the Code foes hold at every tick', () => {
    const world = fieldWorld(5);
    const pinned = addHero(world, 0, 3);
    addHero(world, 3, 6, { sessionId: 'sess_cli', role: 'cli' });
    addFoe(world, 'boss', 0, 0, { attackT: 1, look: 0, hp: 60, maxHp: 60 });
    for (let i = 0; i < 6; i++) addFoe(world, 'sprout', 6 + Math.sin(i) * 3, 6 + Math.cos(i) * 3, { look: i });
    const start = held(world);
    let added = 0;
    let checks = 0;
    for (let i = 0; i < 60 * 30; i++) {
      // One hero is held inside the boss's reach with Code arriving, the other fights freely.
      if (world.foes.some((f) => f.kind === 'boss' && f.phase !== 'dying')) {
        pin(pinned);
        pinned.pos.x = 0;
        pinned.pos.z = 3;
        if (i % 60 === 0) {
          inFlight(world, pinned, [9]);
          added += 9;
        }
      }
      runTicks(world, 1);
      expect(world.combat.stolen - world.combat.recovered).toBe(sumStolen(world));
      checks++;
    }
    expect(world.combat.stolen).toBeGreaterThan(0);
    expect(world.combat.recovered).toBeGreaterThan(0);
    markSessionStopped(world, 'sess_main');
    runTicks(world, 60 * 10);
    expect(sumStolen(world)).toBe(0);
    expect(world.combat.recovered).toBe(world.combat.stolen);
    expect(held(world)).toBe(start + added);
    expect(checks).toBe(1800);
  });
});
