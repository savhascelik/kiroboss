import { describe, expect, it } from 'vitest';
import { angleDiff } from '../attacks/shapes.js';
import { addFoe, addHero, fieldWorld, runTicks } from '../testing/combat-fixtures.js';
import { FOES, STYLES } from '../tuning.js';
import { angleTo, distance } from '../world.js';
import { ENGAGE } from './engage.js';

describe('engaging big foes', () => {
  it('strikes a boss in 2-3 hit combos, backing out to a new angle in between', () => {
    const world = fieldWorld(4);
    const hero = addHero(world, 0, 4.2);
    const boss = addFoe(world, 'boss', 0, 0, { attackT: 1e9, hp: 500, maxHp: 500 });
    const reach = STYLES[hero.style].reach;
    const gapNow = () => distance(hero.pos, boss.pos) - FOES.boss.radius;
    const angleNow = () => angleTo(boss.pos, hero.pos);

    interface Combo {
      strikes: number;
      lastAngle: number;
    }
    const combos: Combo[] = [];
    const breaks: Array<{ maxGap: number; turn: number }> = [];
    let current: Combo | null = null;
    let maxGap = 0;
    for (let i = 0; i < 60 * 12; i++) {
      let struck = false;
      runTicks(world, 1, (fx) => {
        if (fx.type === 'strike' && fx.heroId === hero.id) struck = true;
      });
      maxGap = Math.max(maxGap, gapNow());
      if (!struck) continue;
      if (current && maxGap > reach + 1) {
        breaks.push({ maxGap, turn: Math.abs(angleDiff(angleNow(), current.lastAngle)) });
        current = null;
      }
      if (!current) {
        current = { strikes: 0, lastAngle: angleNow() };
        combos.push(current);
      }
      current.strikes += 1;
      current.lastAngle = angleNow();
      maxGap = gapNow();
    }
    // The last combo may still be running when the clock stops.
    const done = combos.slice(0, -1);
    expect(done.length).toBeGreaterThanOrEqual(3);
    for (const combo of done) expect([2, 3]).toContain(combo.strikes);
    for (const gap of breaks) {
      expect(gap.maxGap).toBeGreaterThan(reach + 1);
      expect(gap.turn).toBeGreaterThanOrEqual(0.8);
    }
    expect(ENGAGE.bigHp).toBeLessThanOrEqual(FOES.brute.hp);
  });

  it('small foes are chased without disengaging', () => {
    const world = fieldWorld(6);
    const hero = addHero(world, 0, 2);
    addFoe(world, 'sprout', 0, 0, { attackT: 1e9, hp: 40, maxHp: 4 });
    runTicks(world, 120);
    expect(hero.combat.disengageT).toBe(0);
    expect(hero.combat.comboLeft).toBe(0);
    expect(world.fx.some((r) => r.fx.type === 'dash')).toBe(false);
  });
});
