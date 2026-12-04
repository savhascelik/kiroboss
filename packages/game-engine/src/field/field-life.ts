import { nextRandom, range } from '../rng.js';
import { spawnFieldFoe } from '../spawn.js';
import { MAX_FOES } from '../tuning.js';
import type { World } from '../types.js';
import { emit } from '../world.js';
import { MIDNIGHT, RESTLESS, SURPRISE } from './field-tuning.js';
import { raiseGraves } from './graves.js';

/** A prompt or tool event: the field calms down and the next wake is drawn again. */
export function resetCalm(world: World): void {
  const field = world.field;
  field.calm = 0;
  field.wakeAt = range(field.rng, RESTLESS.every[0], RESTLESS.every[1]);
}

/** Field monsters alive now; graves are scenery, not monsters. */
export function awakeFieldFoes(world: World): number {
  return world.foes.filter((f) => f.source === 'field' && f.kind !== 'grave' && f.phase !== 'dying').length;
}

/** Field life always leaves `headroom` foe slots for the Code of real events. */
function hasRoom(world: World): boolean {
  return world.foes.filter((f) => f.phase !== 'dying').length < MAX_FOES - RESTLESS.headroom;
}

/** A sleeping field pumpkin wakes: a sprout, a brute after a long calm, a grave with a scarecrow after a longer one. */
function wake(world: World): void {
  const field = world.field;
  if (awakeFieldFoes(world) < RESTLESS.maxAwake && hasRoom(world)) {
    if (field.calm >= RESTLESS.strongerAfter) raiseGraves(world, 1, 1);
    else spawnFieldFoe(world, field.calm >= RESTLESS.strongAfter ? 'brute' : 'sprout');
  }
  field.wakeAt += range(field.rng, RESTLESS.every[0], RESTLESS.every[1]);
}

/** A rare surprise: a scarecrow, a small flock of crows or a brute. */
function surprise(world: World): void {
  const field = world.field;
  field.surpriseAt += range(field.rng, SURPRISE.every[0], SURPRISE.every[1]);
  if (!hasRoom(world)) return;
  const kind = SURPRISE.kinds[Math.floor(nextRandom(field.rng) * SURPRISE.kinds.length)]!;
  if (kind !== 'crow-flock') {
    spawnFieldFoe(world, kind);
    return;
  }
  for (let i = 0; i < 3; i++) spawnFieldFoe(world, 'crow');
}

/** Midnight every MIDNIGHT.every seconds of work: climber graves rise and the atmosphere eases in, then out. */
function stepMidnight(world: World, sdt: number): void {
  const field = world.field;
  if (field.workTime >= field.nextMidnight) {
    field.midnightUntil = field.workTime + MIDNIGHT.seconds;
    field.nextMidnight += MIDNIGHT.every;
    const count = Math.round(range(field.rng, MIDNIGHT.graves[0], MIDNIGHT.graves[1]));
    raiseGraves(world, count, count);
    emit(world, { type: 'midnight', on: true });
  } else if (field.midnightUntil > 0 && field.workTime >= field.midnightUntil) {
    field.midnightUntil = 0;
    emit(world, { type: 'midnight', on: false });
  }
  const ease = MIDNIGHT.fogEase * sdt;
  field.midnight = field.midnightUntil > 0 ? Math.min(1, field.midnight + ease) : Math.max(0, field.midnight - ease);
}

/**
 * Event-less field life. Runs only while Kiro works (`world.running`) on simulated time, and draws
 * only from `world.field.rng`, so the same stream always grows the same field and stopped time freezes it.
 */
export function stepField(world: World, sdt: number): void {
  if (!world.running || sdt <= 0) return;
  const field = world.field;
  field.workTime += sdt;
  field.calm += sdt;
  stepMidnight(world, sdt);
  if (field.calm >= field.wakeAt) wake(world);
  if (field.workTime >= field.surpriseAt) surprise(world);
}
