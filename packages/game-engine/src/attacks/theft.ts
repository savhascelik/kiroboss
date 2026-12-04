import { burstOrbs, orbCount } from '../orbs.js';
import type { Foe, Hero, World } from '../types.js';
import { emit, leadHero } from '../world.js';

/**
 * A hit foe takes `share` of the Code still flying to `hero`. The Code only changes place
 * (orbs to `foe.stolen`), so `stats.code + stats.pendingCode` stays the same. Returns the amount.
 */
export function stealFrom(world: World, foe: Foe, hero: Hero, share: number): number {
  let inflight = 0;
  for (const orb of world.orbs) if (orb.heroId === hero.id) inflight += orb.value;
  const amount = Math.floor(share * inflight);
  if (amount <= 0) return 0;
  let left = amount;
  const emptied = new Set<number>();
  for (const orb of world.orbs) {
    if (left <= 0) break;
    if (orb.heroId !== hero.id || orb.value <= 0) continue;
    const take = Math.min(orb.value, left);
    orb.value -= take;
    left -= take;
    if (orb.value === 0) emptied.add(orb.id);
  }
  if (emptied.size > 0) world.orbs = world.orbs.filter((orb) => !emptied.has(orb.id));
  foe.stolen += amount;
  world.combat.stolen += amount;
  world.round.codeStolen += amount;
  emit(world, { type: 'steal', foeId: foe.id, heroId: hero.id, value: amount, x: foe.pos.x, z: foe.pos.z });
  return amount;
}

/**
 * The thief drops what it stole: the Code flies to the lead hero as orbs. This drop is not
 * play, so it never counts toward `round.codeRecovered` (only cutting the thief does).
 */
export function releaseStolen(world: World, foe: Foe, flee: boolean): void {
  const stolen = foe.stolen;
  if (stolen <= 0) return;
  const heroId = leadHero(world)?.id ?? 0;
  burstOrbs(world, foe.pos, heroId, stolen, orbCount(stolen));
  foe.stolen = 0;
  world.combat.recovered += stolen;
  emit(world, { type: 'recover', foeId: foe.id, heroId, value: stolen, x: foe.pos.x, z: foe.pos.z, flee });
}

/** The world pauses: every wind-up is cancelled and every thief drops its loot. */
export function endCombat(world: World): void {
  for (const foe of world.foes) {
    foe.attack = null;
    releaseStolen(world, foe, true);
  }
}
