import type { GameEngine } from '@kiro-boss/game-engine';
import { send } from './host-link.js';
/** Reports the live world's totals to the host on each pause and every 30 s. Demo and duel worlds never report. */
const EVERY_MS = 30_000;
export class StatsReporter {
  private wasRunning = false;
  private lastAt = 0;
  private lastKey = '';
  constructor(private readonly engine: GameEngine) {}
  update(nowMs: number): void {
    const world = this.engine.world;
    const paused = this.wasRunning && !world.running;
    this.wasRunning = world.running;
    if (!paused && nowMs - this.lastAt < EVERY_MS) return;
    this.lastAt = nowMs;
    const code = Math.max(0, Math.floor(world.stats.code));
    const credits = Math.max(0, Math.round(world.stats.creditsUsed * 1e4) / 1e4);
    const bosses = Math.max(0, Math.floor(world.stats.bosses));
    const key = `${code}|${credits}|${bosses}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    send({ type: 'stats', code, credits, bosses });
  }
}
