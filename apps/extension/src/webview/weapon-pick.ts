import { WEAPON_FAMILIES, WEAPON_NAMES, type WeaponFamily } from '@kiro-boss/protocol';
import { button, el } from './dom.js';
/**
 * The weapon choice shown before every duel. One click on a weapon starts; the
 * last pick is pressed and focused. On the field the active model keeps choosing.
 */
export class WeaponPick {
  private readonly root: HTMLElement;
  private readonly title: HTMLElement;
  private readonly buttons = new Map<WeaponFamily, HTMLButtonElement>();
  private onPick: ((weapon: WeaponFamily) => void) | null = null;
  private onCancel: (() => void) | null = null;
  constructor(overlay: HTMLElement, private last: WeaponFamily, private readonly remember: (weapon: WeaponFamily) => void) {
    this.root = el('section', 'card weapon-pick', overlay);
    this.root.hidden = true;
    this.root.setAttribute('aria-label', 'Choose your weapon');
    this.title = el('h2', 'card-title', this.root);
    const row = el('div', 'weapon-row', this.root);
    for (const weapon of WEAPON_FAMILIES) {
      this.buttons.set(weapon, button(row, 'btn btn-secondary weapon-btn', WEAPON_NAMES[weapon], () => this.choose(weapon)));
    }
    el('p', 'card-note', this.root, 'Reach beats speed, speed beats area, area beats reach.');
    button(el('div', 'card-actions', this.root), 'link', 'Cancel', () => this.cancel());
    this.root.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      this.cancel();
    });
  }
  get open(): boolean {
    return !this.root.hidden;
  }
  /** Shows the choice; `onPick` gets the weapon, `onCancel` runs when the player backs out. */
  show(title: string, onPick: (weapon: WeaponFamily) => void, onCancel?: () => void): void {
    this.title.textContent = title;
    this.onPick = onPick;
    this.onCancel = onCancel ?? null;
    for (const [weapon, b] of this.buttons) b.setAttribute('aria-pressed', String(weapon === this.last));
    this.root.hidden = false;
    this.buttons.get(this.last)?.focus();
  }
  private choose(weapon: WeaponFamily): void {
    const pick = this.onPick;
    this.last = weapon;
    this.remember(weapon);
    this.close();
    pick?.(weapon);
  }
  private cancel(): void {
    const cancel = this.onCancel;
    this.close();
    cancel?.();
  }
  private close(): void {
    this.root.hidden = true;
    this.onPick = null;
    this.onCancel = null;
  }
}
