import { DUEL_MOVES } from '@kiro-boss/protocol';
import { canDodge, dodgeAlong } from './dodge.js';
import { nearestRipe } from './pumpkins.js';
import type { DuelState, SpiritState } from './spirit.js';
import type { BrainStyle } from './tuning.js';

/**
 * Dodges sideways from an opponent's visible wind-up within its reach plus brainDodgeSlack.
 * A spirit with its own strike in flight keeps it (that is how clashes happen).
 */
function dodgeWindup(state: DuelState, s: SpiritState, foe: SpiritState, dFoe: number): boolean {
  if (foe.action !== 'windup' || dFoe > foe.reach + DUEL_MOVES.brainDodgeSlack) return false;
  if (s.windup || s.pending || !canDodge(s)) return false;
  const sign = (state.tick + s.side) % 2 === 0 ? 1 : -1;
  const d = dFoe > 1e-6 ? dFoe : 1;
  return dodgeAlong(state, s, (-(foe.z - s.z) / d) * sign, ((foe.x - s.x) / d) * sign);
}

/**
 * Shared duel brain. Dodge a wind-up in reach; harvest the nearest ripe pumpkin while charge
 * is below the frost threshold and that pumpkin is nearer than the opponent; otherwise close
 * in and strike. Release frost once charged and the opponent is in range.
 */
export function think(state: DuelState, s: SpiritState, style: BrainStyle): void {
  const foe = state.spirits[1 - s.side]!;
  const dFoe = Math.hypot(foe.x - s.x, foe.z - s.z);
  dodgeWindup(state, s, foe, dFoe);
  if (s.charge >= style.frostAt && dFoe <= style.frostRange) s.frostQueued = true;
  const ripe = s.charge < style.frostAt ? nearestRipe(state, s.x, s.z) : null;
  if (ripe && ripe.d * style.harvestBias < dFoe) s.intent = { kind: 'pumpkin', id: ripe.pumpkin.id };
  else s.intent = { kind: 'opponent' };
}

/** Runs the brain on its own decision clock. Returns true when it decided this step. */
export function driveBrain(state: DuelState, s: SpiritState, style: BrainStyle, dt: number): boolean {
  s.thinkT -= dt;
  if (s.thinkT > 0) return false;
  s.thinkT += style.think;
  think(state, s, style);
  return true;
}
