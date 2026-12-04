import { stepField } from './field/field-life.js';
import { resolveOverlaps, stepFoe } from './foes.js';
import { stepHero } from './hero-ai.js';
import { expireIdleSessions } from './sessions.js';
import { stepOrbs } from './orbs.js';
import { refreshRound } from './show/round.js';
import type { Foe, World } from './types.js';
import { trimFx } from './world.js';

/** Rate at which the show eases back in after a prompt, and out after Stop (per second). */
const RESUME_RATE = 3;
const PAUSE_RATE = 1.1;

/**
 * While paused, only loose ends move: bursting foes finish and Code orbs land,
 * so the field comes to rest instead of freezing mid-air.
 */
function settle(world: World, dt: number): void {
  if (world.orbs.length === 0 && !world.foes.some((f) => f.phase === 'dying')) return;
  stepFoes(world, (foe) => foe.phase !== 'dying' || stepFoe(world, foe, dt));
  stepOrbs(world, dt);
}

/** Keeps the foes `step` returns true for, plus foes born during the step (a climbing scarecrow, called crows). */
function stepFoes(world: World, step: (foe: Foe) => boolean): void {
  const foes = world.foes;
  const count = foes.length;
  const kept = foes.slice(0, count).filter(step);
  world.foes = kept.concat(foes.slice(count));
}

/** Advances the world by one fixed step of real time `dt`. */
export function stepWorld(world: World, dt: number): void {
  const goal = world.running ? 1 : 0;
  const rate = world.running ? RESUME_RATE : PAUSE_RATE;
  world.timeScale += (goal - world.timeScale) * (1 - Math.exp(-dt * rate * 2));
  if (Math.abs(goal - world.timeScale) < 0.002) world.timeScale = goal;
  world.novaCooldown = Math.max(0, world.novaCooldown - dt);
  world.tick += 1;

  const sdt = dt * world.timeScale;
  if (sdt <= 0) {
    settle(world, dt);
    refreshRound(world);
    return;
  }
  world.time += sdt;
  // Once a second of world ticks: sessions silent past the limit on simulated time leave quietly.
  if (world.tick % 60 === 0) expireIdleSessions(world, null);

  for (const hero of world.heroes) stepHero(world, hero, sdt);
  world.heroes = world.heroes.filter((h) => !(h.action === 'leave' && h.presence <= 0));

  stepFoes(world, (foe) => stepFoe(world, foe, sdt));
  stepField(world, sdt);
  resolveOverlaps(world);
  stepOrbs(world, sdt);
  trimFx(world);
  refreshRound(world);
}
