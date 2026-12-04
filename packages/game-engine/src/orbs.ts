import type { Vec2, World } from './types.js';
import { allocId, emit, leadHero } from './world.js';

/** Seconds a Code orb flies from a harvested foe to its hero. */
export const ORB_FLIGHT = 0.95;

/** Splits `value` over `count` orbs that leave `from` one after another toward a hero. */
export function burstOrbs(world: World, from: Vec2, heroId: number, value: number, count: number): void {
  const share = Math.floor(value / count);
  let rest = value - share * count;
  for (let i = 0; i < count; i++) {
    const part = share + (rest > 0 ? 1 : 0);
    if (rest > 0) rest--;
    world.orbs.push({ id: allocId(world), from: { x: from.x, z: from.z }, heroId, t: -i * 0.07, value: part });
  }
}

/** Orb count of a burst worth `value`: one per 12 Code, 1 to 8. */
export function orbCount(value: number): number {
  return Math.max(1, Math.min(8, Math.ceil(value / 12)));
}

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
