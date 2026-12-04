import { NOVA_COOLDOWN, type World } from '@kiro-boss/game-engine';
import { DEMO_TIERS } from './demo.js';
import { el, iconButton } from './dom.js';
import { ICONS } from './icons.js';
/** Bottom dock: a few toys, sound, demo with its model picker, the Ghost duel, online, and the full tab. */
export type PointerMode = 'mark' | 'seed';
export interface DockHandlers {
  onNova(): void;
  onSound(): void;
  onDemo(): void;
  onTier(id: string): void;
  onGhost(): void;
  onOnline(): void;
  onFullTab(): void;
}
export class Dock {
  private readonly modeButtons = new Map<PointerMode, HTMLButtonElement>();
  private readonly nova: HTMLButtonElement;
  private readonly sound: HTMLButtonElement;
  private readonly demo: HTMLButtonElement;
  private readonly online: HTMLButtonElement;
  private readonly picker: HTMLSelectElement;
  private mode: PointerMode = 'mark';
  constructor(root: HTMLElement, fullTab: boolean, handlers: DockHandlers) {
    this.picker = el('select', 'tier-picker', root);
    this.picker.title = 'Demo model (credit weight)';
    this.picker.setAttribute('aria-label', 'Demo model');
    for (const tier of DEMO_TIERS) {
      const option = el('option', '', this.picker, tier.label);
      option.value = tier.id;
    }
    this.picker.value = 'balanced';
    this.picker.addEventListener('change', () => handlers.onTier(this.picker.value));
    const bar = el('div', 'dock-bar', root);
    const modes: Array<[PointerMode, string]> = [
      ['mark', 'Mark a target (click a pumpkin). Right click or Shift: dodge'],
      ['seed', 'Plant a practice seed (click the soil)'],
    ];
    for (const [mode, label] of modes) {
      this.modeButtons.set(mode, iconButton(bar, label, ICONS[mode], () => this.setMode(mode)));
    }
    this.nova = iconButton(bar, 'Frost nova (Space)', ICONS.nova, () => handlers.onNova());
    this.nova.classList.add('dock-nova');
    el('span', 'dock-sep', bar);
    this.sound = iconButton(bar, 'Sound', ICONS.muted, () => handlers.onSound());
    this.demo = iconButton(bar, 'Demo mode', ICONS.demo, () => handlers.onDemo());
    iconButton(bar, 'Duel the Ghost', ICONS.duel, () => handlers.onGhost());
    this.online = iconButton(bar, 'Online arena', ICONS.online, () => handlers.onOnline());
    if (!fullTab) iconButton(bar, 'Open full arena tab', ICONS.expand, () => handlers.onFullTab());
    this.setMode('mark');
  }
  get pointerMode(): PointerMode {
    return this.mode;
  }
  setMode(mode: PointerMode): void {
    this.mode = mode;
    for (const [m, b] of this.modeButtons) b.classList.toggle('is-on', m === mode);
  }
  setMuted(muted: boolean): void {
    this.sound.innerHTML = muted ? ICONS.muted : ICONS.sound;
    this.sound.title = muted ? 'Sound off (click to turn on)' : 'Sound on (click to mute)';
  }
  setDemo(demo: boolean, tier: string): void {
    this.demo.classList.toggle('is-on', demo);
    this.picker.hidden = !demo;
    this.picker.value = tier;
  }
  setOnlineOpen(open: boolean): void {
    this.online.classList.toggle('is-on', open);
  }
  update(world: World): void {
    const cool = world.novaCooldown / NOVA_COOLDOWN;
    this.nova.style.setProperty('--cool', cool.toFixed(3));
    this.nova.classList.toggle('is-cooling', cool > 0);
  }
}
