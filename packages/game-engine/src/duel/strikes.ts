import { DUEL_CLASH, DUEL_RULES, DUEL_WEAPONS, duelDamage, PEAK_ATTACKS, strikesClash } from '@kiro-boss/protocol';
import { emitFx, type DuelState, type SpiritState } from './spirit.js';
import { DUEL_TUNING } from './tuning.js';

const round2 = (v: number) => Math.round(v * 100) / 100;

function opponentOf(state: DuelState, s: SpiritState): SpiritState {
  return state.spirits[1 - s.side]!;
}

function hit(state: DuelState, from: SpiritState, damage: number, frost: boolean, freeze: number): void {
  const target = opponentOf(state, from);
  target.hp = Math.max(0, target.hp - damage);
  if (frost) target.frozen = Math.max(target.frozen, freeze);
  else if (target.frozen <= 0) target.stagger = DUEL_RULES.staggerSeconds;
  emitFx(state, { kind: 'hit', from: from.side, damage, frost });
}

/**
 * Releases the harvest charge as the weapon's peak attack. In range, the whole edge-scaled damage
 * is split over the attack's hits (the last takes the rounding remainder) and freezes the target.
 */
export function releasePeak(state: DuelState, s: SpiritState): void {
  s.frostQueued = false;
  const c = s.charge;
  if (c < 1) return;
  s.charge = 0;
  s.action = 'frost';
  s.actionT = DUEL_TUNING.frostShow;
  const foe = opponentOf(state, s);
  s.facing = Math.atan2(foe.x - s.x, foe.z - s.z);
  const peak = PEAK_ATTACKS[s.weapon];
  const inRange = Math.hypot(foe.x - s.x, foe.z - s.z) <= peak.range;
  emitFx(state, { kind: 'peak', by: s.side, charge: c, hit: inRange });
  if (!inRange) return;
  const total = duelDamage(peak.damagePerCharge * c, s.weapon, foe.weapon);
  const each = round2(total / peak.hits);
  const freeze = peak.freezePerCharge * c;
  for (let i = 0; i < peak.hits; i++) {
    const damage = i === peak.hits - 1 ? round2(total - each * (peak.hits - 1)) : each;
    hit(state, s, damage, true, freeze);
  }
}

/** Starts a swing; the cooldown runs from here. */
export function strikeAt(s: SpiritState): void {
  s.strikeCd = s.strikeCooldown;
  s.action = 'strike';
  s.actionT = DUEL_TUNING.strikeShow;
}

/** A melee strike on the opponent waits DUEL_CLASH.windowTicks for an answering strike before it lands. */
export function strikeOpponent(state: DuelState, s: SpiritState): void {
  strikeAt(s);
  const foe = opponentOf(state, s);
  s.pending = { tick: state.tick, damage: duelDamage(DUEL_WEAPONS[s.weapon].damage, s.weapon, foe.weapon) };
}

function clash(state: DuelState): void {
  const [a, b] = state.spirits;
  a.pending = null;
  b.pending = null;
  for (const s of state.spirits) {
    s.lock = DUEL_CLASH.lockSeconds;
    s.action = 'clash';
    s.actionT = 0;
  }
  const d = Math.hypot(b.x - a.x, b.z - a.z);
  const nx = d > 1e-6 ? (b.x - a.x) / d : a.side === 0 ? 1 : -1;
  const nz = d > 1e-6 ? (b.z - a.z) / d : 0;
  const push = DUEL_CLASH.pushBack / 2;
  a.x -= nx * push;
  a.z -= nz * push;
  b.x += nx * push;
  b.z += nz * push;
  emitFx(state, { kind: 'clash' });
}

/** After both sides stepped: two strikes inside the window lock weapons, an unanswered one lands. */
export function resolveStrikes(state: DuelState): void {
  const [a, b] = state.spirits;
  if (a.pending && b.pending && strikesClash(a.pending.tick, b.pending.tick)) return clash(state);
  for (const s of state.spirits) {
    const pending = s.pending;
    if (!pending || state.tick - pending.tick < DUEL_CLASH.windowTicks) continue;
    s.pending = null;
    hit(state, s, pending.damage, false, 0);
  }
}
