import { FramePacer, performanceFor, type BossRenderer, type PerformanceProfile } from '@kiro-boss/renderer';
/**
 * The preview's clock (same pacing as the extension webview). Visible: requestAnimationFrame, drawing only when the pacer
 * allows (30 fps unfocused). Hidden: a 33 ms timer keeps the sims going, no drawing.
 * Picks bloom and pixel ratio from the view type and the battery, and resizes when
 * the window moves to a screen with another pixel ratio.
 */
export interface FrameHooks {
  /** Advance every sim by real `dt`; `scale` is the slow-motion factor for the shown local sim (1 while hidden). */
  step(dt: number, scale: number): void;
  /** Draw; `dt` is the time since the last drawn frame. */
  draw(dt: number): void;
}
interface BatteryLike {
  charging: boolean;
  addEventListener(type: 'chargingchange', listener: () => void): void;
}
const HIDDEN_STEP_MS = 33;
const MAX_FRAME_DT = 0.1;
const MAX_HIDDEN_DT = 0.25;
export function startProfile(fullTab: boolean): PerformanceProfile {
  return performanceFor({ fullTab, onBattery: false });
}
export class FrameLoop {
  private readonly pacer = new FramePacer();
  private last = performance.now();
  private drawnAt = this.last;
  private raf = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private onBattery = false;
  private profileKey = '';
  constructor(private readonly renderer: BossRenderer, private readonly fullTab: boolean, private readonly hooks: FrameHooks) {}
  start(): void {
    this.pacer.hidden = document.visibilityState === 'hidden';
    this.pacer.focused = document.hasFocus();
    document.addEventListener('visibilitychange', () => {
      this.pacer.hidden = document.visibilityState === 'hidden';
      this.schedule();
    });
    window.addEventListener('focus', () => (this.pacer.focused = true));
    window.addEventListener('blur', () => (this.pacer.focused = document.hasFocus()));
    this.applyProfile();
    void this.watchBattery();
    this.watchPixelRatio();
    this.schedule();
  }
  private schedule(): void {
    if (this.pacer.hidden) {
      this.timer ??= setTimeout(() => this.hiddenStep(), HIDDEN_STEP_MS);
    } else if (this.raf === 0) {
      this.raf = requestAnimationFrame((now) => this.frame(now));
    }
  }
  private advance(now: number, maxDt: number, scale: number): void {
    const dt = Math.min(maxDt, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.hooks.step(dt, scale);
  }
  private frame(now: number): void {
    this.raf = 0;
    this.advance(now, MAX_FRAME_DT, this.renderer.timeScale);
    if (this.pacer.shouldRender(now)) {
      const dt = Math.min(MAX_FRAME_DT, Math.max(0, (now - this.drawnAt) / 1000));
      this.drawnAt = now;
      this.hooks.draw(dt);
    }
    this.schedule();
  }
  private hiddenStep(): void {
    this.timer = null;
    this.advance(performance.now(), MAX_HIDDEN_DT, 1);
    this.schedule();
  }
  private applyProfile(): void {
    const profile = performanceFor({ fullTab: this.fullTab, onBattery: this.onBattery });
    const key = `${profile.bloom}:${profile.maxPixelRatio}`;
    if (key === this.profileKey) return;
    this.profileKey = key;
    this.renderer.setPerformance(profile);
  }
  /** Battery status where the webview offers it; without it quality follows the view type only. */
  private async watchBattery(): Promise<void> {
    const nav = navigator as Navigator & { getBattery?: () => Promise<BatteryLike> };
    if (typeof nav.getBattery !== 'function') return;
    try {
      const battery = await nav.getBattery();
      const update = () => {
        this.onBattery = !battery.charging;
        this.applyProfile();
      };
      battery.addEventListener('chargingchange', update);
      update();
    } catch {
      // Not allowed in this context: keep the view-type profile.
    }
  }
  /** A window moved to a monitor with other scaling: re-read devicePixelRatio. */
  private watchPixelRatio(): void {
    if (typeof matchMedia !== 'function') return;
    const query = matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    query.addEventListener('change', () => {
      this.renderer.resize();
      this.watchPixelRatio();
    }, { once: true });
  }
}
