import type { BestMoment, MomentKind, RoundMoment, RoundSummary } from '../show-types.js';
import type { World } from '../types.js';
import { roundGrade } from './grade.js';

/** Weight of each moment kind when picking the best stretch of a round. */
export const MOMENT_WEIGHTS: Readonly<Record<MomentKind, number>> = {
  boss: 4,
  bossDown: 10,
  critical: 3,
  commit: 6,
  failed: 2,
  harvest: 1,
  clash: 3,
  knockout: 10,
  perfect: 4,
};
export const MAX_MOMENTS = 400;
const TICKS_PER_SECOND = 60;
/** The best stretch is a window this long, started a little before its first moment. */
export const BEST_WINDOW_SECONDS = 7;
export const BEST_LEAD_SECONDS = 1.5;
export const BEST_TAIL_SECONDS = 1.5;
export const REPLAY_MIN_SECONDS = 6;
export const REPLAY_MAX_SECONDS = 8;

/** Opens a new round at a resume. */
export function startRound(world: World): void {
  const { stats } = world;
  world.round = {
    index: stats.rounds + 1,
    startTick: world.tick,
    startTime: world.time,
    startCode: stats.code + stats.pendingCode,
    startCredits: stats.creditsUsed,
    startHarvests: stats.harvests,
    bestCombo: 0,
    moments: [],
    perfectDodges: 0,
    hitsTaken: 0,
    codeStolen: 0,
    codeRecovered: 0,
    essence: 0,
  };
}

/** Notes a moment of the round in progress. Visual bookkeeping only. */
export function recordMoment(world: World, kind: MomentKind, x: number, z: number): void {
  const round = world.round;
  if (round.index === 0 || round.moments.length >= MAX_MOMENTS) return;
  round.moments.push({ tick: world.tick, time: world.time, kind, weight: MOMENT_WEIGHTS[kind], x, z });
}

export function noteCombo(world: World): void {
  world.round.bestCombo = Math.max(world.round.bestCombo, world.stats.combo);
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Highest total moment weight in a BEST_WINDOW_SECONDS window; earliest wins a tie. */
export function bestMoment(moments: readonly RoundMoment[], floorTick: number): BestMoment | null {
  const span = BEST_WINDOW_SECONDS * TICKS_PER_SECOND;
  const lead = BEST_LEAD_SECONDS * TICKS_PER_SECOND;
  let best: BestMoment | null = null;
  for (let i = 0; i < moments.length; i++) {
    const first = moments[i]!;
    const startTick = Math.max(floorTick, first.tick - lead);
    let score = 0;
    let last = first;
    let peak = first;
    for (let j = i; j < moments.length && moments[j]!.tick <= startTick + span; j++) {
      const m = moments[j]!;
      score += m.weight;
      last = m;
      if (m.weight > peak.weight) peak = m;
    }
    if (best && score <= best.score) continue;
    const seconds = clamp((last.tick - startTick) / TICKS_PER_SECOND + BEST_TAIL_SECONDS, REPLAY_MIN_SECONDS, REPLAY_MAX_SECONDS);
    best = {
      startTick,
      endTick: startTick + Math.round(seconds * TICKS_PER_SECOND),
      seconds,
      score,
      focus: { x: peak.x, z: peak.z },
    };
  }
  return best;
}

function summaryTotals(world: World): Pick<RoundSummary, 'code' | 'credits' | 'efficiency' | 'harvests'> {
  const { stats, round } = world;
  const code = stats.code + stats.pendingCode - round.startCode;
  // A real value that replaces an earlier round's estimate may lower the total; a round never costs less than 0.
  const credits = Math.max(0, Math.round((stats.creditsUsed - round.startCredits) * 100) / 100);
  return {
    code,
    credits,
    efficiency: credits > 0 ? (code / credits) * 100 : null,
    harvests: stats.harvests - round.startHarvests,
  };
}

type PlayStats = Pick<RoundSummary, 'grade' | 'perfectDodges' | 'hitsTaken' | 'codeRecovered' | 'essence'>;

/** Local play quality of the round. Kept on the summary only; never sent anywhere. */
function playStats(world: World): PlayStats {
  const { perfectDodges, hitsTaken, codeStolen, codeRecovered, essence } = world.round;
  return {
    grade: roundGrade({ perfectDodges, hitsTaken, codeStolen, codeRecovered, essence }),
    perfectDodges,
    hitsTaken,
    codeRecovered,
    essence,
  };
}

/** Closes the round at the pause that ends it. */
export function finishRound(world: World): void {
  const round = world.round;
  if (round.index === 0) return;
  world.lastRound = {
    round: round.index,
    ...summaryTotals(world),
    bestCombo: round.bestCombo,
    best: bestMoment(round.moments, round.startTick),
    ...playStats(world),
  };
}

/** While the world rests, late orbs and the git contribution still belong to the round that just ended. */
export function refreshRound(world: World): void {
  const last = world.lastRound;
  if (world.running || !last || last.round !== world.round.index) return;
  Object.assign(last, summaryTotals(world), playStats(world));
  last.bestCombo = world.round.bestCombo;
}
