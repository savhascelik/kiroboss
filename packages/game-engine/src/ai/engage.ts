import { insideAttack } from '../attacks/shapes.js';
import { hashUnit } from '../rng.js';
import { FOES, HERO, STYLES } from '../tuning.js';
import type { Foe, Hero, World } from '../types.js';
import { angleTo, distance, emit } from '../world.js';
import { steer, turnToward } from './motion.js';

export const ENGAGE = {
  /** Targets with at least this much max HP are fought in combos with disengages. */
  bigHp: 5,
  disengageSeconds: 0.7,
  /** Extra gap beyond reach the hero backs out to. */
  orbitGap: 2.0,
  orbitSpeed: 4.2,
  /** Radians around the target the hero re-enters from. */
  reenterAngle: 1.1,
  /** Gap beyond reach the hero circles at while a boss winds up. */
  telegraphGap: 0.6,
} as const;

/** comboLeft value that asks for a disengage once the current swing ends. */
const DISENGAGE_PENDING = -1;

export function isBigFoe(foe: Foe): boolean {
  return foe.maxHp >= ENGAGE.bigHp;
}

/** Called as a strike starts on `target`: counts the combo and queues the disengage after its last hit. */
export function countCombo(hero: Hero, target: Foe): void {
  if (!isBigFoe(target)) return;
  const c = hero.combat;
  if (c.comboLeft <= 0) c.comboLeft = 2 + Math.floor(hashUnit(hero.id, hero.strikes) * 2);
  c.comboLeft -= 1;
  if (c.comboLeft === 0) c.comboLeft = DISENGAGE_PENDING;
}

function dash(world: World, hero: Hero, aim: number, speed: number): void {
  hero.action = 'dash';
  hero.actionT = 0;
  hero.dashCooldown = HERO.dashCooldown;
  hero.vel.x = Math.sin(aim) * speed;
  hero.vel.z = Math.cos(aim) * speed;
  emit(world, { type: 'dash', heroId: hero.id, x: hero.pos.x, z: hero.pos.z, facing: aim });
}

/** Circles the target at `gap` beyond its radius, on the hero's orbit side, facing it. */
function orbit(hero: Hero, target: Foe, gap: number, dt: number): void {
  const a = angleTo(target.pos, hero.pos);
  const radius = FOES[target.kind].radius + gap;
  const correct = Math.max(-1.5, Math.min(1.5, (radius - distance(hero.pos, target.pos)) * 2));
  const s = hero.combat.orbitSide;
  const vx = Math.cos(a) * s * ENGAGE.orbitSpeed + Math.sin(a) * correct * ENGAGE.orbitSpeed * 0.5;
  const vz = -Math.sin(a) * s * ENGAGE.orbitSpeed + Math.cos(a) * correct * ENGAGE.orbitSpeed * 0.5;
  const len = Math.hypot(vx, vz) || 1;
  hero.action = 'run';
  hero.facing = turnToward(hero.facing, angleTo(hero.pos, target.pos), dt * 10);
  steer(hero, vx / len, vz / len, Math.min(len, ENGAGE.orbitSpeed * 1.3), dt);
}

/** The boss winds up and the hero is clear of it: circle instead of walking into the blow. */
function waitOutBoss(hero: Hero, target: Foe): boolean {
  return target.kind === 'boss' && target.attack !== null && !insideAttack(target.attack, hero.pos, 0.4);
}

/**
 * Movement against a big target. Returns false when the plain chase should run instead
 * (a small target, or the hero is free to walk in and strike).
 */
export function engage(world: World, hero: Hero, target: Foe, dt: number): boolean {
  if (!isBigFoe(target)) return false;
  const c = hero.combat;
  const reach = STYLES[hero.style].reach;
  if (c.comboLeft === DISENGAGE_PENDING) {
    // Back out to a new angle around the target, then circle it for a moment.
    c.comboLeft = 0;
    c.orbitSide = c.orbitSide === 1 ? -1 : 1;
    c.disengageT = ENGAGE.disengageSeconds;
    const a = angleTo(target.pos, hero.pos) + c.orbitSide * ENGAGE.reenterAngle;
    const r = FOES[target.kind].radius + reach + ENGAGE.orbitGap;
    const goal = { x: target.pos.x + Math.sin(a) * r, z: target.pos.z + Math.cos(a) * r };
    const aim = angleTo(hero.pos, goal);
    if (hero.dashCooldown <= 0) dash(world, hero, aim, HERO.dashSpeed);
    else orbit(hero, target, reach + ENGAGE.orbitGap, dt);
    return true;
  }
  if (c.disengageT > 0) {
    c.disengageT = Math.max(0, c.disengageT - dt);
    if (c.disengageT > 0) {
      orbit(hero, target, reach + ENGAGE.orbitGap, dt);
      return true;
    }
    // Dash back in from the new angle, stopping short of the target.
    const gap = distance(hero.pos, target.pos) - FOES[target.kind].radius;
    if (hero.dashCooldown <= 0 && gap > reach) {
      dash(world, hero, angleTo(hero.pos, target.pos), Math.min(HERO.dashSpeed, (gap - reach * 0.6) / HERO.dashTime));
      return true;
    }
    return false;
  }
  if (waitOutBoss(hero, target)) {
    orbit(hero, target, reach + ENGAGE.telegraphGap, dt);
    return true;
  }
  return false;
}
