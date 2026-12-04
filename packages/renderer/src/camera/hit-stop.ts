import type { FxEvent } from '@kiro-boss/game-engine';
/** Time scale inside a hit-stop: nearly frozen, never fully stopped. */
export const HIT_STOP_SCALE = 0.04;
/** The longest hit-stop, in 60 Hz frames; a retrigger never reaches past this from now. */
export const MAX_HIT_STOP_FRAMES = 4;
type StrikeFx = Extract<FxEvent, { type: 'strike' }>;
/**
 * Frames the scene holds on a landed strike: heavy hits (critical, combo finisher, hammer)
 * 4, the quick daggers 2, the rest 3. Strikes by remote spirits never stop this screen.
 */
export function hitStopFrames(fx: StrikeFx, remote: boolean): number {
  if (remote) return 0;
  if (fx.crit || fx.combo === 2 || fx.weapon === 'hammer') return 4;
  if (fx.weapon === 'daggers') return 2;
  return 3;
}
/** A short freeze on impact. Times are real seconds. */
export class HitStop {
  private until = -Infinity;
  trigger(frames: number, now: number): void {
    if (frames <= 0) return;
    const cap = now + MAX_HIT_STOP_FRAMES / 60;
    this.until = Math.min(cap, Math.max(this.until, now + frames / 60));
  }
  scale(now: number): number {
    return now < this.until ? HIT_STOP_SCALE : 1;
  }
  reset(): void {
    this.until = -Infinity;
  }
}
