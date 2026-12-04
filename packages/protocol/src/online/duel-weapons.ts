import { WEAPON_FAMILIES, weaponEdge, type WeaponFamily } from '../weapons.js';
import { DUEL_RULES } from './duel.js';

/** Duel melee per weapon. Server and clients both read this table. */
export interface DuelWeaponSpec {
  damage: number;
  reach: number;
  cooldown: number;
}

export const DUEL_WEAPONS: Readonly<Record<WeaponFamily, DuelWeaponSpec>> = {
  hammer: { damage: 9, reach: 1.9, cooldown: 1.0 },
  crescent: { damage: DUEL_RULES.strikeDamage, reach: DUEL_RULES.strikeReach, cooldown: DUEL_RULES.strikeCooldown },
  daggers: { damage: 3.5, reach: 1.5, cooldown: 0.4 },
  lance: { damage: 6, reach: 2.6, cooldown: 0.85 },
};

export const PEAK_ATTACK_NAMES = ['fissure', 'frostArc', 'shadowChain', 'piercingLance'] as const;
export type PeakAttackName = (typeof PEAK_ATTACK_NAMES)[number];

export interface PeakAttackSpec {
  name: PeakAttackName;
  range: number;
  damagePerCharge: number;
  freezePerCharge: number;
  hits: number;
}

/** The harvest charge release, per weapon. Crescent equals the old frost lance (DUEL_RULES frost*). */
export const PEAK_ATTACKS: Readonly<Record<WeaponFamily, PeakAttackSpec>> = {
  hammer: { name: 'fissure', range: 5.5, damagePerCharge: 11, freezePerCharge: 0.45, hits: 1 },
  crescent: {
    name: 'frostArc',
    range: DUEL_RULES.frostRange,
    damagePerCharge: DUEL_RULES.frostDamagePerCharge,
    freezePerCharge: DUEL_RULES.frostFreezePerCharge,
    hits: 1,
  },
  daggers: { name: 'shadowChain', range: 6, damagePerCharge: 9, freezePerCharge: 0.3, hits: 3 },
  lance: { name: 'piercingLance', range: 9, damagePerCharge: 9, freezePerCharge: 0.5, hits: 1 },
};

/** Two melee strikes on each other whose start ticks differ by <= windowTicks lock instead of hitting. */
export const DUEL_CLASH = { windowTicks: 6, lockSeconds: 0.45, pushBack: 2.4 } as const;

/** The weapon of a player who did not choose one (older clients). */
export const DEFAULT_DUEL_WEAPON: WeaponFamily = 'crescent';

export function strikesClash(aTick: number, bTick: number): boolean {
  return Math.abs(aTick - bTick) <= DUEL_CLASH.windowTicks;
}

/** Base damage scaled by the rock-paper-scissors edge, rounded to 0.01. */
export function duelDamage(base: number, attacker: WeaponFamily, defender: WeaponFamily): number {
  return Math.round(base * weaponEdge(attacker, defender) * 100) / 100;
}

/** Deterministic from the duel seed; an integer mix that never touches the duel RNG. */
export function ghostWeapon(seed: number): WeaponFamily {
  let h = Math.imul((seed | 0) ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return WEAPON_FAMILIES[(h >>> 0) % WEAPON_FAMILIES.length]!;
}
