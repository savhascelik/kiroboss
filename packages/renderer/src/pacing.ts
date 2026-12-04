/** Render settings picked from where the view lives and how the machine is powered. */
export interface PerformanceProfile {
  bloom: boolean;
  maxPixelRatio: number;
}

/** Full tab on mains: bloom, ratio 2. Side panel: no bloom, ratio 1.5. On battery: no bloom, ratio 1. */
export function performanceFor(view: { fullTab: boolean; onBattery: boolean }): PerformanceProfile {
  if (view.onBattery) return { bloom: false, maxPixelRatio: 1 };
  if (view.fullTab) return { bloom: true, maxPixelRatio: 2 };
  return { bloom: false, maxPixelRatio: 1.5 };
}

export const FULL_FPS = 60;
export const IDLE_FPS = 30;

/** Slack so a frame that arrives a little early still counts. */
const SLACK_MS = 2;

/** Drops a hidden or unfocused view to IDLE_FPS by skipping animation frames. */
export class FramePacer {
  hidden = false;
  focused = true;
  private last = -Infinity;

  get targetFps(): number {
    return this.hidden || !this.focused ? IDLE_FPS : FULL_FPS;
  }

  /** True when a frame at nowMs should render (2 ms slack); always true at FULL_FPS. */
  shouldRender(nowMs: number): boolean {
    const fps = this.targetFps;
    if (fps >= FULL_FPS || nowMs - this.last >= 1000 / fps - SLACK_MS) {
      this.last = nowMs;
      return true;
    }
    return false;
  }
}
