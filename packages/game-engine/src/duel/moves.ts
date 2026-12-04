import { DUEL_MOVES, DUEL_RULES } from '@kiro-boss/protocol';
import type { DuelState, SpiritState } from './spirit.js';
import { DUEL_TUNING } from './tuning.js';

/**
 * While the strike cools down, the spirit keeps its distance: it moves toward the ring at
 * reach x spacing around the opponent and sidesteps along it. The sidestep direction flips
 * every sidestepFlipSeconds, offset by side, so the two spirits circle instead of mirroring.
 */
export function holdSpacing(state: DuelState, s: SpiritState, foe: SpiritState, dt: number): void {
  let nx = s.x - foe.x;
  let nz = s.z - foe.z;
  const d = Math.hypot(nx, nz);
  if (d > 1e-6) {
    nx /= d;
    nz /= d;
  } else {
    nx = s.side === 0 ? -1 : 1;
    nz = 0;
  }
  const ring = s.reach * DUEL_MOVES.spacing;
  const run = DUEL_TUNING.runSpeed * s.speed * dt;
  const radial = Math.max(-run, Math.min(run, ring - d));
  const sign = (Math.floor(state.time / DUEL_MOVES.sidestepFlipSeconds) + s.side) % 2 === 0 ? 1 : -1;
  const side = DUEL_MOVES.sidestepSpeed * s.speed * dt * sign;
  s.x += nx * radial - nz * side;
  s.z += nz * radial + nx * side;
  s.facing = Math.atan2(foe.x - s.x, foe.z - s.z);
  if (s.actionT <= 0) s.action = 'run';
}

/** Soft arena edge and spirit separation. Nothing marks the edge; the fog hides it. */
export function constrain(state: DuelState, dt: number): void {
  const k = Math.min(1, DUEL_TUNING.pushBack * dt);
  for (const s of state.spirits) {
    const r = Math.hypot(s.x, s.z);
    if (r > DUEL_RULES.arenaRadius) {
      const scale = (r - (r - DUEL_RULES.arenaRadius) * k) / r;
      s.x *= scale;
      s.z *= scale;
    }
  }
  const [a, b] = state.spirits;
  const d = Math.hypot(b.x - a.x, b.z - a.z);
  if (d < DUEL_TUNING.separation && d > 1e-6) {
    const push = (DUEL_TUNING.separation - d) / 2;
    const nx = (b.x - a.x) / d;
    const nz = (b.z - a.z) / d;
    a.x -= nx * push;
    a.z -= nz * push;
    b.x += nx * push;
    b.z += nz * push;
  }
}
