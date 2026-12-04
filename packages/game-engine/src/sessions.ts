import { folderLabel, sessionRoleFor, spiritForSession, strikeStyleForModel, type KiroEvent } from '@kiro-boss/protocol';
import { newHeroCombat } from './actor-factory.js';
import { endCombat } from './attacks/theft.js';
import { range } from './rng.js';
import { finishRound, startRound } from './show/round.js';
import { restyle } from './show/words.js';
import type { Hero, World } from './types.js';
import { allocId, emit, leadHero } from './world.js';

export function findHero(world: World, sessionId: string): Hero | undefined {
  return world.heroes.find((h) => h.sessionId === sessionId);
}

/** Returns the hero for the event's session, creating it on first sight. */
export function ensureHero(world: World, event: KiroEvent): Hero {
  const existing = findHero(world, event.sessionId);
  if (existing) {
    if (existing.action === 'leave') existing.action = 'idle';
    if (event.model) restyle(world, existing, strikeStyleForModel(event.model));
    if (existing.role !== 'main' && existing.peerId === null && existing.folder === null) existing.folder = folderLabel(event.cwd);
    return existing;
  }
  const hasMain = world.heroes.some((h) => h.role === 'main');
  const role = sessionRoleFor(event, hasMain);
  const lead = leadHero(world);
  const angle = range(world.rng, 0, Math.PI * 2);
  const pos = lead
    ? { x: lead.pos.x + Math.sin(angle) * 3, z: lead.pos.z + Math.cos(angle) * 3 }
    : { x: 0, z: 0 };
  const hero: Hero = {
    id: allocId(world),
    sessionId: event.sessionId,
    role,
    style: strikeStyleForModel(event.model ?? (event.origin === 'other' ? null : world.model)),
    pos,
    vel: { x: 0, z: 0 },
    facing: 0,
    action: 'idle',
    actionT: 0,
    dashCooldown: 0,
    targetId: null,
    empowered: 0,
    strikes: 0,
    hitDone: false,
    presence: role === 'main' ? 1 : 0,
    // Every local session but this window's own gets a stable color of its own; pearl stays the player's.
    spirit: role === 'main' ? null : spiritForSession(event.sessionId),
    label: null,
    folder: role === 'main' ? null : folderLabel(event.cwd),
    peerId: null,
    combat: newHeroCombat(),
  };
  world.heroes.push(hero);
  emit(world, { type: 'heroJoin', heroId: hero.id });
  return hero;
}

/** Heroes that follow this window's active model: the main hero and its Crew. */
export function followsLocalModel(hero: Hero): boolean {
  return hero.peerId === null && (hero.role === 'main' || hero.role === 'crew');
}
export function markSessionActive(world: World, sessionId: string): void {
  if (!world.activeSessions.includes(sessionId)) world.activeSessions.push(sessionId);
  if (!world.running) {
    world.running = true;
    startRound(world);
    emit(world, { type: 'resume' });
  }
}

export function markSessionStopped(world: World, sessionId: string): void {
  world.activeSessions = world.activeSessions.filter((id) => id !== sessionId);
  const hero = findHero(world, sessionId);
  if (hero && hero.role === 'crew') {
    hero.action = 'leave';
    hero.actionT = 0;
    emit(world, { type: 'heroLeave', heroId: hero.id });
  }
  if (world.running && world.activeSessions.length === 0) {
    world.running = false;
    endCombat(world);
    finishRound(world);
    world.stats.rounds += 1;
    emit(world, { type: 'pause' });
  }
}
