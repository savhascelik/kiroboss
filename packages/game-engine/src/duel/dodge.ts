import { DUEL_DODGE_TICKS, DUEL_MOVES, DUEL_RULES } from '@kiro-boss/protocol';
import { emitFx, type DuelState, type SpiritState } from './spirit.js';

function opponentOf(state: DuelState, s: SpiritState): SpiritState {
  return state.spirits[1 - s.side]!;
}

/** True while the spirit's dodge burst is running. */
export function dodging(state: DuelState, s: SpiritState): boolean {
  return state.tick - s.dodgeStartTick < DUEL_DODGE_TICKS;
}

/** True when a new dodge would start now. */
export function canDodge(s: SpiritState): boolean {
  return s.frozen <= 0 && s.stagger <= 0 && s.lock <= 0 && s.dodgeCd <= 0;
}

/** Starts a dodge along (dx, dz); a zero vector dodges straight away from the opponent. Cancels the spirit's own wind-up. */
export function dodgeAlong(state: DuelState, s: SpiritState, dx: number, dz: number): boolean {
  if (!canDodge(s)) return false;
  let len = Math.hypot(dx, dz);
  if (len < 1e-6) {
    const foe = opponentOf(state, s);
    dx = s.x - foe.x;
    dz = s.z - foe.z;
    len = Math.hypot(dx, dz);
    if (len < 1e-6) {
      dx = s.side === 0 ? -1 : 1;
      dz = 0;
      len = 1;
    }
  }
  s.dodgeX = dx / len;
  s.dodgeZ = dz / len;
  s.dodgeStartTick = state.tick;
  s.dodgeCd = DUEL_MOVES.dodgeCooldown;
  s.windup = null;
  s.action = 'dodge';
  s.actionT = 0;
  emitFx(state, { kind: 'dash', by: s.side });
  return true;
}

/** A player dodge toward (x, z); aimed at the opponent (or at the spirit itself) it dodges away from the opponent. */
export function startDodge(state: DuelState, s: SpiritState, x: number, z: number): boolean {
  const foe = opponentOf(state, s);
  if (Math.hypot(foe.x - x, foe.z - z) <= DUEL_RULES.aimTargetSlack) return dodgeAlong(state, s, s.x - foe.x, s.z - foe.z);
  return dodgeAlong(state, s, x - s.x, z - s.z);
}

/** Moves a dodging spirit one step. Returns false when it is not dodging. */
export function stepDodge(state: DuelState, s: SpiritState, dt: number): boolean {
  if (!dodging(state, s)) return false;
  s.x += s.dodgeX * DUEL_MOVES.dodgeSpeed * dt;
  s.z += s.dodgeZ * DUEL_MOVES.dodgeSpeed * dt;
  s.action = 'dodge';
  return true;
}
