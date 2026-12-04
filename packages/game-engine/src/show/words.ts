import { headlineAllowed, weaponForStyle, type HeadlineWord, type StrikeStyle, type WhisperWord } from '@kiro-boss/protocol';
import { TICK } from '../tuning.js';
import type { Hero, World } from '../types.js';
import { emit } from '../world.js';

/** Small word next to a freshly grown pumpkin. Purely visual: never touches stats or the RNG. */
export function emitWhisper(world: World, word: WhisperWord, foeId: number | null, x: number, z: number): void {
  emit(world, { type: 'whisper', word, foeId, x, z });
}

/**
 * Big kinetic word for an important moment, at most one every HEADLINE_GAP_SECONDS of `now`.
 * Returns true when it was emitted.
 */
export function emitHeadline(world: World, word: HeadlineWord, x: number, z: number, now: number): boolean {
  if (!headlineAllowed(world.headlineAt, now)) return false;
  world.headlineAt = now;
  emit(world, { type: 'headline', word, x, z });
  return true;
}

/** Field clock for headlines: ticks keep counting while the world rests, so the gap holds across a pause. */
export function fieldNow(world: World): number {
  return world.tick * TICK;
}

/** Sets a hero's strike style; a change of weapon family plays the transformation. */
export function restyle(world: World, hero: Hero, style: StrikeStyle): void {
  const from = weaponForStyle(hero.style);
  hero.style = style;
  const to = weaponForStyle(style);
  if (from !== to) emit(world, { type: 'weaponShift', heroId: hero.id, from, to });
}
