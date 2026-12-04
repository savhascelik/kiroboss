import { comboStep, techniqueForCategory, weaponForStyle } from '@kiro-boss/protocol';
import { gainEssence } from './field/essence.js';
import { noteCombo, recordMoment } from './show/round.js';
import { emitHeadline, fieldNow } from './show/words.js';
import { burstOrbs, orbCount } from './orbs.js';
import { FOES, STYLES } from './tuning.js';
import type { Foe, Hero, World } from './types.js';
import { distance, emit } from './world.js';

export function canBeHit(foe: Foe): boolean {
  // Graves are scenery: never struck, never harvested.
  if (foe.phase === 'dying' || foe.kind === 'grave') return false;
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
  // A thief pays back exactly what it took, on top of its own value.
  const stolen = foe.stolen;
  const total = foe.value + stolen;
  emit(world, { type: 'harvest', foeId: foe.id, kind: foe.kind, x: foe.pos.x, z: foe.pos.z, value: total });
  recordMoment(world, 'harvest', foe.pos.x, foe.pos.z);
  if (foe.kind === 'boss') {
    recordMoment(world, 'bossDown', foe.pos.x, foe.pos.z);
    emitHeadline(world, 'HARVEST', foe.pos.x, foe.pos.z, fieldNow(world));
  }
  // A field monster gives essence instead of Code; it only bursts orbs to pay back what it stole.
  if (foe.source === 'field') gainEssence(world, foe, hero);
  if (foe.source === 'event' || total > 0) burstOrbs(world, foe.pos, hero.id, total, foe.practice ? 2 : orbCount(total));
  if (stolen > 0) {
    foe.stolen = 0;
    world.combat.recovered += stolen;
    world.round.codeRecovered += stolen;
    emit(world, { type: 'recover', foeId: foe.id, heroId: hero.id, value: stolen, x: foe.pos.x, z: foe.pos.z, flee: false });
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
