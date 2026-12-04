import { toolCategory, type KiroEvent } from '@kiro-boss/protocol';
import { range } from './rng.js';
import { ensureHero, markSessionActive, markSessionStopped } from './sessions.js';
import { hasLivingBoss, spawnFoe } from './spawn.js';
import {
  CATEGORY_SPAWNS,
  CODE_PER_COMMIT,
  CODE_PER_LINE,
  CODE_PER_LINE_CAP,
  EMPOWER_STRIKES,
  FOES,
  GIT_LINE_CODE_CAP,
} from './tuning.js';
import type { World } from './types.js';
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
  if (!scored) {
    // Visible activity only: zero-value foes, no stats, no boss, so local Code stays the same.
    for (let i = 0; i < plan.count; i++) spawnFoe(world, plan.kind, category, 0);
    if (event.test === 'pass') emit(world, { type: 'empower', heroId: hero.id });
    return;
  }
  stats.toolEvents += 1;
  let value = FOES[plan.kind].value;
  if (category === 'write' && event.lines !== undefined) {
    stats.linesWritten += event.lines;
    value += Math.min(CODE_PER_LINE_CAP, Math.round(event.lines * CODE_PER_LINE));
  }
  for (let i = 0; i < plan.count; i++) spawnFoe(world, plan.kind, category, value);
  if (event.commit === true) {
    stats.commits += 1;
    spawnFoe(world, 'brute', 'shell', CODE_PER_COMMIT);
  }
  if (event.test === 'pass') {
    stats.testsPassed += 1;
    hero.empowered = EMPOWER_STRIKES;
    emit(world, { type: 'empower', heroId: hero.id });
  } else if (event.test === 'fail') {
    stats.testsFailed += 1;
    stats.combo = 0;
    const boss = world.foes.find((f) => f.kind === 'boss' && f.phase === 'active' && f.roomBossId === null);
    if (boss) boss.attackT = Math.min(boss.attackT, 0.4);
    else if (!hasLivingBoss(world)) spawnFoe(world, 'boss', category, FOES.boss.value);
  }
  if (stats.toolEvents % BOSS_EVERY_TOOL_EVENTS === 0 && !hasLivingBoss(world)) {
    spawnFoe(world, 'boss', category, FOES.boss.value);
  }
}
/** Code of one git contribution: written lines (capped) plus a fixed amount per commit. */
export function contributionCode(lines: number, commits: number): number {
  return Math.min(GIT_LINE_CODE_CAP, Math.round(Math.max(0, lines) * CODE_PER_LINE)) + CODE_PER_COMMIT * Math.max(0, commits);
}
/** Git work counted at Stop arrives as Code orbs that gather at the lead hero. */
function onContribution(world: World, event: KiroEvent): void {
  if (!isScored(event)) return;
  const lines = Math.max(0, Math.floor(event.lines ?? 0));
  const commits = Math.max(0, Math.floor(event.commits ?? 0));
  const stats = world.stats;
  stats.linesWritten += lines;
  stats.commits += commits;
  const value = contributionCode(lines, commits);
  if (value <= 0) return;
  const hero = leadHero(world) ?? ensureHero(world, event);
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
/** Feeds one stream event into the world. Unknown or irrelevant events change nothing. */
export function applyEvent(world: World, event: KiroEvent): void {
  if (event.credits !== undefined && isScored(event)) world.stats.creditsUsed += event.credits;
  switch (event.trigger) {
    case 'SessionStart':
      ensureHero(world, event);
      return;
    case 'UserPromptSubmit':
      ensureHero(world, event);
      if (isScored(event)) world.stats.prompts += 1;
      world.march += range(world.rng, -0.7, 0.7);
      markSessionActive(world, event.sessionId);
      return;
    case 'PostToolUse':
      onToolUse(world, event);
      return;
    case 'Stop':
      markSessionStopped(world, event.sessionId);
      return;
    case 'GitContribution':
      onContribution(world, event);
      return;
  }
}
