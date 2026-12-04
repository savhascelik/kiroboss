import { efficiency, type World } from '@kiro-boss/game-engine';
import { modelWeight } from '@kiro-boss/protocol';
import type { CreditView } from '../shared/messages.js';
import { el, int } from './dom.js';
const one = new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
/** Tooltip text for the credit readout: where the number comes from and what it leaves out. */
export function creditTooltip(credits: CreditView, model: string | null): string {
  const weight = modelWeight(model).toFixed(1);
  const estimate =
    'Estimates are model-weighted: each prompt costs 1.0 and each tool call 0.2, scaled by the active model ' +
    `(heavy 2.2x, balanced and Auto 1.0x, light 0.4x; current ${weight}x).`;
  if (credits.source === 'estimated') {
    return `Estimated credits of this window: no local Kiro session records were found on this machine. ${estimate}`;
  }
  const live = credits.source === 'mixed' ? ' The running turn shows an estimate until its real value is recorded.' : '';
  return (
    'Kiro credits used since the monthly reset, read from the local Kiro session records on this machine. ' +
    `Other machines and the web are not included.${live} ${estimate}`
  );
}
/** Credits readout: the remaining allowance, or plainly how far over it the month is. */
export function creditText(credits: CreditView): { value: string; sub: string; fill: number; over: boolean } {
  const left = credits.allowance - credits.used;
  const over = left < 0;
  const value = over ? `${one.format(-left)} over` : `${one.format(left)} left`;
  const tail = credits.source === 'estimated' ? ' · estimated' : credits.source === 'mixed' ? ' · incl. estimate' : ' this month';
  const sub = `${one.format(credits.used)} of ${int.format(credits.allowance)} used${tail}`;
  return { value, sub, fill: over ? 0 : left / credits.allowance, over };
}
/**
 * The only always-on readouts: Kiro credits left of the monthly allowance, Code,
 * Code per 100 credits, and one quiet status line.
 */
export class Hud {
  private readonly root: HTMLElement;
  private readonly left: HTMLElement;
  private readonly creditValue: HTMLElement;
  private readonly creditBar: HTMLElement;
  private readonly creditSub: HTMLElement;
  private readonly creditLabel: HTMLElement;
  private readonly code: HTMLElement;
  private readonly rate: HTMLElement;
  private readonly status: HTMLElement;
  private shownCode = 0;
  private bump = 0;
  private lastWorld: World | null = null;
  credits: CreditView = { used: 0, allowance: 1000, source: 'estimated' };
  model: string | null = null;
  demo = false;
  constructor(root: HTMLElement) {
    this.root = root;
    this.left = el('section', 'hud-block hud-left', root);
    this.creditLabel = el('div', 'hud-label', this.left, 'Kiro credits');
    this.creditValue = el('div', 'hud-value', this.left);
    const gauge = el('div', 'hud-gauge', this.left);
    this.creditBar = el('div', 'hud-gauge-fill', gauge);
    this.creditSub = el('div', 'hud-sub', this.left);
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
    // The demo field spends its own simulated estimate; the live field shows this machine's month.
    const credits: CreditView = this.demo
      ? { used: Math.round(stats.creditsUsed * 100) / 100, allowance: this.credits.allowance, source: 'estimated' }
      : this.credits;
    const shown = creditText(credits);
    this.creditLabel.textContent = credits.source === 'estimated' ? 'Est. Kiro credits' : 'Kiro credits';
    this.creditValue.textContent = shown.value;
    this.creditSub.textContent = shown.sub;
    this.left.dataset.over = String(shown.over);
    this.creditBar.style.transform = `scaleX(${shown.fill.toFixed(4)})`;
    this.left.title = creditTooltip(credits, world.model ?? this.model);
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
