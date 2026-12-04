import type { OnlineColor } from '../spirits.js';
import { hasExactKeys, isBool, isInt, isNum, isRecord, oneOf, type Rec } from './guard-kit.js';

/** Shared 1v1 spirit duel rules. Server and clients run the same simulation from these. */
export const DUEL_RULES = {
  countdownSeconds: 3,
  roundSeconds: 60,
  maxHp: 100,
  arenaRadius: 12,
  startX: 5,
  strikeDamage: 6,
  strikeReach: 1.8,
  strikeCooldown: 0.7,
  staggerSeconds: 0.3,
  dashMinDistance: 4,
  dashCooldown: 1.2,
  maxCharge: 3,
  frostDamagePerCharge: 10,
  frostRange: 7,
  frostFreezePerCharge: 0.5,
  pumpkinEvery: 3,
  maxPumpkins: 5,
  pumpkinRadius: 9,
  autoAfter: 1.5,
  aimTargetSlack: 1.5,
  snapshotHz: 10,
  resultSeconds: 4,
} as const;

export type DuelSide = 0 | 1;
/** `dodge`: a quick evasive burst toward (x, z), or away from the opponent when aimed at it. */
export type DuelInput = { kind: 'aim'; x: number; z: number } | { kind: 'frost' } | { kind: 'dodge'; x: number; z: number };
/** `clash`: weapons locked after two strikes landed at the same moment. `windup`: a strike about to swing. */
export const DUEL_ACTIONS = ['idle', 'run', 'dash', 'strike', 'frost', 'stagger', 'frozen', 'clash', 'windup', 'dodge'] as const;
export type DuelAction = (typeof DUEL_ACTIONS)[number];

export interface DuelSpiritSnap {
  x: number;
  z: number;
  facing: number;
  action: DuelAction;
  hp: number;
  charge: number;
  harvests: number;
}

export const DUEL_PUMPKIN_PHASES = ['rising', 'ripe', 'cut'] as const;
export interface DuelPumpkinSnap {
  id: number;
  x: number;
  z: number;
  phase: (typeof DUEL_PUMPKIN_PHASES)[number];
}

export type DuelFx =
  | { kind: 'hit'; from: DuelSide; damage: number; frost: boolean }
  | { kind: 'harvest'; by: DuelSide; pumpkinId: number }
  | { kind: 'dash'; by: DuelSide }
  | { kind: 'clash' }
  /** `by` dodged a strike; a perfect dodge staggers the attacker and counters with frost. */
  | { kind: 'dodge'; by: DuelSide; perfect: boolean }
  /** The weapon-specific release of the harvest charge. */
  | { kind: 'peak'; by: DuelSide; charge: number; hit: boolean };

export interface DuelSnapshot {
  tick: number;
  countdown: number;
  timeLeft: number;
  spirits: [DuelSpiritSnap, DuelSpiritSnap];
  pumpkins: DuelPumpkinSnap[];
  fx: DuelFx[];
}

export const DUEL_END_REASONS = ['knockout', 'time', 'forfeit', 'disconnect'] as const;
export interface DuelResult {
  winner: DuelSide | null;
  reason: (typeof DUEL_END_REASONS)[number];
  hp: [number, number];
  harvests: [number, number];
}

export const GHOST_HANDLE = 'duel-champion-ghost';
export const GHOST_NAME = 'Duel Champion Ghost';
export const GHOST_COLOR: OnlineColor = 'violet';

const SIDES: readonly DuelSide[] = [0, 1];
const AIM_LIMIT = DUEL_RULES.arenaRadius * 1.5;
const POS_LIMIT = 100;

export function isDuelInput(value: unknown): value is DuelInput {
  if (!isRecord(value)) return false;
  if (value.kind === 'frost') return hasExactKeys(value, ['kind']);
  return (
    (value.kind === 'aim' || value.kind === 'dodge') &&
    hasExactKeys(value, ['kind', 'x', 'z']) &&
    isNum(value.x, -AIM_LIMIT, AIM_LIMIT) &&
    isNum(value.z, -AIM_LIMIT, AIM_LIMIT)
  );
}

function isSpiritSnap(value: unknown): value is DuelSpiritSnap {
  return (
    isRecord(value) &&
    hasExactKeys(value, ['x', 'z', 'facing', 'action', 'hp', 'charge', 'harvests']) &&
    isNum(value.x, -POS_LIMIT, POS_LIMIT) &&
    isNum(value.z, -POS_LIMIT, POS_LIMIT) &&
    isNum(value.facing, -7, 7) &&
    oneOf(DUEL_ACTIONS, value.action) &&
    isNum(value.hp, 0, DUEL_RULES.maxHp) &&
    isInt(value.charge, 0, DUEL_RULES.maxCharge) &&
    isInt(value.harvests, 0, 10_000)
  );
}

function isPumpkinSnap(value: unknown): value is DuelPumpkinSnap {
  return (
    isRecord(value) &&
    hasExactKeys(value, ['id', 'x', 'z', 'phase']) &&
    isInt(value.id, 0, 1e9) &&
    isNum(value.x, -POS_LIMIT, POS_LIMIT) &&
    isNum(value.z, -POS_LIMIT, POS_LIMIT) &&
    oneOf(DUEL_PUMPKIN_PHASES, value.phase)
  );
}

function isDuelFx(value: unknown): value is DuelFx {
  if (!isRecord(value)) return false;
  const fx: Rec = value;
  switch (fx.kind) {
    case 'hit':
      return hasExactKeys(fx, ['kind', 'from', 'damage', 'frost']) && oneOf(SIDES, fx.from) && isNum(fx.damage, 0, 1000) && isBool(fx.frost);
    case 'harvest':
      return hasExactKeys(fx, ['kind', 'by', 'pumpkinId']) && oneOf(SIDES, fx.by) && isInt(fx.pumpkinId, 0, 1e9);
    case 'dash':
      return hasExactKeys(fx, ['kind', 'by']) && oneOf(SIDES, fx.by);
    case 'clash':
      return hasExactKeys(fx, ['kind']);
    case 'dodge':
      return hasExactKeys(fx, ['kind', 'by', 'perfect']) && oneOf(SIDES, fx.by) && isBool(fx.perfect);
    case 'peak':
      return (
        hasExactKeys(fx, ['kind', 'by', 'charge', 'hit']) &&
        oneOf(SIDES, fx.by) &&
        isInt(fx.charge, 1, DUEL_RULES.maxCharge) &&
        isBool(fx.hit)
      );
    default:
      return false;
  }
}

function isPair(value: unknown, item: (v: unknown) => boolean): boolean {
  return Array.isArray(value) && value.length === 2 && value.every(item);
}

export function isDuelSnapshot(value: unknown): value is DuelSnapshot {
  return (
    isRecord(value) &&
    hasExactKeys(value, ['tick', 'countdown', 'timeLeft', 'spirits', 'pumpkins', 'fx']) &&
    isInt(value.tick, 0, Number.MAX_SAFE_INTEGER) &&
    isNum(value.countdown, 0, DUEL_RULES.countdownSeconds) &&
    isNum(value.timeLeft, 0, DUEL_RULES.roundSeconds) &&
    isPair(value.spirits, isSpiritSnap) &&
    Array.isArray(value.pumpkins) &&
    value.pumpkins.length <= 16 &&
    value.pumpkins.every(isPumpkinSnap) &&
    Array.isArray(value.fx) &&
    value.fx.length <= 32 &&
    value.fx.every(isDuelFx)
  );
}

export function isDuelResult(value: unknown): value is DuelResult {
  return (
    isRecord(value) &&
    hasExactKeys(value, ['winner', 'reason', 'hp', 'harvests']) &&
    (value.winner === null || oneOf(SIDES, value.winner)) &&
    oneOf(DUEL_END_REASONS, value.reason) &&
    isPair(value.hp, (v) => isNum(v, 0, DUEL_RULES.maxHp)) &&
    isPair(value.harvests, (v) => isInt(v, 0, 10_000))
  );
}
