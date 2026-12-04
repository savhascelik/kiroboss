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
} from './tuning.js';
import type { World } from './types.js';
import { emit } from './world.js';

/** A boss rises on every Nth tool event of the stream, so Code depends only on real work. */
export const BOSS_EVERY_TOOL_EVENTS = 15;

function onToolUse(world: World, event: KiroEvent): void {
  const hero = ensureHero(world, event);
  markSessionActive(world, event.sessionId);
  const stats = world.stats;
  stats.toolEvents += 1;

  const category = toolCategory(event.toolName);
  const plan = CATEGORY_SPAWNS[category];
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
    const boss = world.foes.find((f) => f.kind === 'boss' && f.phase === 'active');
    if (boss) boss.attackT = Math.min(boss.attackT, 0.4);
    else if (!hasLivingBoss(world)) spawnFoe(world, 'boss', category, FOES.boss.value);
  }

  if (stats.toolEvents % BOSS_EVERY_TOOL_EVENTS === 0 && !hasLivingBoss(world)) {
    spawnFoe(world, 'boss', category, FOES.boss.value);
  }
}

/** Feeds one stream event into the world. Unknown or irrelevant events change nothing. */
export function applyEvent(world: World, event: KiroEvent): void {
  if (event.credits !== undefined) world.stats.creditsUsed += event.credits;
  switch (event.trigger) {
    case 'SessionStart':
      ensureHero(world, event);
      return;
    case 'UserPromptSubmit':
      ensureHero(world, event);
      world.stats.prompts += 1;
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
      return;
  }
}
