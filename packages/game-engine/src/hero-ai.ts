import { autoDodge, DODGE } from './ai/dodge.js';
import { countCombo, engage } from './ai/engage.js';
import { steer, turnToward } from './ai/motion.js';
import { canBeHit, resolveStrike } from './combat.js';
import { isPresenceHero } from './peers.js';
import { FOES, HERO, STYLES } from './tuning.js';
import type { Foe, Hero, World } from './types.js';
import { angleTo, distance, emit, leadHero } from './world.js';

/** Score bonus that sends heroes after a foe holding stolen Code first. */
const THIEF_BONUS = 6;
/** Spreads ring slots evenly however many spirits there are. */
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

function pickTarget(world: World, hero: Hero): Foe | null {
  let best: Foe | null = null;
  let bestScore = Infinity;
  for (const foe of world.foes) {
    if (!canBeHit(foe) && foe.phase !== 'rising') continue;
    if (foe.phase === 'dying' || foe.kind === 'grave') continue;
    let score = distance(hero.pos, foe.pos);
    if (foe.marked) score -= 1000;
    if (world.heroes.some((h) => h !== hero && h.targetId === foe.id)) score += 5;
    if (foe.kind === 'boss' && hero.role !== 'main') score -= 3;
    if (foe.stolen > 0) score -= THIEF_BONUS;
    if (score < bestScore) {
      bestScore = score;
      best = foe;
    }
  }
  return best;
}

function currentTarget(world: World, hero: Hero): Foe | null {
  const foe = world.foes.find((f) => f.id === hero.targetId);
  if (foe && foe.phase !== 'dying') return foe;
  hero.targetId = null;
  return null;
}

function idle(world: World, hero: Hero, dt: number): void {
  const lead = leadHero(world);
  hero.targetId = null;
  if (!world.running) {
    hero.action = 'rest';
    steer(hero, 0, 0, 0, dt);
    return;
  }
  hero.action = 'idle';
  if (lead && lead !== hero) {
    // Each spirit keeps its own place on a loose ring around the lead hero, so many of them read apart.
    const slot = hero.id * GOLDEN_ANGLE + world.march;
    const ring = HERO.ringRadius + (hero.id % 3) * HERO.ringStep;
    const goal = { x: lead.pos.x + Math.sin(slot) * ring, z: lead.pos.z + Math.cos(slot) * ring };
    const gap = distance(hero.pos, goal);
    if (gap > 1.2) {
      const a = angleTo(hero.pos, goal);
      const speed = Math.max(HERO.wanderSpeed, HERO.runSpeed * Math.min(1, gap / 4));
      if (speed > HERO.wanderSpeed * 1.5) hero.action = 'run';
      hero.facing = turnToward(hero.facing, a, dt * 8);
      steer(hero, Math.sin(a), Math.cos(a), speed, dt);
      return;
    }
  }
  const drift = world.march + Math.sin(world.time * 0.4 + hero.id) * 0.8;
  hero.facing = turnToward(hero.facing, drift, dt * 2);
  steer(hero, Math.sin(drift), Math.cos(drift), HERO.wanderSpeed, dt);
}

/** Another open window with no session yet: it rests, and only keeps up with the lead hero. */
function rest(world: World, hero: Hero, dt: number): void {
  const lead = leadHero(world);
  hero.targetId = null;
  if (world.running && lead && lead !== hero && distance(hero.pos, lead.pos) > 7) {
    const a = angleTo(hero.pos, lead.pos);
    hero.action = 'run';
    hero.facing = turnToward(hero.facing, a, dt * 6);
    steer(hero, Math.sin(a), Math.cos(a), HERO.runSpeed * 0.7, dt);
    return;
  }
  hero.action = 'rest';
  steer(hero, 0, 0, 0, dt);
}
function chase(world: World, hero: Hero, target: Foe, dt: number): void {
  const gap = distance(hero.pos, target.pos) - FOES[target.kind].radius;
  const aim = angleTo(hero.pos, target.pos);
  const reach = STYLES[hero.style].reach;
  if (gap <= reach && canBeHit(target)) {
    hero.action = 'strike';
    hero.actionT = 0;
    hero.hitDone = false;
    hero.facing = aim;
    countCombo(hero, target);
    steer(hero, 0, 0, 0, 1);
    return;
  }
  if (gap <= reach) {
    hero.action = 'idle';
    hero.facing = turnToward(hero.facing, aim, dt * 10);
    steer(hero, 0, 0, 0, dt);
    return;
  }
  if (gap > HERO.dashMinDistance && hero.dashCooldown <= 0) {
    hero.action = 'dash';
    hero.actionT = 0;
    hero.facing = aim;
    hero.dashCooldown = HERO.dashCooldown;
    hero.vel.x = Math.sin(aim) * HERO.dashSpeed;
    hero.vel.z = Math.cos(aim) * HERO.dashSpeed;
    emit(world, { type: 'dash', heroId: hero.id, x: hero.pos.x, z: hero.pos.z, facing: aim });
    return;
  }
  hero.action = 'run';
  hero.facing = turnToward(hero.facing, aim, dt * 10);
  const slow = gap < reach + 0.6 ? 0.5 : 1;
  steer(hero, Math.sin(aim), Math.cos(aim), HERO.runSpeed * slow, dt);
}

/**
 * Pushes a hero out of others' space. Spirits without a target keep a wide berth so a crowd reads
 * apart; a hero fighting keeps the tight radius, so melee approaches are not pushed back.
 */
function separate(world: World, hero: Hero, dt: number): void {
  const fighting = hero.targetId !== null;
  const radius = fighting ? HERO.combatSeparation : HERO.separation;
  const rate = fighting ? 4 : HERO.separationRate;
  for (const other of world.heroes) {
    if (other === hero) continue;
    const d = distance(hero.pos, other.pos);
    if (d > 0.001 && d < radius) {
      const push = ((radius - d) / d) * dt * rate;
      hero.pos.x += (hero.pos.x - other.pos.x) * push;
      hero.pos.z += (hero.pos.z - other.pos.z) * push;
    }
  }
}

/** Ends a dash or dodge: keep a little of the burst as a run. */
function endBurst(hero: Hero): void {
  hero.action = 'run';
  hero.vel.x *= 0.25;
  hero.vel.z *= 0.25;
}

export function stepHero(world: World, hero: Hero, dt: number): void {
  const c = hero.combat;
  hero.dashCooldown = Math.max(0, hero.dashCooldown - dt);
  c.dodgeCd = Math.max(0, c.dodgeCd - dt);
  hero.actionT += dt;
  if (hero.action === 'leave') {
    hero.presence = Math.max(0, hero.presence - dt * 0.8);
    steer(hero, 0, 0, 0, dt);
  } else {
    hero.presence = Math.min(1, hero.presence + dt * 1.5);
    if (!isPresenceHero(hero)) autoDodge(world, hero);
    if (hero.action === 'stagger') {
      hero.vel.x *= Math.exp(-dt * 5);
      hero.vel.z *= Math.exp(-dt * 5);
      if (hero.actionT >= Math.max(HERO.staggerTime, c.daze)) {
        hero.action = 'idle';
        c.daze = 0;
      }
    } else if (hero.action === 'dodge') {
      c.dodgeT += dt;
      if (c.dodgeT >= DODGE.seconds) {
        endBurst(hero);
        c.perfect = false;
      }
    } else if (hero.action === 'strike') {
      const spec = STYLES[hero.style];
      const target = currentTarget(world, hero);
      if (!hero.hitDone && hero.actionT >= spec.swing * spec.hitAt) {
        hero.hitDone = true;
        if (target) resolveStrike(world, hero, target);
      }
      if (hero.actionT >= spec.swing) hero.action = 'idle';
    } else if (hero.action === 'dash') {
      if (hero.actionT >= HERO.dashTime) endBurst(hero);
    } else if (isPresenceHero(hero)) {
      rest(world, hero, dt);
    } else {
      const target = currentTarget(world, hero) ?? pickTarget(world, hero);
      if (target) {
        hero.targetId = target.id;
        if (!engage(world, hero, target, dt)) chase(world, hero, target, dt);
      } else {
        idle(world, hero, dt);
      }
    }
  }
  hero.pos.x += hero.vel.x * dt;
  hero.pos.z += hero.vel.z * dt;
  separate(world, hero, dt);
}
