import type { KiroEvent } from '@kiro-boss/protocol';
import { describe, expect, it } from 'vitest';
import { applyCommand } from '../commands.js';
import { GameEngine } from '../engine.js';
import { addFoe, addHero, fieldWorld, runTicks } from '../testing/combat-fixtures.js';
import type { Foe, FxEvent, Hero, World } from '../types.js';
import { DODGE } from './dodge.js';

/** A hero in reach of a boss whose wind-up has `remaining` seconds left. */
function windingUp(remaining: number, look = 0): { world: World; hero: Hero; boss: Foe } {
  const world = fieldWorld(1);
  const hero = addHero(world, 0, 3.5);
  const boss = addFoe(world, 'boss', 0, 0, { attackT: 0, look });
  runTicks(world, 1);
  const attack = boss.attack!;
  attack.t = attack.duration - remaining;
  return { world, hero, boss };
}

function fxOf(world: World): FxEvent[] {
  return world.fx.map((r) => r.fx);
}

describe('dodges', () => {
  it('the auto hero leaves a boss slam before it resolves', () => {
    const { world, hero } = windingUp(0.4);
    const fx: FxEvent[] = [];
    runTicks(world, 60, (f) => fx.push(f));
    expect(fx.some((f) => f.type === 'dodge' && f.heroId === hero.id && !f.player)).toBe(true);
    expect(fx.some((f) => f.type === 'foeAttack')).toBe(true);
    expect(fx.some((f) => f.type === 'heroHit')).toBe(false);
  });

  it('a player dodge inside the window is perfect and counters', () => {
    const { world, hero, boss } = windingUp(0.15);
    expect(applyCommand(world, { type: 'dodge', x: hero.pos.x, z: hero.pos.z + 3 })).toBe(true);
    const fx = fxOf(world);
    expect(fx.some((f) => f.type === 'dodge' && f.perfect && f.player)).toBe(true);
    expect(fx.some((f) => f.type === 'headline' && f.word === 'PERFECT')).toBe(true);
    expect(fx.some((f) => f.type === 'counter' && f.foeId === boss.id)).toBe(true);
    expect(boss.frozen).toBe(DODGE.counterFreeze);
    expect(boss.attack).toBeNull();
    expect(boss.hp).toBe(26 - DODGE.counterDamage);
    expect(world.combat.perfectDodges).toBe(1);
    expect(world.round.perfectDodges).toBe(1);
    expect(world.round.moments.some((m) => m.kind === 'perfect')).toBe(true);
    expect(hero.action).toBe('dodge');
  });

  it('a player dodge before the window is a plain dodge', () => {
    const { world, boss } = windingUp(0.5);
    expect(applyCommand(world, { type: 'dodge', x: 0, z: 8 })).toBe(true);
    const fx = fxOf(world);
    expect(fx.some((f) => f.type === 'dodge' && !f.perfect && f.player)).toBe(true);
    expect(fx.some((f) => f.type === 'counter')).toBe(false);
    expect(boss.attack).not.toBeNull();
    expect(world.combat.perfectDodges).toBe(0);
  });

  it('refuses a dodge on cooldown', () => {
    const { world, hero } = windingUp(0.5);
    expect(applyCommand(world, { type: 'dodge', x: 0, z: 8 })).toBe(true);
    runTicks(world, 20);
    expect(hero.combat.dodgeCd).toBeGreaterThan(0);
    expect(applyCommand(world, { type: 'dodge', x: 0, z: 8 })).toBe(false);
    runTicks(world, Math.ceil(DODGE.cooldown * 60));
    expect(hero.combat.dodgeCd).toBe(0);
  });

  it('dodges away from a foe under the cursor and out of the threat on a self click', () => {
    const { world, hero } = windingUp(0.5);
    applyCommand(world, { type: 'dodge', x: 0, z: 0 });
    expect(hero.combat.dirZ).toBeCloseTo(1, 6);
    const second = windingUp(0.5);
    const h = second.hero;
    applyCommand(second.world, { type: 'dodge', x: h.pos.x + 0.1, z: h.pos.z });
    expect(h.combat.dirZ).toBeCloseTo(1, 6);
  });

  it('gives identical dodge sequences for identical runs', () => {
    const run = () => {
      let clock = 0;
      const ev = (p: Partial<KiroEvent> & Pick<KiroEvent, 'trigger'>): KiroEvent => ({ v: 1, at: (clock += 1000), sessionId: 's', ...p });
      const engine = new GameEngine(21);
      const dodges: string[] = [];
      engine.push(ev({ trigger: 'UserPromptSubmit', prompt: 'go' }));
      for (const toolName of ['read_file', 'execute_pwsh', 'fs_write']) engine.push(ev({ trigger: 'PostToolUse', toolName }));
      engine.push(ev({ trigger: 'PostToolUse', toolName: 'execute_pwsh', test: 'fail' }));
      let seen = 0;
      for (let i = 0; i < 60 * 30; i++) {
        engine.tick();
        for (const r of engine.world.fx) if (r.seq > seen && r.fx.type === 'dodge') dodges.push(JSON.stringify(r));
        seen = engine.world.fxSeq;
      }
      return dodges;
    };
    const a = run();
    expect(a.length).toBeGreaterThan(0);
    expect(run()).toEqual(a);
  });

  it('auto perfect dodges are rarer than player-timed ones', () => {
    let auto = 0;
    let player = 0;
    for (let i = 0; i < 20; i++) {
      const a = windingUp(0.5, i * 4);
      runTicks(a.world, 60, (f) => {
        if (f.type === 'dodge' && f.perfect) auto++;
      });
      const p = windingUp(0.12, i * 4);
      applyCommand(p.world, { type: 'dodge', x: 0, z: 9 });
      if (p.world.fx.some((r) => r.fx.type === 'dodge' && r.fx.perfect)) player++;
    }
    expect(player).toBe(20);
    expect(auto).toBeLessThan(player);
  });
});
