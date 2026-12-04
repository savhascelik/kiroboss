/** The one public extension link the site shows: footer, call-to-action card and below the leaderboards. */
export const OPEN_VSX_URL = 'https://open-vsx.org/extension/savhascelik/kiro-boss';

/** A quiet link to the extension on Open VSX. Opens in a new tab without a referrer. */
export function openVsxLink(parent: HTMLElement, label = 'Get Kiro Boss on Open VSX', cls = 'vsx-link'): HTMLAnchorElement {
  const a = document.createElement('a');
  a.className = cls;
  a.href = OPEN_VSX_URL;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.textContent = label;
  parent.appendChild(a);
  return a;
}

/**
 * A quiet note for actions that need the extension (signing a real score, pairing a browser).
 * The stage keeps the single call-to-action card (install-link.ts), so this is a line, not a card.
 */
export function extensionCta(parent: HTMLElement, text: string): HTMLElement {
  const p = document.createElement('p');
  p.className = 'pop-note cta-note';
  p.append(`${text} `);
  openVsxLink(p, 'Install from Open VSX');
  parent.appendChild(p);
  return p;
}
