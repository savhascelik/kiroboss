import { SPIRIT_PALETTE, type SpiritColor } from '@kiro-boss/protocol';
import type { HeroRole } from './types.js';

/** One palette for the whole scene: a quiet autumn dusk with a cold energy accent. */
export const PALETTE = {
  fog: 0x3b2f40,
  skyZenith: 0x0e0b16,
  skyHorizon: 0x4a3a48,
  sunGlow: 0xe0894a,
  sunLight: 0xffa766,
  moonLight: 0x8f9cff,
  hemiSky: 0x7d6f9c,
  hemiGround: 0x2a1a10,
  soilDark: 0x1e1510,
  soilLight: 0x4a3426,
  straw: 0x8a6a3e,
  ripe: [0xd8732a, 0xc9611f, 0xe48b3c, 0xb9551c],
  dormant: [0xd8cfb8, 0xb9b294, 0x8e9470, 0x6f7a5a],
  stem: 0x5b4a2c,
  leaves: [0x7a3b1c, 0x9b5a22, 0x5a3a1e, 0x6b6230, 0x8c3f22],
  face: 0xffb752,
  faceHot: 0xffe2a0,
  bossSkin: 0xa63e18,
  wispSkin: 0xe7a35a,
  frost: 0xbfeaff,
  frostDeep: 0x6fc8ff,
  code: 0xb59bff,
  codeCore: 0xf1eaff,
  dirt: 0x3a2618,
  chunk: 0xd27030,
  mark: 0xa98bff,
  spitterSkin: 0x9a9a4a,
  stone: 0x8a8784,
  stoneDust: 0xb7b0a4,
  sack: 0xb89a68,
  rag: 0x4a3a32,
  wood: 0x5e4630,
  blade: 0x9aa3a8,
  crow: 0x17141a,
  beak: 0x6b6358,
  essence: 0x9fd2ff,
  midnightFog: 0x232636,
  midnightLight: 0x8fa6ff,
  midnightSky: 0x7686c4,
} as const;

export interface HeroLook {
  body: number;
  rim: number;
  blade: number;
  trail: number;
  scale: number;
}

export const HERO_LOOKS: Record<HeroRole, HeroLook> = {
  main: { body: 0xfbfaff, rim: 0x9d80ff, blade: 0xbfeaff, trail: 0x9fd8ff, scale: 1.25 },
  window: { body: 0xefe8ff, rim: 0xc39bff, blade: 0xd8b8ff, trail: 0xc4a6ff, scale: 1.1 },
  cli: { body: 0xe8f6f3, rim: 0x6fd6c4, blade: 0xa8f0e0, trail: 0x8fe6d2, scale: 1.1 },
  crew: { body: 0xfff3e4, rim: 0xffb86b, blade: 0xffd9a0, trail: 0xffc98a, scale: 0.85 },
};

/** Look of an online spirit or duel side in its chosen color. */
export function spiritLook(color: SpiritColor): HeroLook {
  const { body, rim, blade, trail } = SPIRIT_PALETTE[color];
  return { body, rim, blade, trail, scale: 1.15 };
}
/**
 * A hero's look. Online spirits wear their chosen color at spirit scale. Local heroes with a
 * spirit (each window, CLI and Crew session, duel sides) wear that color at their role's scale,
 * so a Crew helper stays small. Without a spirit the role's own look is used.
 */
export function heroLook(hero: { role: HeroRole; spirit: SpiritColor | null; peerId: string | null }): HeroLook {
  if (!hero.spirit) return HERO_LOOKS[hero.role];
  const look = spiritLook(hero.spirit);
  return hero.peerId === null ? { ...look, scale: HERO_LOOKS[hero.role].scale } : look;
}
