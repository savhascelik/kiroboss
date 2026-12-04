import type { ToolCategory } from '@kiro-boss/protocol';
import { makeFoe } from './actor-factory.js';
import { ESSENCE } from './field/field-tuning.js';
import { nextRandom, range, type RngState } from './rng.js';
import { FOES, MAX_FOES } from './tuning.js';
import type { Foe, FoeKind, FoeSource, Vec2, World } from './types.js';
import { recordMoment } from './show/round.js';
import { emitHeadline, fieldNow } from './show/words.js';
import { allocId, distance, emit, leadHero } from './world.js';

export interface SpawnOptions {
  at?: Vec2;
  practice?: boolean;
  /** Stream for the spot, look and timing draws; defaults to `world.rng`. Field life passes `world.field.rng`. */
  rng?: RngState;
  source?: FoeSource;
  essence?: number;
}

function pickSpot(world: World, kind: FoeKind, rng: RngState): Vec2 {
  const lead = leadHero(world);
  const origin = lead ? lead.pos : { x: 0, z: 0 };
  const near = kind === 'boss' ? 9 : 4.5;
  const far = kind === 'boss' ? 12 : 11;
  let best: Vec2 = origin;
  let bestGap = -1;
  for (let attempt = 0; attempt < 6; attempt++) {
    const angle = world.march + range(rng, -1.7, 1.7);
    const dist = range(rng, near, far);
    const spot = { x: origin.x + Math.sin(angle) * dist, z: origin.z + Math.cos(angle) * dist };
    let gap = Infinity;
    for (const foe of world.foes) gap = Math.min(gap, distance(foe.pos, spot) - FOES[foe.kind].radius);
    if (gap > 2.2) return spot;
    if (gap > bestGap) {
      bestGap = gap;
      best = spot;
    }
  }
  return best;
}

/** Grows one foe out of the soil. When the field is full the Code ripens an existing foe instead. */
export function spawnFoe(
  world: World,
  kind: FoeKind,
  category: ToolCategory,
  value: number,
  options: SpawnOptions = {},
): Foe | null {
  const practice = options.practice === true;
  const rng = options.rng ?? world.rng;
  const living = world.foes.filter((f) => f.phase !== 'dying');
  if (living.length >= MAX_FOES && kind !== 'boss') {
    if (practice) return null;
    const host = living.find((f) => !f.practice && f.roomBossId === null && f.value > 0);
    if (host) {
      host.value += value;
      world.stats.pendingCode += value;
      return null;
    }
    // A field full of zero-value pumpkins must never swallow real Code: grow anyway.
  }
  const spec = FOES[kind];
  const pos = options.at ?? pickSpot(world, kind, rng);
  const foe = makeFoe({
    id: allocId(world),
    kind,
    category,
    pos: { ...pos },
    hp: spec.hp,
    maxHp: spec.hp,
    phase: 'rising',
    phaseT: 0,
    age: 0,
    value: practice ? 0 : value,
    practice,
    marked: false,
    attackT: kind === 'boss' ? spec.riseTime + 1.2 : range(rng, 2, 5),
    frozen: 0,
    look: Math.floor(nextRandom(rng) * 0xffffffff),
    hitFlash: 0,
    roomBossId: null,
    pulsePeer: null,
    source: options.source ?? 'event',
    essence: options.essence ?? 0,
  });
  world.foes.push(foe);
  if (!practice) world.stats.pendingCode += foe.value;
  if (kind === 'boss' && !practice) world.stats.bosses += 1;
  emit(world, { type: 'spawn', foeId: foe.id, kind, x: pos.x, z: pos.z });
  // Local and shared room bosses both rise with a headline; player-planted practice pumpkins never are bosses.
  if (kind === 'boss') {
    recordMoment(world, 'boss', pos.x, pos.z);
    emitHeadline(world, 'BOSS', pos.x, pos.z, fieldNow(world));
  }
  return foe;
}

/** A field-life monster: value 0, essence of its kind, drawn only from the field's own stream. */
export function spawnFieldFoe(world: World, kind: FoeKind, at?: Vec2): Foe | null {
  const essence = ESSENCE[kind];
  return spawnFoe(world, kind, 'other', 0, { rng: world.field.rng, source: 'field', essence, ...(at ? { at } : {}) });
}

/** A local boss is alive. Shared room bosses do not count, so they never change when local Code rises. */
export function hasLivingBoss(world: World): boolean {
  return world.foes.some((f) => f.kind === 'boss' && f.phase !== 'dying' && f.roomBossId === null);
}
