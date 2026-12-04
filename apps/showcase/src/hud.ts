import { efficiency, type World } from '@kiro-boss/game-engine';
import { CREDIT_TOOLTIP, tierLabel, weightText } from './model-picker.js';
function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: HTMLElement): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = cls;
  parent.appendChild(node);
  return node;
}
const int = new Intl.NumberFormat('en-US');
/**
 * The only always-on readouts: Kiro credits (power) on the left, Code on the right,
 * and one quiet status line. Everything else stays in the scene.
 */
export class Hud {
  private readonly credits: HTMLElement;
  private readonly creditBar: HTMLElement;
  private readonly creditNote: HTMLElement;
  private readonly code: HTMLElement;
  private readonly rate: HTMLElement;
  private readonly status: HTMLElement;
  private shownCode = 0;
  private bump = 0;
  private noteKey = '';
  constructor(root: HTMLElement) {
    const left = el('section', 'hud-block hud-left', root);
    left.title = CREDIT_TOOLTIP;
    el('div', 'hud-label', left).textContent = 'Kiro credits';
    this.credits = el('div', 'hud-value', left);
    const gauge = el('div', 'hud-gauge', left);
    this.creditBar = el('div', 'hud-gauge-fill', gauge);
    this.creditNote = el('div', 'hud-sub', left);
    const right = el('section', 'hud-block hud-right', root);
    el('div', 'hud-label', right).textContent = 'Code';
    this.code = el('div', 'hud-value hud-code', right);
    this.rate = el('div', 'hud-sub', right);
    this.status = el('div', 'hud-status', root);
  }
  update(world: World, dt: number, budget: number, model: string | null): void {
    const { stats } = world;
    // Past the budget the readout says how far over it is instead of resting at a clamped 0.
    const left = budget - stats.creditsUsed;
    this.credits.textContent = left >= 0 ? left.toFixed(1) : `${(-left).toFixed(1)} over`;
    this.creditBar.style.transform = `scaleX(${Math.min(1, Math.max(0, left) / budget).toFixed(4)})`;
    const noteKey = `${model}|${budget}`;
    if (noteKey !== this.noteKey) {
      this.noteKey = noteKey;
      this.creditNote.textContent = `est. of ${int.format(budget)} · ${tierLabel(model)} ${weightText(model)}`;
    }
    const target = stats.code;
    if (target > this.shownCode) {
      this.shownCode = Math.min(target, this.shownCode + Math.max(1, (target - this.shownCode) * dt * 8));
      this.bump = 1;
    }
    this.bump = Math.max(0, this.bump - dt * 3);
    this.code.textContent = int.format(Math.floor(this.shownCode));
    this.code.style.setProperty('--bump', this.bump.toFixed(3));
    const eff = efficiency(world);
    this.rate.textContent = eff === null ? 'per 100 credits: —' : `${int.format(Math.round(eff))} per 100 credits`;
    const working = world.running;
    this.status.dataset.state = working ? 'working' : world.heroes.length > 0 ? 'resting' : 'waiting';
    this.status.textContent = working
      ? 'Kiro is working'
      : world.heroes.length > 0
        ? 'Kiro is resting · the field waits for the next prompt'
        : 'Waiting for Kiro';
  }
}
