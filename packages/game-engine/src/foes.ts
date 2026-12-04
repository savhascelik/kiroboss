import { BOSS_SLAM_EVERY, BOSS_SLAM_RADIUS, FOES } from './tuning.js';
import type { Foe, Hero, World } from './types.js';
import { angleTo, distance, emit } from './world.js';

function nearestHero(world: World, foe: Foe): Hero | null {
  let best: Hero | null = null;
  let bestD = Infinity;
  for (const hero of world.heroes) {
    if (hero.action === 'leave') continue;
    const d = distance(hero.pos, foe.pos);
    if (d < bestD) {
      bestD = d;
      best = hero;
    }
  }
  return best;
}

function slam(world: World, boss: Foe): void {
  emit(world, { type: 'slam', foeId: boss.id, x: boss.pos.x, z: boss.pos.z });
  world.stats.combo = 0;
  for (const hero of world.heroes) {
    const d = distance(hero.pos, boss.pos);
    if (d > BOSS_SLAM_RADIUS || hero.action === 'leave') continue;
    const away = angleTo(boss.pos, hero.pos);
    const force = 9 * (1 - d / BOSS_SLAM_RADIUS) + 4;
    hero.action = 'stagger';
    hero.actionT = 0;
    hero.targetId = null;
    hero.vel.x = Math.sin(away) * force;
    hero.vel.z = Math.cos(away) * force;
  }
}

function move(world: World, foe: Foe, dt: number): void {
  const spec = FOES[foe.kind];
  if (foe.kind === 'wisp') {
    const a = foe.age * 1.1 + (foe.look % 628) / 100;
    foe.pos.x += Math.cos(a) * spec.speed * dt;
    foe.pos.z += Math.sin(a) * spec.speed * dt;
    return;
  }
  if (spec.speed <= 0) return;
  const hero = nearestHero(world, foe);
  if (!hero) return;
  const d = distance(hero.pos, foe.pos);
  if (d < spec.radius + 1.4 || d > 14) return;
  // Sprouts hop: they only move during the first part of each hop cycle.
  const hop = foe.kind === 'sprout' ? Math.max(0, Math.sin(foe.age * 6 + foe.look)) : 1;
  const a = angleTo(foe.pos, hero.pos);
  foe.pos.x += Math.sin(a) * spec.speed * hop * dt;
  foe.pos.z += Math.cos(a) * spec.speed * hop * dt;
}

/** Advances one foe. Returns false when it should be removed. */
export function stepFoe(world: World, foe: Foe, dt: number): boolean {
  const spec = FOES[foe.kind];
  foe.age += dt;
  foe.phaseT += dt;
  foe.hitFlash = Math.max(0, foe.hitFlash - dt * 5);
  if (foe.phase === 'dying') return foe.phaseT < spec.dieTime;
  if (foe.phase === 'rising') {
    if (foe.phaseT >= spec.riseTime) {
      foe.phase = 'active';
      foe.phaseT = 0;
    }
    return true;
  }
  if (foe.frozen > 0) {
    foe.frozen = Math.max(0, foe.frozen - dt);
    return true;
  }
  move(world, foe, dt);
  if (foe.kind === 'boss') {
    foe.attackT -= dt;
    if (foe.attackT <= 0) {
      foe.attackT = BOSS_SLAM_EVERY;
      slam(world, foe);
    }
  }
  return true;
}

/** Keeps foes from overlapping each other and the heroes. */
export function resolveOverlaps(world: World): void {
  const foes = world.foes;
  for (let i = 0; i < foes.length; i++) {
    const a = foes[i]!;
    if (a.phase === 'dying' || a.kind === 'wisp') continue;
    for (let j = i + 1; j < foes.length; j++) {
      const b = foes[j]!;
      if (b.phase === 'dying' || b.kind === 'wisp') continue;
      const min = FOES[a.kind].radius + FOES[b.kind].radius + 0.15;
      const d = distance(a.pos, b.pos);
      if (d <= 0.001 || d >= min) continue;
      const push = (min - d) / d / 2;
      const wa = a.kind === 'boss' ? 0 : b.kind === 'boss' ? 2 : 1;
      const wb = 2 - wa;
      const dx = (b.pos.x - a.pos.x) * push;
      const dz = (b.pos.z - a.pos.z) * push;
      a.pos.x -= dx * wa;
      a.pos.z -= dz * wa;
      b.pos.x += dx * wb;
      b.pos.z += dz * wb;
    }
    for (const hero of world.heroes) {
      const min = FOES[a.kind].radius + 0.45;
      const d = distance(a.pos, hero.pos);
      if (d <= 0.001 || d >= min || hero.action === 'dash') continue;
      const push = (min - d) / d;
      hero.pos.x += (hero.pos.x - a.pos.x) * push;
      hero.pos.z += (hero.pos.z - a.pos.z) * push;
    }
  }
}
