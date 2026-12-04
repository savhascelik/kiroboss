import { EMPOWER_STRIKES } from '../tuning.js';
import type { Foe, Hero, World } from '../types.js';
import { emit } from '../world.js';
import { ESSENCE_USE } from './field-tuning.js';

/**
 * A harvested field monster gives its essence: it shortens the nova cooldown and every
 * ESSENCE_USE.empowerEvery lifetime points add one empowered strike. Essence is never Code.
 */
export function gainEssence(world: World, foe: Foe, hero: Hero): void {
  const value = foe.essence;
  if (value <= 0) return;
  const every = ESSENCE_USE.empowerEvery;
  const before = Math.floor(world.essence / every);
  world.essence += value;
  world.round.essence += value;
  world.novaCooldown = Math.max(0, world.novaCooldown - value * ESSENCE_USE.novaSecondsPerPoint);
  emit(world, { type: 'essence', heroId: hero.id, foeId: foe.id, value, x: foe.pos.x, z: foe.pos.z });
  const gained = Math.floor(world.essence / every) - before;
  if (gained <= 0 || hero.empowered >= EMPOWER_STRIKES) return;
  hero.empowered = Math.min(EMPOWER_STRIKES, hero.empowered + gained);
  emit(world, { type: 'empower', heroId: hero.id });
}
