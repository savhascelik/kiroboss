import {
  DEFAULT_DUEL_WEAPON,
  DUEL_RULES,
  ghostWeapon,
  PEAK_ATTACKS,
  type DuelInput,
  type DuelResult,
  type DuelSide,
  type DuelSnapshot,
  type WeaponFamily,
} from '@kiro-boss/protocol';
import { nextRandom } from '../rng.js';
import { TICK } from '../tuning.js';
import { driveBrain } from './brain.js';
import { stepPumpkins } from './pumpkins.js';
import { constrain } from './moves.js';
import { applyInput, createSpirit, stepSpirit, type DuelState, type SpiritState } from './spirit.js';
import { resolveStrikes } from './strikes.js';
import { AUTO_BRAIN, COUNTDOWN_TICKS, GHOST, ROUND_TICKS, type BrainStyle } from './tuning.js';

export interface DuelSimOptions {
  seed: number;
  /** Side driven by the Duel Champion Ghost, if any. */
  ghost?: DuelSide | null;
  /** Weapons by side; default crescent, and ghostWeapon(seed) for a ghost side. */
  weapons?: [WeaponFamily, WeaponFamily];
}

const round2 = (v: number) => Math.round(v * 100) / 100;

/**
 * Deterministic 1v1 spirit duel at a fixed 60 Hz. The arena server and offline
 * clients run the same simulation, so the same seed and inputs give the same duel.
 */
export class DuelSim {
  private readonly state: DuelState;
  private readonly queue: Array<{ side: DuelSide; input: DuelInput }> = [];
  private readonly ghost: DuelSide | null;
  private readonly sideWeapons: [WeaponFamily, WeaponFamily];
  /** Auto takeover brains per side, aimed with each side's peak attack range. */
  private readonly autoBrains: [BrainStyle, BrainStyle];

  constructor(options: DuelSimOptions) {
    const ghost = options.ghost ?? null;
    this.ghost = ghost;
    const weaponOf = (side: DuelSide) => (ghost === side ? ghostWeapon(options.seed) : DEFAULT_DUEL_WEAPON);
    const weapons: [WeaponFamily, WeaponFamily] = options.weapons ? [options.weapons[0], options.weapons[1]] : [weaponOf(0), weaponOf(1)];
    this.sideWeapons = weapons;
    this.autoBrains = [
      { ...AUTO_BRAIN, frostRange: PEAK_ATTACKS[weapons[0]].range },
      { ...AUTO_BRAIN, frostRange: PEAK_ATTACKS[weapons[1]].range },
    ];
    const rng = { seed: options.seed | 0 };
    const playStart = DUEL_RULES.countdownSeconds;
    // The ghost's harvest bias stays the first draw of the duel RNG.
    const harvestBias = 0.85 + nextRandom(rng) * 0.3;
    const ghostStyle = (weapon: WeaponFamily): BrainStyle => ({
      think: GHOST.think,
      frostAt: GHOST.frostAt,
      frostRange: PEAK_ATTACKS[weapon].range - GHOST.frostMargin,
      harvestBias,
    });
    const brainFor = (side: DuelSide) => (ghost === side ? ghostStyle(weapons[side]) : null);
    this.state = {
      tick: 0,
      time: 0,
      rng,
      spirits: [createSpirit(0, brainFor(0), playStart, weapons[0]), createSpirit(1, brainFor(1), playStart, weapons[1])],
      pumpkins: [],
      nextPumpkinId: 1,
      spawnT: 0,
      fx: [],
      result: null,
    };
  }

  private get inCountdown(): boolean {
    return this.state.tick < COUNTDOWN_TICKS;
  }

  /** Queues a player input for the next tick. Ignored in the countdown, after the result and for the ghost side. */
  input(side: DuelSide, input: DuelInput): void {
    if (this.state.result || this.inCountdown || side === this.ghost) return;
    this.queue.push({ side, input });
  }

  forfeit(side: DuelSide, reason: 'forfeit' | 'disconnect'): void {
    if (this.state.result) return;
    this.finish(side === 0 ? 1 : 0, reason);
  }

  private finish(winner: DuelSide | null, reason: DuelResult['reason']): void {
    const [a, b] = this.state.spirits;
    this.state.result = { winner, reason, hp: [a.hp, b.hp], harvests: [a.harvests, b.harvests] };
  }

  private control(s: SpiritState): void {
    if (s.brain) driveBrain(this.state, s, s.brain, TICK);
    else if (this.state.time - s.lastInput > DUEL_RULES.autoAfter) driveBrain(this.state, s, this.autoBrains[s.side], TICK);
  }

  /** One fixed tick (1/60 s). */
  tick(): void {
    const state = this.state;
    if (state.result) return;
    state.tick += 1;
    state.time = state.tick * TICK;
    stepPumpkins(state, TICK);
    if (this.inCountdown) return;
    for (const { side, input } of this.queue.splice(0)) applyInput(state, state.spirits[side], input);
    const order: DuelSide[] = state.tick % 2 === 0 ? [0, 1] : [1, 0];
    for (const side of order) this.control(state.spirits[side]);
    for (const side of order) {
      stepSpirit(state, state.spirits[side], TICK);
      if (this.knockedOut(side)) return;
    }
    resolveStrikes(state);
    for (const side of [0, 1] as const) if (this.knockedOut(side)) return;
    constrain(state, TICK);
    if (state.tick - COUNTDOWN_TICKS >= ROUND_TICKS) this.finishOnTime();
  }

  /** Ends the duel when side has knocked its opponent out. */
  private knockedOut(side: DuelSide): boolean {
    if (this.state.spirits[side === 0 ? 1 : 0].hp > 0) return false;
    this.finish(side, 'knockout');
    return true;
  }

  private finishOnTime(): void {
    const [a, b] = this.state.spirits;
    if (a.hp !== b.hp) return this.finish(a.hp > b.hp ? 0 : 1, 'time');
    if (a.harvests !== b.harvests) return this.finish(a.harvests > b.harvests ? 0 : 1, 'time');
    this.finish(null, 'time');
  }

  runFor(seconds: number): void {
    const ticks = Math.round(seconds / TICK);
    for (let i = 0; i < ticks && !this.state.result; i++) this.tick();
  }

  /** Current state for the wire and the view. Positions are rounded to 0.01; effects are drained. */
  snapshot(): DuelSnapshot {
    const state = this.state;
    const playTicks = Math.max(0, state.tick - COUNTDOWN_TICKS);
    const spirit = (s: SpiritState) => ({
      x: round2(s.x),
      z: round2(s.z),
      facing: round2(s.facing),
      action: s.action,
      hp: round2(s.hp),
      charge: s.charge,
      harvests: s.harvests,
    });
    return {
      tick: state.tick,
      countdown: round2(Math.max(0, COUNTDOWN_TICKS - state.tick) * TICK),
      timeLeft: round2(Math.max(0, ROUND_TICKS - playTicks) * TICK),
      spirits: [spirit(state.spirits[0]), spirit(state.spirits[1])],
      pumpkins: state.pumpkins.slice(0, 16).map((p) => ({ id: p.id, x: round2(p.x), z: round2(p.z), phase: p.phase })),
      fx: state.fx.splice(0),
    };
  }

  get result(): DuelResult | null {
    return this.state.result;
  }

  /** Weapons by side. */
  get weapons(): [WeaponFamily, WeaponFamily] {
    return [this.sideWeapons[0], this.sideWeapons[1]];
  }

  get tickCount(): number {
    return this.state.tick;
  }
}
