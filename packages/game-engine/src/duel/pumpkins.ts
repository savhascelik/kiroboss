import { DUEL_RULES } from '@kiro-boss/protocol';
import { nextRandom, range } from '../rng.js';
import type { DuelState, PumpkinState } from './spirit.js';
import { DUEL_TUNING } from './tuning.js';

function gapAt(state: DuelState, x: number, z: number): number {
  let gap = Infinity;
  for (const s of state.spirits) gap = Math.min(gap, Math.hypot(s.x - x, s.z - z));
  for (const p of state.pumpkins) if (p.phase !== 'cut') gap = Math.min(gap, Math.hypot(p.x - x, p.z - z));
  return gap;
}

function spawnPumpkin(state: DuelState): void {
  let best = { x: 0, z: 0, gap: -1 };
  for (let attempt = 0; attempt < 8; attempt++) {
    const angle = range(state.rng, 0, Math.PI * 2);
    const r = DUEL_RULES.pumpkinRadius * Math.sqrt(nextRandom(state.rng));
    const x = Math.sin(angle) * r;
    const z = Math.cos(angle) * r;
    const gap = gapAt(state, x, z);
    if (gap > best.gap) best = { x, z, gap };
    if (gap >= DUEL_TUNING.pumpkinGap) break;
  }
  state.pumpkins.push({ id: state.nextPumpkinId++, x: best.x, z: best.z, phase: 'rising', t: 0 });
}

/** Ripens, clears and seeds duel pumpkins: one every `pumpkinEvery` seconds, at most `maxPumpkins` alive. */
export function stepPumpkins(state: DuelState, dt: number): void {
  for (const p of state.pumpkins) {
    p.t += dt;
    if (p.phase === 'rising' && p.t >= DUEL_TUNING.pumpkinRise) {
      p.phase = 'ripe';
      p.t = 0;
    }
  }
  state.pumpkins = state.pumpkins.filter((p) => !(p.phase === 'cut' && p.t >= DUEL_TUNING.cutLinger));
  state.spawnT -= dt;
  if (state.spawnT <= 0) {
    state.spawnT += DUEL_RULES.pumpkinEvery;
    const alive = state.pumpkins.filter((p) => p.phase !== 'cut').length;
    if (alive < DUEL_RULES.maxPumpkins) spawnPumpkin(state);
  }
}

export function findPumpkin(state: DuelState, id: number): PumpkinState | null {
  return state.pumpkins.find((p) => p.id === id) ?? null;
}

/** Nearest ripe pumpkin to a point, within `limit`. */
export function nearestRipe(state: DuelState, x: number, z: number, limit = Infinity): { pumpkin: PumpkinState; d: number } | null {
  let found: { pumpkin: PumpkinState; d: number } | null = null;
  for (const p of state.pumpkins) {
    if (p.phase !== 'ripe') continue;
    const d = Math.hypot(p.x - x, p.z - z);
    if (d <= limit && (!found || d < found.d)) found = { pumpkin: p, d };
  }
  return found;
}
