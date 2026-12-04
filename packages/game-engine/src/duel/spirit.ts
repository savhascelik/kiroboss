import {
  DUEL_RULES,
  DUEL_WEAPONS,
  type DuelAction,
  type DuelFx,
  type DuelInput,
  type DuelResult,
  type DuelSide,
  type WeaponFamily,
} from '@kiro-boss/protocol';
import type { RngState } from '../rng.js';
import { findPumpkin, nearestRipe } from './pumpkins.js';
import { releasePeak, strikeAt, strikeOpponent } from './strikes.js';
import { DUEL_TUNING, GHOST, type BrainStyle } from './tuning.js';

export type Intent = { kind: 'none' } | { kind: 'point'; x: number; z: number } | { kind: 'opponent' } | { kind: 'pumpkin'; id: number };

export interface SpiritState {
  side: DuelSide;
  x: number;
  z: number;
  facing: number;
  action: DuelAction;
  actionT: number;
  hp: number;
  charge: number;
  harvests: number;
  strikeCd: number;
  dashCd: number;
  dashT: number;
  stagger: number;
  frozen: number;
  /** Seconds left with weapons locked after a clash. */
  lock: number;
  intent: Intent;
  frostQueued: boolean;
  /** Sim time (seconds) of the last player input. */
  lastInput: number;
  thinkT: number;
  speed: number;
  weapon: WeaponFamily;
  reach: number;
  strikeCooldown: number;
  /** A melee strike on the opponent waiting out the clash window. */
  pending: { tick: number; damage: number } | null;
  /** Set for brain-driven sides (ghost); null = player-driven with auto takeover. */
  brain: BrainStyle | null;
}

export interface PumpkinState {
  id: number;
  x: number;
  z: number;
  phase: 'rising' | 'ripe' | 'cut';
  t: number;
}

export interface DuelState {
  tick: number;
  time: number;
  rng: RngState;
  spirits: [SpiritState, SpiritState];
  pumpkins: PumpkinState[];
  nextPumpkinId: number;
  spawnT: number;
  fx: DuelFx[];
  result: DuelResult | null;
}

export function createSpirit(side: DuelSide, brain: BrainStyle | null, playStart: number, weapon: WeaponFamily): SpiritState {
  const ghost = brain !== null;
  const spec = DUEL_WEAPONS[weapon];
  return {
    side,
    x: side === 0 ? -DUEL_RULES.startX : DUEL_RULES.startX,
    z: 0,
    facing: side === 0 ? Math.PI / 2 : -Math.PI / 2,
    action: 'idle',
    actionT: 0,
    hp: DUEL_RULES.maxHp,
    charge: 0,
    harvests: 0,
    strikeCd: 0,
    dashCd: 0,
    dashT: 0,
    stagger: 0,
    frozen: 0,
    lock: 0,
    intent: { kind: 'none' },
    frostQueued: false,
    lastInput: playStart,
    thinkT: 0,
    speed: ghost ? GHOST.speed : 1,
    weapon,
    reach: spec.reach,
    strikeCooldown: spec.cooldown + (ghost ? GHOST.strikeCooldownBonus : 0),
    pending: null,
    brain,
  };
}

export function emitFx(state: DuelState, fx: DuelFx): void {
  state.fx.push(fx);
  if (state.fx.length > 32) state.fx.splice(0, state.fx.length - 32);
}

/** Turns a player input into an intent: chase the opponent, harvest a pumpkin, or go to a point. */
export function applyInput(state: DuelState, s: SpiritState, input: DuelInput): void {
  s.lastInput = state.time;
  if (input.kind === 'frost') {
    s.frostQueued = true;
    return;
  }
  const foe = state.spirits[1 - s.side]!;
  if (Math.hypot(foe.x - input.x, foe.z - input.z) <= DUEL_RULES.aimTargetSlack) s.intent = { kind: 'opponent' };
  else {
    const ripe = nearestRipe(state, input.x, input.z, DUEL_TUNING.pumpkinSlack);
    s.intent = ripe ? { kind: 'pumpkin', id: ripe.pumpkin.id } : { kind: 'point', x: input.x, z: input.z };
  }
}

/** One spirit's step: timers, peak attack, then move, strike or harvest toward its intent. */
export function stepSpirit(state: DuelState, s: SpiritState, dt: number): void {
  s.strikeCd = Math.max(0, s.strikeCd - dt);
  s.dashCd = Math.max(0, s.dashCd - dt);
  s.dashT = Math.max(0, s.dashT - dt);
  s.actionT = Math.max(0, s.actionT - dt);
  if (s.frozen > 0) {
    s.frozen = Math.max(0, s.frozen - dt);
    s.action = 'frozen';
    return;
  }
  if (s.stagger > 0) {
    s.stagger = Math.max(0, s.stagger - dt);
    s.action = 'stagger';
    return;
  }
  if (s.lock > 0) {
    s.lock = Math.max(0, s.lock - dt);
    s.action = 'clash';
    return;
  }
  if (s.frostQueued) releasePeak(state, s);
  const foe = state.spirits[1 - s.side]!;
  let tx: number;
  let tz: number;
  let melee = true;
  const intent = s.intent;
  if (intent.kind === 'opponent') {
    tx = foe.x;
    tz = foe.z;
  } else if (intent.kind === 'pumpkin') {
    const p = findPumpkin(state, intent.id);
    if (!p || p.phase !== 'ripe') {
      s.intent = { kind: 'none' };
      return settle(s);
    }
    tx = p.x;
    tz = p.z;
  } else if (intent.kind === 'point') {
    tx = intent.x;
    tz = intent.z;
    melee = false;
  } else return settle(s);
  const dx = tx - s.x;
  const dz = tz - s.z;
  const d = Math.hypot(dx, dz);
  if (melee && d <= s.reach && s.strikeCd <= 0) {
    s.facing = Math.atan2(dx, dz);
    if (intent.kind === 'opponent') strikeOpponent(state, s);
    else if (intent.kind === 'pumpkin') {
      strikeAt(s);
      const p = findPumpkin(state, intent.id)!;
      p.phase = 'cut';
      p.t = 0;
      s.charge = Math.min(DUEL_RULES.maxCharge, s.charge + 1);
      s.harvests += 1;
      s.intent = { kind: 'none' };
      emitFx(state, { kind: 'harvest', by: s.side, pumpkinId: p.id });
    }
    return;
  }
  const stop = melee ? s.reach * DUEL_TUNING.approach : 0.05;
  if (d <= stop) {
    if (d > 1e-6) s.facing = Math.atan2(dx, dz);
    if (!melee) s.intent = { kind: 'none' };
    return settle(s);
  }
  if (d > DUEL_RULES.dashMinDistance && s.dashCd <= 0 && s.dashT <= 0) {
    s.dashT = DUEL_TUNING.dashTime;
    s.dashCd = DUEL_RULES.dashCooldown;
    emitFx(state, { kind: 'dash', by: s.side });
  }
  const speed = (s.dashT > 0 ? DUEL_TUNING.dashSpeed : DUEL_TUNING.runSpeed) * s.speed;
  const step = Math.min(d - stop, speed * dt);
  s.x += (dx / d) * step;
  s.z += (dz / d) * step;
  s.facing = Math.atan2(dx, dz);
  if (s.actionT <= 0) s.action = s.dashT > 0 ? 'dash' : 'run';
}

function settle(s: SpiritState): void {
  if (s.actionT <= 0) s.action = 'idle';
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
