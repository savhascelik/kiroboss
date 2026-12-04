import { DEFAULT_DUEL_WEAPON, isWeaponFamily, WEAPON_FAMILIES, WEAPON_NAMES, type WeaponFamily } from '@kiro-boss/protocol';
const STORE_KEY = 'kiro-boss.weapon';
function node<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  n.className = cls;
  if (text !== undefined) n.textContent = text;
  parent.appendChild(n);
  return n;
}
/** `?weapon=<family>` wins, then the last pick in this browser, then the default. */
export function startWeapon(params: URLSearchParams): WeaponFamily {
  const fromUrl = params.get('weapon');
  if (isWeaponFamily(fromUrl)) return fromUrl;
  const stored = localStorage.getItem(STORE_KEY);
  return isWeaponFamily(stored) ? stored : DEFAULT_DUEL_WEAPON;
}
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
  constructor(parent: HTMLElement, private last: WeaponFamily) {
    this.root = node('section', 'weapon-pick', parent);
    this.root.hidden = true;
    this.root.setAttribute('aria-label', 'Choose your weapon');
    this.title = node('div', 'weapon-title', this.root);
    const row = node('div', 'weapon-row', this.root);
    for (const weapon of WEAPON_FAMILIES) {
      const b = node('button', 'weapon-btn', row, WEAPON_NAMES[weapon]);
      b.type = 'button';
      b.addEventListener('click', () => this.choose(weapon));
      this.buttons.set(weapon, b);
    }
    node('p', 'pop-note', this.root, 'Reach beats speed, speed beats area, area beats reach.');
    const cancel = node('button', 'pop-link', this.root, 'Cancel');
    cancel.type = 'button';
    cancel.addEventListener('click', () => this.cancel());
    this.root.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      this.cancel();
    });
  }
  get weapon(): WeaponFamily {
    return this.last;
  }
  get open(): boolean {
    return !this.root.hidden;
  }
  /** Shows the choice; `onPick` gets the weapon, `onCancel` runs when the player backs out. */
  show(title: string, onPick: (weapon: WeaponFamily) => void, onCancel?: () => void): void {
    this.title.textContent = title;
    this.onPick = onPick;
    this.onCancel = onCancel ?? null;
    for (const [weapon, b] of this.buttons) {
      b.setAttribute('aria-pressed', String(weapon === this.last));
      b.classList.toggle('is-on', weapon === this.last);
    }
    this.root.hidden = false;
    this.buttons.get(this.last)?.focus();
  }
  private choose(weapon: WeaponFamily): void {
    const pick = this.onPick;
    this.last = weapon;
    localStorage.setItem(STORE_KEY, weapon);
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
