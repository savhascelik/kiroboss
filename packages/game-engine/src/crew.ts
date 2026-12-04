import type { KiroEvent } from '@kiro-boss/protocol';
import type { Hero, World } from './types.js';

/** Crew spirits drawn at once; further Crew sessions only count toward the quiet "+N Crew" note. */
export const CREW_VISIBLE = 3;
/** A non-main session with no event for this long leaves quietly (event time, ms). */
export const IDLE_LEAVE_MS = 3 * 60 * 1000;
/** The same limit on simulated time, for a stream that goes silent while the show still runs. */
export const IDLE_LEAVE_SECONDS = 180;

/** Remembers when a session last sent an event, on both clocks the engine owns. */
export function noteSeen(world: World, event: KiroEvent): void {
  world.crew.seen[event.sessionId] = { at: event.at, time: world.time };
}

function isLocalCrew(hero: Hero): boolean {
  return hero.role === 'crew' && hero.peerId === null && hero.action !== 'leave';
}

/** True when the visible Crew is full. */
export function crewFull(world: World): boolean {
  return world.heroes.filter(isLocalCrew).length >= CREW_VISIBLE;
}

export function isHeldCrew(world: World, sessionId: string): boolean {
  return world.crew.overflow.includes(sessionId);
}

export function holdCrew(world: World, sessionId: string): void {
  if (!isHeldCrew(world, sessionId)) world.crew.overflow.push(sessionId);
}

export function releaseCrew(world: World, sessionId: string): void {
  if (isHeldCrew(world, sessionId)) world.crew.overflow = world.crew.overflow.filter((id) => id !== sessionId);
}

/** Crew sessions working without a spirit of their own, shown as "+N Crew" near the lead hero. */
export function crewOverflow(world: World): number {
  return world.crew.overflow.length;
}

/**
 * Sessions that should leave now: local non-main sessions (and held Crew) whose last event is older
 * than the idle limit on event time (`at`, when an event arrives) or on simulated time.
 * Entries that no longer matter are dropped from the record.
 */
export function staleSessions(world: World, at: number | null): string[] {
  const stale: string[] = [];
  for (const [sessionId, seen] of Object.entries(world.crew.seen)) {
    const hero = world.heroes.find((h) => h.sessionId === sessionId);
    const held = isHeldCrew(world, sessionId);
    if (hero?.role === 'main') continue;
    if (!held && hero && (hero.action === 'leave' || hero.peerId !== null)) {
      delete world.crew.seen[sessionId];
      continue;
    }
    const idle = (at !== null && at - seen.at > IDLE_LEAVE_MS) || world.time - seen.time > IDLE_LEAVE_SECONDS;
    if (!idle) continue;
    // A session without a spirit (it only stopped, or its event is applied right now) needs no leave.
    if (hero || held) stale.push(sessionId);
    else delete world.crew.seen[sessionId];
  }
  return stale;
}
