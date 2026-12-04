import { DUEL_RULES } from '@kiro-boss/protocol';

/** Movement and feel constants of the duel simulation. The rules themselves live in DUEL_RULES. */
export const DUEL_TUNING = {
  runSpeed: 5.2,
  dashSpeed: 18,
  dashTime: 0.18,
  /** Seconds a strike or frost release stays visible as the spirit's action. */
  strikeShow: 0.25,
  frostShow: 0.35,
  pumpkinRise: 0.8,
  cutLinger: 0.6,
  /** Minimum gap between a new pumpkin and spirits or other pumpkins. */
  pumpkinGap: 1.6,
  /** Aiming this close to a ripe pumpkin means "harvest it". */
  pumpkinSlack: 1,
  /** Melee targets are approached to this share of the strike reach. */
  approach: 0.8,
  separation: 0.9,
  /** Share of the overshoot beyond the soft radius removed per second. */
  pushBack: 3,
} as const;

export interface BrainStyle {
  /** Seconds between decisions. */
  think: number;
  /** Charge needed before frost is released. */
  frostAt: number;
  frostRange: number;
  /** >1 prefers the opponent, <1 prefers pumpkins. */
  harvestBias: number;
}

/** The auto brain that takes over an idle player's spirit. */
export const AUTO_BRAIN: BrainStyle = { think: 0.1, frostAt: 2, frostRange: DUEL_RULES.frostRange, harvestBias: 1 };

/** The Duel Champion Ghost: same brain, slower reactions, patient frost. */
export const GHOST = {
  think: 0.25,
  speed: 0.92,
  strikeCooldownBonus: 0.1,
  frostAt: DUEL_RULES.maxCharge,
  /** Releases this much inside its weapon's peak range (crescent: 7 - 1 = 6). */
  frostMargin: 1,
} as const;

export const COUNTDOWN_TICKS = Math.round(DUEL_RULES.countdownSeconds * 60);
export const ROUND_TICKS = Math.round(DUEL_RULES.roundSeconds * 60);
