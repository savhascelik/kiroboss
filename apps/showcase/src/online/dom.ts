import { cssHex, SPIRIT_PALETTE, type OnlineColor, type PlayerState } from '@kiro-boss/protocol';
/** Small DOM helpers for the site pages. Text always goes through textContent. */
export function node<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  parent.appendChild(n);
  return n;
}
export function button(parent: HTMLElement, cls: string, label: string, onClick: () => void): HTMLButtonElement {
  const b = node('button', cls, parent, label);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}
export function spiritDot(parent: HTMLElement, color: OnlineColor | 'pearl'): HTMLElement {
  const d = node('span', 'spirit-dot', parent);
  d.style.background = cssHex(SPIRIT_PALETTE[color].rim);
  return d;
}
export const STATE_TEXT: Readonly<Record<PlayerState | 'offline', string>> = {
  working: 'working',
  resting: 'resting',
  duel: 'in a duel',
  offline: 'offline',
};
export const int = new Intl.NumberFormat('en-US');
export const rankText = (rank: number | null): string => (rank === null ? 'unranked' : `#${rank}`);
