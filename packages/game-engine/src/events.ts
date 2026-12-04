import { toolCategory, whisperWordFor, type KiroEvent } from '@kiro-boss/protocol';
import { resetCalm } from './field/field-life.js';
import { GRAVES } from './field/field-tuning.js';
import { crumbleGraves, raiseGraves } from './field/graves.js';
import { range } from './rng.js';
import { noteSeen } from './crew.js';
import { ensureHero, expireIdleSessions, markSessionActive, markSessionStopped } from './sessions.js';
import { recordMoment } from './show/round.js';
import { emitHeadline, emitWhisper, fieldNow } from './show/words.js';
import { hasLivingBoss, spawnFoe } from './spawn.js';
import { gitLineCode, reconcileLines, writeLineCode } from './live-lines.js';
import { CATEGORY_SPAWNS, CODE_PER_COMMIT, EMPOWER_STRIKES, FOES } from './tuning.js';
import type { Foe, Vec2, World } from './types.js';
import { allocId, emit, leadHero } from './world.js';
/** A boss rises on every Nth scored tool event of the stream, so Code depends only on real work. */
export const BOSS_EVERY_TOOL_EVENTS = 15;
/** Shown but not counted: work of another window, tagged by the extension host. */
function isScored(event: KiroEvent): boolean {
  return event.scored !== false;
}
function onToolUse(world: World, event: KiroEvent): void {
  const hero = ensureHero(world, event);
  markSessionActive(world, event.sessionId);
  const scored = isScored(event);
  const stats = world.stats;
  const category = toolCategory(event.toolName);
  const plan = CATEGORY_SPAWNS[category];
  const word = whisperWordFor(category, event.test);
  /** Grows the category's foes and hangs its word next to the first one (the lead hero when none grew). */
  const grow = (value: number) => {
    let first: Foe | null = null;
    for (let i = 0; i < plan.count; i++) {
      const foe = spawnFoe(world, plan.kind, category, value);
      if (!first) first = foe;
    }
    if (!word) return;
    const at = first?.pos ?? leadHero(world)?.pos ?? hero.pos;
    emitWhisper(world, word, first?.id ?? null, at.x, at.z);
  };
  if (!scored) {
    // Visible activity only: zero-value foes, no stats, no boss, so local Code stays the same.
    grow(0);
    if (event.test === 'pass') emit(world, { type: 'empower', heroId: hero.id });
    return;
  }
  stats.toolEvents += 1;
  let value = FOES[plan.kind].value;
  if (category === 'write' && event.lines !== undefined) {
    stats.linesWritten += event.lines;
    value += writeLineCode(world, event, event.lines);
  }
  grow(value);
  if (event.commit === true) {
    stats.commits += 1;
    const brute = spawnFoe(world, 'brute', 'shell', CODE_PER_COMMIT);
    markCommit(world, brute?.pos ?? hero.pos);
  }
  if (event.test === 'pass') {
    stats.testsPassed += 1;
    hero.empowered = EMPOWER_STRIKES;
    emit(world, { type: 'empower', heroId: hero.id });
  } else if (event.test === 'fail') {
    stats.testsFailed += 1;
    stats.combo = 0;
    recordMoment(world, 'failed', hero.pos.x, hero.pos.z);
    emitHeadline(world, 'FAILED', hero.pos.x, hero.pos.z, fieldNow(world));
    const boss = world.foes.find((f) => f.kind === 'boss' && f.phase === 'active' && f.roomBossId === null);
    if (boss) boss.attackT = Math.min(boss.attackT, 0.4);
    else if (!hasLivingBoss(world)) spawnFoe(world, 'boss', category, FOES.boss.value);
  }
  if (stats.toolEvents % BOSS_EVERY_TOOL_EVENTS === 0 && !hasLivingBoss(world)) {
    spawnFoe(world, 'boss', category, FOES.boss.value);
  }
}
/** Code of one git contribution with no live lines before it: written lines (capped) plus a fixed amount per commit. */
export function contributionCode(lines: number, commits: number): number {
  return gitLineCode(lines) + CODE_PER_COMMIT * Math.max(0, commits);
}
/**
 * A failing test or shell command raises a cluster of graves with one climber; a later pass
 * crumbles them all. Any origin: graves are scenery and hold no Code.
 */
function onRunOutcome(world: World, event: KiroEvent): void {
  if (event.test === 'fail' || event.shell === 'fail') raiseGraves(world, GRAVES.cluster, 1);
  else if (event.test === 'pass' || event.shell === 'pass') crumbleGraves(world);
}
/** Git work counted at Stop trues up the session's live lines; what is left arrives as Code orbs at the lead hero. */
function onContribution(world: World, event: KiroEvent): void {
  if (!isScored(event)) return;
  const lines = Math.max(0, Math.floor(event.lines ?? 0));
  const commits = Math.max(0, Math.floor(event.commits ?? 0));
  const stats = world.stats;
  const reconciled = reconcileLines(world, event, lines);
  stats.linesWritten = Math.max(0, stats.linesWritten + reconciled.lines);
  stats.commits += commits;
  const value = reconciled.code + CODE_PER_COMMIT * commits;
  if (value <= 0) return;
  const hero = leadHero(world) ?? ensureHero(world, event);
  if (commits > 0) markCommit(world, hero.pos);
  stats.pendingCode += value;
  const count = Math.max(1, Math.min(8, Math.ceil(value / 25)));
  const share = Math.floor(value / count);
  for (let i = 0; i < count; i++) {
    const a = hero.facing + (i / count) * Math.PI * 2;
    world.orbs.push({
      id: allocId(world),
      from: { x: hero.pos.x + Math.sin(a) * 2.6, z: hero.pos.z + Math.cos(a) * 2.6 },
      heroId: hero.id,
      t: -i * 0.08,
      value: i === count - 1 ? value - share * (count - 1) : share,
    });
  }
  emit(world, { type: 'contribution', heroId: hero.id, value });
}
function markCommit(world: World, at: Vec2): void {
  recordMoment(world, 'commit', at.x, at.z);
  emitHeadline(world, 'COMMIT', at.x, at.z, fieldNow(world));
}

/** Feeds one stream event into the world. Unknown or irrelevant events change nothing. */
export function applyEvent(world: World, event: KiroEvent): void {
  if (event.trigger === 'CreditUsage') {
    settleCredits(world, event);
    return;
  }
  noteSeen(world, event);
  expireIdleSessions(world, event.at);
  applyTrigger(world, event);
  // Counted after the trigger, so the credits of the event that opens a round belong to that round.
  if (event.credits !== undefined && isScored(event)) world.stats.creditsUsed += event.credits;
}

/**
 * The real credits of a finished turn replace that turn's estimate. Bookkeeping only:
 * no hero, no spawn, and the session is not marked as seen, so it changes no rng draw.
 */
function settleCredits(world: World, event: KiroEvent): void {
  if (!isScored(event) || event.credits === undefined) return;
  const next = world.stats.creditsUsed + event.credits - (event.replaces ?? 0);
  world.stats.creditsUsed = Math.max(0, Math.round(next * 1e4) / 1e4);
}

function applyTrigger(world: World, event: KiroEvent): void {
  switch (event.trigger) {
    case 'SessionStart':
      ensureHero(world, event);
      return;
    case 'UserPromptSubmit':
      ensureHero(world, event);
      if (isScored(event)) world.stats.prompts += 1;
      world.march += range(world.rng, -0.7, 0.7);
      markSessionActive(world, event.sessionId);
      resetCalm(world);
      return;
    case 'PostToolUse':
      onToolUse(world, event);
      // After the event's own spawns, so their `world.rng` draws stay where they were.
      onRunOutcome(world, event);
      resetCalm(world);
      return;
    case 'Stop':
      markSessionStopped(world, event.sessionId);
      return;
    case 'GitContribution':
      onContribution(world, event);
      return;
  }
}
