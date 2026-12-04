import { FEED, type AttackSpec } from '../combat-tuning.js';
import type { Foe, FoeAttack, Hero, World } from '../types.js';
import { emit } from '../world.js';
import { escapeDirection } from './shapes.js';
import { stealFrom } from './theft.js';

/** Knockback speed of a hit: the slam falls off from its center, the rest use the spec. */
function knockFor(attack: FoeAttack, spec: AttackSpec, hero: Hero): number {
  if (attack.kind !== 'slam') return spec.knock;
  const d = Math.hypot(hero.pos.x - attack.x, hero.pos.z - attack.z);
  return 9 * Math.max(0, 1 - d / attack.radius) + 4;
}

/** A resolved attack lands on a hero: stagger or daze, knockback, and theft for thieving kinds. */
export function hitHero(world: World, foe: Foe, hero: Hero, attack: FoeAttack, spec: AttackSpec): void {
  const fed = Math.min(1, foe.stolen / FEED.full);
  const daze = spec.daze > 0 ? spec.daze * (1 + FEED.dazeBonus * fed) : spec.stagger;
  hero.action = 'stagger';
  hero.actionT = 0;
  hero.targetId = null;
  hero.combat.daze = daze;
  const away = escapeDirection(attack, hero.pos);
  const force = knockFor(attack, spec, hero);
  hero.vel.x = away.x * force;
  hero.vel.z = away.z * force;
  world.combat.hitsTaken += 1;
  world.round.hitsTaken += 1;
  if (spec.comboBreak) world.stats.combo = 0;
  emit(world, { type: 'heroHit', heroId: hero.id, foeId: foe.id, daze, x: hero.pos.x, z: hero.pos.z });
  if (spec.steal > 0) stealFrom(world, foe, hero, spec.steal);
}
