import { modelTier, type ModelTier, type StrikeStyle, type ToolCategory } from './classify.js';

/** Weapon families. The model picks the family on the field; players pick one before a duel. */
export const WEAPON_FAMILIES = ['hammer', 'crescent', 'daggers', 'lance'] as const;
export type WeaponFamily = (typeof WEAPON_FAMILIES)[number];

export function isWeaponFamily(value: unknown): value is WeaponFamily {
  return typeof value === 'string' && (WEAPON_FAMILIES as readonly string[]).includes(value);
}

export const WEAPON_NAMES: Readonly<Record<WeaponFamily, string>> = {
  hammer: 'Frost hammer',
  crescent: 'Crescent blade',
  daggers: 'Twin daggers',
  lance: 'Frost lance',
};

export const TIER_WEAPONS: Readonly<Record<ModelTier, WeaponFamily>> = {
  heavy: 'hammer',
  balanced: 'crescent',
  light: 'daggers',
  auto: 'lance',
  unknown: 'lance',
};

export function weaponForModel(model: string | null | undefined): WeaponFamily {
  return TIER_WEAPONS[modelTier(model)];
}

/** 1:1 with the engine's strike styles, so Code and the wire `style` field stay as they are. */
export const STYLE_WEAPONS: Readonly<Record<StrikeStyle, WeaponFamily>> = {
  nova: 'hammer',
  blade: 'crescent',
  swift: 'daggers',
  lance: 'lance',
};

export function weaponForStyle(style: StrikeStyle): WeaponFamily {
  return STYLE_WEAPONS[style];
}

const WEAPON_STYLES = Object.fromEntries(
  Object.entries(STYLE_WEAPONS).map(([style, weapon]) => [weapon, style]),
) as Record<WeaponFamily, StrikeStyle>;

export function styleForWeapon(weapon: WeaponFamily): StrikeStyle {
  return WEAPON_STYLES[weapon];
}

/** Techniques within a weapon. The tool category picks one. */
export const TECHNIQUES = ['combo', 'probe', 'dashCut', 'throw', 'spectral', 'pillars', 'basic'] as const;
export type Technique = (typeof TECHNIQUES)[number];

export const CATEGORY_TECHNIQUES: Readonly<Record<ToolCategory, Technique>> = {
  write: 'combo',
  read: 'probe',
  shell: 'dashCut',
  web: 'throw',
  mcp: 'spectral',
  workflow: 'pillars',
  other: 'basic',
};

export function techniqueForCategory(category: ToolCategory): Technique {
  return CATEGORY_TECHNIQUES[category];
}

export const COMBO_HITS = 3;

/** 0, 1, then 2 = finisher. `strikes` is the hero's strike count after the increment. */
export function comboStep(strikes: number): number {
  return strikes < 1 ? 0 : (strikes - 1) % COMBO_HITS;
}

/** A passing test puts the weapon in its peak state for PEAK_STATE.strikes strikes (Hero.empowered > 0). */
export const PEAK_STATE = { strikes: 4, scale: 1.35, glow: 1.6, trailSeconds: 0.5 } as const;

export type WeaponRole = 'area' | 'balanced' | 'speed' | 'reach';

export const WEAPON_ROLES: Readonly<Record<WeaponFamily, WeaponRole>> = {
  hammer: 'area',
  crescent: 'balanced',
  daggers: 'speed',
  lance: 'reach',
};

/** Reach beats speed, speed beats area, area beats reach. Balanced is neutral. */
export const WEAPON_BEATS: Readonly<Record<WeaponFamily, WeaponFamily | null>> = {
  lance: 'daggers',
  daggers: 'hammer',
  hammer: 'lance',
  crescent: null,
};

/** 1 when the attacker's weapon beats the defender's, -1 when it loses, 0 otherwise. */
export function weaponMatchup(attacker: WeaponFamily, defender: WeaponFamily): 1 | 0 | -1 {
  if (WEAPON_BEATS[attacker] === defender) return 1;
  if (WEAPON_BEATS[defender] === attacker) return -1;
  return 0;
}

export const WEAPON_EDGE = { advantage: 1.2, disadvantage: 0.85 } as const;

/** Damage multiplier of the attacker's weapon against the defender's. */
export function weaponEdge(attacker: WeaponFamily, defender: WeaponFamily): number {
  const matchup = weaponMatchup(attacker, defender);
  if (matchup === 1) return WEAPON_EDGE.advantage;
  if (matchup === -1) return WEAPON_EDGE.disadvantage;
  return 1;
}
