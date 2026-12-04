import { comboStep, techniqueForCategory, weaponForStyle } from '@kiro-boss/protocol';
import { noteCombo, recordMoment } from './show/round.js';
import { emitHeadline, fieldNow } from './show/words.js';
import { FOES, STYLES } from './tuning.js';
import type { Foe, Hero, World } from './types.js';
import { allocId, distance, emit } from './world.js';

export function canBeHit(foe: Foe): boolean {
  if (foe.phase === 'dying') return false;
  if (foe.phase === 'rising') return foe.phaseT >= FOES[foe.kind].riseTime * 0.5;
  return true;
}

/** Bursts a foe into Code orbs that fly to hero. */
export function harvestFoe(world: World, foe: Foe, hero: Hero): void {
  foe.phase = 'dying';
  foe.phaseT = 0;
  foe.marked = false;
  const stats = world.stats;
  stats.harvests += 1;
  stats.combo += 1;
  stats.bestCombo = Math.max(stats.bestCombo, stats.combo);
  noteCombo(world);
  emit(world, { type: 'harvest', foeId: foe.id, kind: foe.kind, x: foe.pos.x, z: foe.pos.z, value: foe.value });
  recordMoment(world, 'harvest', foe.pos.x, foe.pos.z);
  if (foe.kind === 'boss') {
    recordMoment(world, 'bossDown', foe.pos.x, foe.pos.z);
    emitHeadline(world, 'HARVEST', foe.pos.x, foe.pos.z, fieldNow(world));
  }

  const count = foe.practice ? 2 : Math.max(1, Math.min(8, Math.ceil(foe.value / 12)));
  const share = Math.floor(foe.value / count);
  let rest = foe.value - share * count;
  for (let i = 0; i < count; i++) {
    const value = share + (rest > 0 ? 1 : 0);
    if (rest > 0) rest--;
    world.orbs.push({
      id: allocId(world),
      from: { x: foe.pos.x, z: foe.pos.z },
      heroId: hero.id,
      t: -i * 0.07,
      value,
    });
  }
}

export function damageFoe(world: World, foe: Foe, amount: number, hero: Hero): void {
  if (!canBeHit(foe)) return;
  if (foe.roomBossId !== null) {
    // Shared room boss: the server owns its HP. Only local heroes' damage is reported.
    if (hero.peerId !== null) return;
    world.roomHits[foe.roomBossId] = (world.roomHits[foe.roomBossId] ?? 0) + amount;
    foe.hitFlash = 1;
    return;
  }
  foe.hp -= amount;
  foe.hitFlash = 1;
  if (foe.hp <= 0) harvestFoe(world, foe, hero);
}

/** Lands the hero's current swing on its target, with splash for wide styles. */
export function resolveStrike(world: World, hero: Hero, target: Foe): void {
  const spec = STYLES[hero.style];
  const crit = hero.empowered > 0;
  if (crit) hero.empowered -= 1;
  hero.strikes += 1;
  const damage = spec.damage * (crit ? 2 : 1);
  emit(world, {
    type: 'strike',
    heroId: hero.id,
    foeId: target.id,
    style: hero.style,
    x: target.pos.x,
    z: target.pos.z,
    facing: hero.facing,
    crit,
    weapon: weaponForStyle(hero.style),
    technique: techniqueForCategory(target.category),
    combo: comboStep(hero.strikes),
  });
  if (crit && hero.peerId === null) {
    recordMoment(world, 'critical', target.pos.x, target.pos.z);
    emitHeadline(world, 'CRITICAL', target.pos.x, target.pos.z, fieldNow(world));
  }
  damageFoe(world, target, damage, hero);
  if (spec.splash <= 0) return;
  for (const other of world.foes) {
    if (other === target) continue;
    if (distance(other.pos, target.pos) - FOES[other.kind].radius <= spec.splash) {
      damageFoe(world, other, Math.max(1, Math.floor(damage / 2)), hero);
    }
  }
}
