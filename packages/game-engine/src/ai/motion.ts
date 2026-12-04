import type { Hero } from '../types.js';

/** Turns `current` toward `target` by at most `maxStep` radians. */
export function turnToward(current: number, target: number, maxStep: number): number {
  let delta = target - current;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return current + Math.max(-maxStep, Math.min(maxStep, delta));
}

/** Eases the hero's velocity toward `dir x speed`. */
export function steer(hero: Hero, dirX: number, dirZ: number, speed: number, dt: number): void {
  const blend = 1 - Math.exp(-dt * 9);
  hero.vel.x += (dirX * speed - hero.vel.x) * blend;
  hero.vel.z += (dirZ * speed - hero.vel.z) * blend;
}
