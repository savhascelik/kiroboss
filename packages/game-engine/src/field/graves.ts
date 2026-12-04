import { range } from '../rng.js';
import { spawnFieldFoe } from '../spawn.js';
import { FOES } from '../tuning.js';
import type { Foe, Vec2, World } from '../types.js';
import { distance, emit, leadHero } from '../world.js';
import { GRAVES, MIDNIGHT } from './field-tuning.js';

/** Graves still standing (risen or rising). */
export function standingGraves(world: World): Foe[] {
  return world.foes.filter((f) => f.kind === 'grave' && f.phase !== 'dying');
}

/** A spot 8-13 units from the lead hero, out toward the fog ahead of the march. */
function clusterCenter(world: World): Vec2 {
  const rng = world.field.rng;
  const origin = leadHero(world)?.pos ?? { x: 0, z: 0 };
  const angle = world.march + range(rng, -1.4, 1.4);
  const dist = range(rng, GRAVES.near, GRAVES.far);
  return { x: origin.x + Math.sin(angle) * dist, z: origin.z + Math.cos(angle) * dist };
}

/** A scattered spot within the cluster, at least `minGap` from every other grave (no lines, no rings). */
function graveSpot(world: World, center: Vec2, placed: readonly Vec2[]): Vec2 {
  const rng = world.field.rng;
  let best = center;
  let bestGap = -1;
  for (let attempt = 0; attempt < 8; attempt++) {
    const a = range(rng, 0, Math.PI * 2);
    const r = GRAVES.spread * Math.sqrt(range(rng, 0.04, 1));
    const spot = { x: center.x + Math.sin(a) * r, z: center.z + Math.cos(a) * r };
    let gap = Infinity;
    for (const p of placed) gap = Math.min(gap, distance(p, spot));
    if (gap >= GRAVES.minGap) return spot;
    if (gap > bestGap) {
      bestGap = gap;
      best = spot;
    }
  }
  return best;
}

/**
 * Raises up to `count` graves in one scattered cluster, drawn from the field's own stream.
 * The first `climbers` each let one scarecrow out after rising. At most GRAVES.max stand at once.
 */
export function raiseGraves(world: World, count: number, climbers: number): Foe[] {
  const standing = standingGraves(world);
  const n = Math.min(count, GRAVES.max - standing.length);
  if (n <= 0) return [];
  const center = clusterCenter(world);
  const placed: Vec2[] = standing.map((g) => g.pos);
  const raised: Foe[] = [];
  for (let i = 0; i < n; i++) {
    const grave = spawnFieldFoe(world, 'grave', graveSpot(world, center, placed));
    if (!grave) break;
    placed.push(grave.pos);
    // The climb timer; `attacks` 0 = a scarecrow still waits inside.
    grave.attackT = FOES.grave.riseTime + MIDNIGHT.climbDelay;
    grave.attacks = i < climbers ? 0 : 1;
    raised.push(grave);
  }
  return raised;
}

/** A passing run: every standing grave crumbles, one after another. Returns how many. */
export function crumbleGraves(world: World): number {
  let i = 0;
  for (const grave of standingGraves(world)) {
    const delay = i * GRAVES.crumbleStagger;
    grave.phase = 'dying';
    // Negative time holds the grave whole until its turn in the stagger.
    grave.phaseT = -delay;
    grave.marked = false;
    emit(world, { type: 'crumble', foeId: grave.id, x: grave.pos.x, z: grave.pos.z, delay });
    i++;
  }
  return i;
}

/** Advances one grave. A climber lets its scarecrow out once, only while Kiro works. Returns false to remove it. */
export function stepGrave(world: World, grave: Foe, dt: number): boolean {
  const spec = FOES.grave;
  if (grave.phase === 'dying') return grave.phaseT < spec.dieTime;
  if (grave.phase === 'rising' && grave.phaseT >= spec.riseTime) {
    grave.phase = 'active';
    grave.phaseT = 0;
  }
  if (!world.running) return true;
  grave.attackT -= dt;
  if (grave.attacks === 0 && grave.attackT <= 0) {
    grave.attacks = 1;
    const a = range(world.field.rng, 0, Math.PI * 2);
    spawnFieldFoe(world, 'scarecrow', { x: grave.pos.x + Math.sin(a) * 1.1, z: grave.pos.z + Math.cos(a) * 1.1 });
  }
  return true;
}
