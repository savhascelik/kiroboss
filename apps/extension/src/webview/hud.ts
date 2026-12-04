import { efficiency, type World } from '@kiro-boss/game-engine';
import { modelWeight } from '@kiro-boss/protocol';
import { el, int } from './dom.js';
/** Tooltip text for the credit readout. It states plainly that the number is an estimate. */
export function creditTooltip(model: string | null): string {
  const weight = modelWeight(model).toFixed(1);
  return (
    'Model-weighted estimated credits, not billing data: hooks carry no billing information. ' +
    'Each prompt costs 1.0 and each tool call 0.2, scaled by the active model ' +
    `(heavy models 2.2x, balanced and Auto 1.0x, light models 0.4x; current ${weight}x).`
  );
}
/**
 * The only always-on readouts: estimated credits left of the budget, Code, Code
 * per 100 credits, and one quiet status line.
 */
export class Hud {
  private readonly root: HTMLElement;
  private readonly left: HTMLElement;
  private readonly credits: HTMLElement;
  private readonly creditBar: HTMLElement;
  private readonly code: HTMLElement;
  private readonly rate: HTMLElement;
  private readonly status: HTMLElement;
  private shownCode = 0;
  private bump = 0;
  private lastWorld: World | null = null;
  budget = 100;
  model: string | null = null;
  demo = false;
  constructor(root: HTMLElement) {
    this.root = root;
    this.left = el('section', 'hud-block hud-left', root);
    el('div', 'hud-label', this.left, 'Est. Kiro credits');
    this.credits = el('div', 'hud-value', this.left);
    const gauge = el('div', 'hud-gauge', this.left);
    this.creditBar = el('div', 'hud-gauge-fill', gauge);
    const right = el('section', 'hud-block hud-right', root);
    el('div', 'hud-label', right, 'Code');
    this.code = el('div', 'hud-value hud-code', right);
    this.rate = el('div', 'hud-sub', right);
    this.status = el('div', 'hud-status', root);
  }
  set hidden(value: boolean) {
    this.root.hidden = value;
  }
  update(world: World, dt: number): void {
    if (world !== this.lastWorld) {
      this.lastWorld = world;
      this.shownCode = world.stats.code;
    }
    const { stats } = world;
    const left = Math.max(0, this.budget - stats.creditsUsed);
    this.credits.textContent = `${left.toFixed(1)} / ${int.format(this.budget)}`;
    this.creditBar.style.transform = `scaleX(${(left / this.budget).toFixed(4)})`;
    this.left.title = creditTooltip(world.model ?? this.model);
    if (stats.code > this.shownCode) {
      this.shownCode = Math.min(stats.code, this.shownCode + Math.max(1, (stats.code - this.shownCode) * dt * 8));
      this.bump = 1;
    } else if (stats.code < this.shownCode) {
      this.shownCode = stats.code;
    }
    this.bump = Math.max(0, this.bump - dt * 3);
    this.code.textContent = int.format(Math.floor(this.shownCode));
    this.code.style.setProperty('--bump', this.bump.toFixed(3));
    const eff = efficiency(world);
    this.rate.textContent = eff === null ? 'per 100 credits: -' : `${int.format(Math.round(eff))} per 100 credits`;
    const state = world.running ? 'working' : world.heroes.length > 0 ? 'resting' : 'waiting';
    const text = world.running ? 'Kiro is working' : world.heroes.length > 0 ? 'Kiro is resting' : 'Waiting for Kiro';
    this.status.dataset.state = state;
    this.status.textContent = this.demo ? `Demo · ${text}` : text;
  }
}
