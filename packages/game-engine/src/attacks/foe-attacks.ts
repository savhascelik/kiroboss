import { ATTACK_RETRY, BOSS_PATTERN, FOE_ATTACKS, type AttackSpec } from '../combat-tuning.js';
import { isPresenceHero } from '../peers.js';
import { CROW_CALL } from '../field/field-tuning.js';
import { hashUnit, range } from '../rng.js';
import { spawnFieldFoe } from '../spawn.js';
import type { Foe, FoeAttack, Hero, Vec2, World } from '../types.js';
import { angleTo, distance, emit } from '../world.js';
import { hitHero } from './hit-hero.js';
import { insideAttack } from './shapes.js';

/** Heroes a foe can aim at and hit: not leaving, not a resting window. */
export function canBeAttacked(hero: Hero): boolean {
  return hero.action !== 'leave' && !isPresenceHero(hero);
}

function nearestTarget(world: World, foe: Foe): Hero | null {
  let best: Hero | null = null;
  let bestD = Infinity;
  for (const hero of world.heroes) {
    if (!canBeAttacked(hero)) continue;
    const d = distance(hero.pos, foe.pos);
    if (d < bestD) {
      bestD = d;
      best = hero;
    }
  }
  return best;
}

/** The attack this foe winds up next: the boss walks its pattern, others have one. */
export function nextSpec(foe: Foe): AttackSpec | null {
  if (foe.kind === 'boss') return BOSS_PATTERN[(foe.look + foe.attacks) % BOSS_PATTERN.length]!;
  return FOE_ATTACKS[foe.kind]?.[0] ?? null;
}

function specOf(foe: Foe, attack: FoeAttack): AttackSpec {
  return (foe.kind === 'boss' ? BOSS_PATTERN : FOE_ATTACKS[foe.kind] ?? []).find((s) => s.kind === attack.kind)!;
}

function volleyPoints(foe: Foe, at: Vec2): Vec2[] {
  const base = hashUnit(foe.look, foe.attacks) * Math.PI * 2;
  const points: Vec2[] = [];
  for (let i = 0; i < 3; i++) {
    const a = base + (i * Math.PI * 2) / 3;
    const d = i === 0 ? 0.3 : 0.6 + 0.8 * hashUnit(foe.look + i, foe.attacks);
    points.push({ x: at.x + Math.sin(a) * d, z: at.z + Math.cos(a) * d });
  }
  return points;
}

function begin(world: World, foe: Foe, spec: AttackSpec, hero: Hero): void {
  const facing = angleTo(foe.pos, hero.pos);
  const origin =
    spec.shape === 'volley'
      ? { x: hero.pos.x, z: hero.pos.z }
      : { x: foe.pos.x + Math.sin(facing) * spec.ahead, z: foe.pos.z + Math.cos(facing) * spec.ahead };
  const attack: FoeAttack = {
    kind: spec.kind,
    shape: spec.shape,
    t: 0,
    duration: spec.windup,
    x: origin.x,
    z: origin.z,
    facing,
    radius: spec.radius,
    length: spec.length,
    halfWidth: spec.halfWidth,
    halfAngle: spec.halfAngle,
    points: spec.shape === 'volley' ? volleyPoints(foe, hero.pos) : [],
  };
  foe.attack = attack;
  foe.attacks += 1;
  emit(world, { type: 'telegraph', foeId: foe.id, kind: spec.kind, x: attack.x, z: attack.z, facing, duration: attack.duration });
}

function resolve(world: World, foe: Foe, attack: FoeAttack): void {
  const spec = specOf(foe, attack);
  foe.attack = null;
  emit(world, { type: 'foeAttack', foeId: foe.id, kind: attack.kind, x: attack.x, z: attack.z, facing: attack.facing });
  // The slam keeps its own effect, so its visuals and sound still play.
  if (attack.kind === 'slam') emit(world, { type: 'slam', foeId: foe.id, x: foe.pos.x, z: foe.pos.z });
  if (foe.kind === 'boss') world.stats.combo = 0;
  for (const hero of world.heroes) {
    if (!canBeAttacked(hero) || hero.action === 'dodge') continue;
    if (insideAttack(attack, hero.pos)) hitHero(world, foe, hero, attack, spec);
  }
  if (attack.kind === 'roll') {
    foe.pos.x = attack.x + Math.sin(attack.facing) * attack.length;
    foe.pos.z = attack.z + Math.cos(attack.facing) * attack.length;
  }
  const [lo, hi] = spec.every;
  foe.attackT = lo + (hi - lo) * hashUnit(foe.look, foe.attacks);
}

/**
 * A scarecrow calls crows every CROW_CALL.every seconds of its life while it has fewer than
 * CROW_CALL.own alive and the field keeps at most CROW_CALL.total. Timing is its age, not a draw.
 */
function callCrows(world: World, foe: Foe, dt: number): void {
  if (!world.running || Math.floor(foe.age / CROW_CALL.every) === Math.floor((foe.age - dt) / CROW_CALL.every)) return;
  const crows = world.foes.filter((f) => f.kind === 'crow' && f.phase !== 'dying');
  if (crows.filter((c) => c.ownerId === foe.id).length >= CROW_CALL.own) return;
  if (crows.length + CROW_CALL.flock > CROW_CALL.total) return;
  for (let i = 0; i < CROW_CALL.flock; i++) {
    const a = range(world.field.rng, 0, Math.PI * 2);
    const crow = spawnFieldFoe(world, 'crow', { x: foe.pos.x + Math.sin(a) * 1.4, z: foe.pos.z + Math.cos(a) * 1.4 });
    if (crow) crow.ownerId = foe.id;
  }
  const hero = nearestTarget(world, foe);
  const facing = hero ? angleTo(foe.pos, hero.pos) : 0;
  emit(world, { type: 'telegraph', foeId: foe.id, kind: 'swoop', x: foe.pos.x, z: foe.pos.z, facing, duration: 0.4 });
}

/**
 * Advances one active foe's attack: winds up aimed at the nearest hero in range and resolves at
 * `duration`. Attacks only start and resolve while the world runs; timing variety uses no RNG draw.
 */
export function stepFoeAttack(world: World, foe: Foe, dt: number): void {
  if (foe.kind === 'scarecrow') callCrows(world, foe, dt);
  const attack = foe.attack;
  if (attack) {
    if (!world.running) {
      foe.attack = null;
      return;
    }
    attack.t += dt;
    if (attack.t >= attack.duration - 1e-9) resolve(world, foe, attack);
    return;
  }
  const spec = nextSpec(foe);
  if (!spec) return;
  foe.attackT -= dt;
  if (foe.attackT > 0) return;
  const hero = world.running && foe.phase === 'active' && foe.frozen <= 0 ? nearestTarget(world, foe) : null;
  if (!hero || distance(hero.pos, foe.pos) > spec.trigger) {
    foe.attackT = ATTACK_RETRY;
    return;
  }
  begin(world, foe, spec, hero);
}
