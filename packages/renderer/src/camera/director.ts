import type { Foe, FxEvent, World } from '@kiro-boss/game-engine';
import { HitStop, hitStopFrames } from './hit-stop.js';
import { SHOT_GAP_SECONDS } from './shots.js';
/** The shots the camera director cuts between. */
export type ShotKind = 'follow' | 'bossRise' | 'duel' | 'knockout' | 'roundReplay';
export type SlowKind = 'critical' | 'clash' | 'perfect';
/** Brief slow motion: factor, real seconds it lasts, and the least real seconds between two. */
export const SLOW_MOTION: Readonly<Record<SlowKind, { factor: number; seconds: number; gap: number }>> = {
  critical: { factor: 0.35, seconds: 0.5, gap: 8 },
  clash: { factor: 0.3, seconds: 0.45, gap: 2 },
  perfect: { factor: 0.3, seconds: 0.6, gap: 2 },
};
/** Shots that belong to the kind of World on screen; they cut at once instead of waiting the gap. */
const WORLD_SHOTS: ReadonlySet<ShotKind> = new Set(['duel', 'knockout', 'roundReplay']);
/**
 * Event-driven framing. Reads the world and its effects; picks the shot, keeps shot changes
 * at least SHOT_GAP_SECONDS apart and owns the slow-motion factor. All times are real seconds.
 */
export class CameraDirector {
  private current: ShotKind = 'follow';
  private changedAt = -Infinity;
  private slowFactor = 1;
  private slowUntil = -Infinity;
  private readonly lastSlow: Record<SlowKind, number> = { critical: -Infinity, clash: -Infinity, perfect: -Infinity };
  private bossId: number | null = null;
  private readonly hitStop = new HitStop();
  /** Spirit that lost the last knockout; the knockout replay orbits it. */
  loserId: number | null = null;
  /** Slow-motion moments started so far. */
  slowMotions = 0;
  get shot(): ShotKind {
    return this.current;
  }
  /** Real seconds of the last shot change. */
  get shotAt(): number {
    return this.changedAt;
  }
  notice(world: World, fx: FxEvent, now: number): void {
    switch (fx.type) {
      case 'spawn':
        if (fx.kind === 'boss' && !this.livingBoss(world)) this.bossId = fx.foeId;
        return;
      case 'strike': {
        const hero = world.heroes.find((h) => h.id === fx.heroId);
        const local = hero !== undefined && hero.peerId === null;
        this.hitStop.trigger(hitStopFrames(fx, !local), now);
        if (fx.crit && local) this.slow('critical', now);
        return;
      }
      case 'weaponClash':
        this.slow('clash', now);
        return;
      case 'dodge': {
        // A perfect dodge by a hero of this machine slows the moment; online spirits do not.
        const hero = world.heroes.find((h) => h.id === fx.heroId);
        if (fx.perfect && hero !== undefined && hero.peerId === null) this.slow('perfect', now);
        return;
      }
      case 'knockout':
        this.loserId = fx.loserId;
        return;
      default:
        return;
    }
  }
  /** Starts a slow-motion moment unless one of the same kind played too recently. */
  slow(kind: SlowKind, now: number): boolean {
    const spec = SLOW_MOTION[kind];
    if (now - this.lastSlow[kind] < spec.gap) return false;
    this.lastSlow[kind] = now;
    this.slowFactor = now < this.slowUntil ? Math.min(this.slowFactor, spec.factor) : spec.factor;
    this.slowUntil = now + spec.seconds;
    this.slowMotions += 1;
    return true;
  }
  /** Scene time factor at real time `now`: the slower of slow motion and a hit-stop; 1 otherwise. */
  timeScale(now: number): number {
    return Math.min(now < this.slowUntil ? this.slowFactor : 1, this.hitStop.scale(now));
  }
  /** The boss being framed: the one whose rise was seen, else any living boss. */
  livingBoss(world: World): Foe | null {
    const alive = (f: Foe) => f.kind === 'boss' && f.phase !== 'dying';
    const framed = this.bossId === null ? undefined : world.foes.find((f) => f.id === this.bossId && alive(f));
    return framed ?? world.foes.find(alive) ?? null;
  }
  /** The shot this world asks for right now. */
  wanted(world: World): ShotKind {
    if (world.replay?.kind === 'knockout') return 'knockout';
    if (world.replay?.kind === 'round') return 'roundReplay';
    if (world.mode === 'duel') return 'duel';
    return this.livingBoss(world) ? 'bossRise' : 'follow';
  }
  /** Picks the shot for this frame. Changes within one kind of world wait for the gap. */
  update(world: World, now: number): ShotKind {
    const next = this.wanted(world);
    if (next === this.current) return next;
    const forced = WORLD_SHOTS.has(next) || WORLD_SHOTS.has(this.current);
    if (forced || now - this.changedAt >= SHOT_GAP_SECONDS) {
      this.current = next;
      this.changedAt = now;
    }
    return this.current;
  }
  /** A different World is shown: start on its own shot and drop any slow motion. */
  reset(world: World, now: number): void {
    this.bossId = null;
    this.current = this.wanted(world);
    this.changedAt = now;
    this.slowUntil = -Infinity;
    this.slowFactor = 1;
    this.hitStop.reset();
  }
}
