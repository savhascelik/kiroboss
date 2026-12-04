/**
 * Duel movement rules shared by the arena server and every client: the strike wind-up,
 * the dodge and its perfect window, the frost counter, and spacing with sidesteps.
 */
export const DUEL_MOVES = {
  /** Ticks a melee strike winds up before its clash window opens. */
  windupTicks: 15,
  dodgeSeconds: 0.2,
  dodgeSpeed: 17,
  dodgeCooldown: 1.0,
  /** A dodge begun at most this many ticks before the strike lands is perfect. */
  perfectWindowTicks: 8,
  /** Seconds the attacker staggers after a perfect dodge. */
  perfectStagger: 0.5,
  counterDamage: 8,
  counterFreeze: 0.35,
  /** While the strike cools down, the spirit circles at reach x spacing. */
  spacing: 1.4,
  sidestepSpeed: 2.6,
  sidestepFlipSeconds: 1.3,
  /** Brains dodge a visible wind-up from within the attacker's reach plus this. */
  brainDodgeSlack: 0.8,
} as const;

/** Ticks a dodge keeps its spirit out of reach. */
export const DUEL_DODGE_TICKS = Math.round(DUEL_MOVES.dodgeSeconds * 60);
