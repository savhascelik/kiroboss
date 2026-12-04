import { MIDNIGHT, RESTLESS, SURPRISE } from './field/field-tuning.js';
import { createLineLedger } from './live-lines.js';
import { range } from './rng.js';
import { FX_KEEP_SECONDS } from './tuning.js';
import type { FieldState, FxEvent, Vec2, World } from './types.js';

/** Field life state with its own seeded stream, so event spawns keep their `world.rng` sequence. */
function createField(seed: number): FieldState {
  const rng = { seed: (seed ^ 0x2f6b1a3d) | 0 };
  return {
    rng,
    calm: 0,
    wakeAt: range(rng, RESTLESS.every[0], RESTLESS.every[1]),
    workTime: 0,
    midnight: 0,
    midnightUntil: 0,
    nextMidnight: MIDNIGHT.every,
    surpriseAt: range(rng, SURPRISE.every[0], SURPRISE.every[1]),
  };
}

export function createWorld(seed: number): World {
  return {
    tick: 0,
    time: 0,
    timeScale: 0,
    running: false,
    rng: { seed: seed | 0 },
    nextId: 1,
    heroes: [],
    foes: [],
    orbs: [],
    fx: [],
    fxSeq: 0,
    activeSessions: [],
    novaCooldown: 0,
    march: 0,
    roomHits: {},
    model: null,
    mode: 'field',
    headlineAt: -1e9,
    round: {
      index: 0,
      startTick: 0,
      startTime: 0,
      startCode: 0,
      startCredits: 0,
      startHarvests: 0,
      bestCombo: 0,
      moments: [],
      perfectDodges: 0,
      hitsTaken: 0,
      codeStolen: 0,
      codeRecovered: 0,
      essence: 0,
    },
    lastRound: null,
    replay: null,
    combat: { stolen: 0, recovered: 0, perfectDodges: 0, hitsTaken: 0 },
    field: createField(seed),
    essence: 0,
    crew: { overflow: [], seen: {} },
    lineLedger: createLineLedger(),
    stats: {
      code: 0,
      pendingCode: 0,
      creditsUsed: 0,
      harvests: 0,
      bosses: 0,
      prompts: 0,
      rounds: 0,
      toolEvents: 0,
      testsPassed: 0,
      testsFailed: 0,
      commits: 0,
      linesWritten: 0,
      combo: 0,
      bestCombo: 0,
    },
  };
}

export function allocId(world: World): number {
  return world.nextId++;
}

export function emit(world: World, fx: FxEvent): void {
  world.fxSeq += 1;
  world.fx.push({ seq: world.fxSeq, time: world.time, fx });
}

export function trimFx(world: World): void {
  const cutoff = world.time - FX_KEEP_SECONDS;
  let drop = 0;
  while (drop < world.fx.length && world.fx[drop]!.time < cutoff) drop++;
  if (drop > 0) world.fx.splice(0, drop);
}

export function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

export function angleTo(from: Vec2, to: Vec2): number {
  return Math.atan2(to.x - from.x, to.z - from.z);
}

/** Main hero, or the first hero when the main session has not appeared yet. */
export function leadHero(world: World) {
  return world.heroes.find((h) => h.role === 'main') ?? world.heroes[0] ?? null;
}

/** Code per 100 credits; null until credits were spent. */
export function efficiency(world: World): number | null {
  const { code, creditsUsed } = world.stats;
  return creditsUsed > 0 ? (code / creditsUsed) * 100 : null;
}
