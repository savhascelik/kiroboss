import type { World } from './types.js';
import { emit, leadHero } from './world.js';

/** Seconds a Code orb flies from a harvested foe to its hero. */
export const ORB_FLIGHT = 0.95;

export function stepOrbs(world: World, dt: number): void {
  const keep = [];
  for (const orb of world.orbs) {
    orb.t += dt / ORB_FLIGHT;
    if (!world.heroes.some((h) => h.id === orb.heroId)) {
      const lead = leadHero(world);
      if (lead) orb.heroId = lead.id;
    }
    if (orb.t < 1) {
      keep.push(orb);
      continue;
    }
    world.stats.code += orb.value;
    world.stats.pendingCode = Math.max(0, world.stats.pendingCode - orb.value);
    emit(world, { type: 'collect', heroId: orb.heroId, value: orb.value });
  }
  world.orbs = keep;
}
