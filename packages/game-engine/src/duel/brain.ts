import { nearestRipe } from './pumpkins.js';
import type { DuelState, SpiritState } from './spirit.js';
import type { BrainStyle } from './tuning.js';

/**
 * Shared duel brain. Harvest the nearest ripe pumpkin while charge is below the
 * frost threshold and that pumpkin is nearer than the opponent; otherwise close
 * in and strike. Release frost once charged and the opponent is in range.
 */
export function think(state: DuelState, s: SpiritState, style: BrainStyle): void {
  const foe = state.spirits[1 - s.side]!;
  const dFoe = Math.hypot(foe.x - s.x, foe.z - s.z);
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
