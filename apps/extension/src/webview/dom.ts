/** Tiny DOM helpers. Text always goes through textContent, never innerHTML. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  parent?.appendChild(node);
  return node;
}
export function button(parent: HTMLElement, cls: string, label: string, onClick: () => void): HTMLButtonElement {
  const b = el('button', cls, parent, label);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}
/** Icon button; `icon` is one of this project's own static SVG strings. */
export function iconButton(parent: HTMLElement, label: string, icon: string, onClick: () => void): HTMLButtonElement {
  const b = el('button', 'dock-btn', parent);
  b.type = 'button';
  b.title = label;
  b.setAttribute('aria-label', label);
  b.innerHTML = icon;
  b.addEventListener('click', onClick);
  return b;
}
export const int = new Intl.NumberFormat('en-US');
