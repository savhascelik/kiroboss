import { escapeDirection, insideAttack } from '../attacks/shapes.js';
import { damageFoe } from '../combat.js';
import { hashUnit } from '../rng.js';
import { recordMoment } from '../show/round.js';
import { emitHeadline, fieldNow } from '../show/words.js';
import type { AttackKind, Foe, FoeAttack, Hero, World } from '../types.js';
import { emit } from '../world.js';

export const DODGE = {
  speed: 18,
  seconds: 0.2,
  cooldown: 0.7,
  /** A dodge with this little wind-up left is perfect. */
  perfectWindow: 0.18,
  /** The auto hero dodges once this little wind-up is left. */
  aiLead: 0.28,
  /** Share of auto dodges that wait for the perfect moment. */
  aiPerfectShare: 0.2,
  aiPerfectAt: 0.08,
  /** Threat shapes are grown by this much when reading them. */
  margin: 0.4,
  counterFreeze: 1.5,
  counterDamage: 2,
} as const;

/** How likely the auto hero reads each attack in time. */
export const AI_DODGE_CHANCE: Readonly<Record<AttackKind, number>> = {
  slam: 1,
  sweep: 1,
  roll: 1,
  scythe: 0.85,
  charge: 0.8,
  volley: 0.7,
  bite: 0.5,
  swoop: 0.5,
};

export interface Threat {
  foe: Foe;
  attack: FoeAttack;
  /** Wind-up seconds left. */
  remaining: number;
}

/** The most urgent wind-up whose shape holds the hero, or null. */
export function threatFor(world: World, hero: Hero): Threat | null {
  let best: Threat | null = null;
  for (const foe of world.foes) {
    const attack = foe.attack;
    if (!attack || !insideAttack(attack, hero.pos, DODGE.margin)) continue;
    const remaining = attack.duration - attack.t;
    if (!best || remaining < best.remaining) best = { foe, attack, remaining };
  }
  return best;
}

/** Perfect dodge: the attacker freezes, loses its wind-up and takes a frost counter. */
function perfectDodge(world: World, hero: Hero, foe: Foe): void {
  world.combat.perfectDodges += 1;
  world.round.perfectDodges += 1;
  if (hero.peerId === null) {
    recordMoment(world, 'perfect', hero.pos.x, hero.pos.z);
    emitHeadline(world, 'PERFECT', hero.pos.x, hero.pos.z, fieldNow(world));
  }
  foe.frozen = DODGE.counterFreeze;
  foe.attack = null;
  emit(world, { type: 'counter', heroId: hero.id, foeId: foe.id, x: foe.pos.x, z: foe.pos.z });
  damageFoe(world, foe, DODGE.counterDamage, hero);
}

/** Starts a dodge along (dirX, dirZ); a zero direction dodges backwards. Iframes last while in 'dodge'. */
export function startDodge(world: World, hero: Hero, dirX: number, dirZ: number, player: boolean): void {
  let len = Math.hypot(dirX, dirZ);
  if (len < 1e-6) {
    dirX = -Math.sin(hero.facing);
    dirZ = -Math.cos(hero.facing);
    len = 1;
  }
  const c = hero.combat;
  c.dirX = dirX / len;
  c.dirZ = dirZ / len;
  c.dodgeT = 0;
  c.dodgeCd = DODGE.cooldown;
  const threat = threatFor(world, hero);
  c.perfect = threat !== null && threat.remaining <= DODGE.perfectWindow;
  hero.action = 'dodge';
  hero.actionT = 0;
  hero.vel.x = c.dirX * DODGE.speed;
  hero.vel.z = c.dirZ * DODGE.speed;
  const facing = Math.atan2(c.dirX, c.dirZ);
  emit(world, { type: 'dodge', heroId: hero.id, x: hero.pos.x, z: hero.pos.z, facing, perfect: c.perfect, player });
  if (c.perfect && threat) perfectDodge(world, hero, threat.foe);
}

/** True when the hero may start a dodge now. */
export function canDodge(hero: Hero): boolean {
  return hero.combat.dodgeCd <= 0 && hero.action !== 'stagger' && hero.action !== 'leave' && hero.action !== 'dodge';
}

/**
 * The auto hero reads telegraphs: shortly before a wind-up that holds it resolves, it dodges out.
 * Whether it reads an attack, and whether it waits for the perfect moment, is a pure hash.
 */
export function autoDodge(world: World, hero: Hero): boolean {
  if (!canDodge(hero)) return false;
  const threat = threatFor(world, hero);
  if (!threat || threat.remaining > DODGE.aiLead) return false;
  const { foe, attack } = threat;
  const key = foe.look + foe.attacks;
  if (hashUnit(key, hero.id) >= AI_DODGE_CHANCE[attack.kind]) return false;
  if (hashUnit(key, hero.id + 7) < DODGE.aiPerfectShare && threat.remaining > DODGE.aiPerfectAt) return false;
  const dir = escapeDirection(attack, hero.pos);
  startDodge(world, hero, dir.x, dir.z, false);
  return true;
}
