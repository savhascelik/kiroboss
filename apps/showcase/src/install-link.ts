import { OPEN_VSX_URL, openVsxLink } from './online/open-vsx.js';

/** Public Open VSX listing of the extension (one shared constant, see online/open-vsx.ts). */
export { OPEN_VSX_URL };
const CTA_KEY = 'kiro-boss.cta-closed';
function link(parent: HTMLElement, cls: string, text: string): HTMLAnchorElement {
  return openVsxLink(parent, text, cls);
}
function node(tag: 'div' | 'p' | 'button', cls: string, parent: HTMLElement, text?: string): HTMLElement {
  const n = document.createElement(tag);
  n.className = cls;
  if (text !== undefined) n.textContent = text;
  parent.appendChild(n);
  return n;
}
/**
 * Where to get the extension: the one quiet footer line (with the Leaderboard link when the
 * visitor pages are present), a small closable call-to-action card for the demo stream, and a
 * line right after the leaderboard inside the online panel.
 */
export function installLinks(stage: HTMLElement, onlinePanel: HTMLElement, onBoard?: () => void): void {
  const footer = node('p', 'install-footer', stage);
  footer.append('Kiro Boss for Kiro IDE · ');
  link(footer, 'install-link', 'Open VSX');
  if (onBoard) {
    footer.append(' · ');
    const board = node('button', 'install-link install-footer-board', footer, 'Leaderboard') as HTMLButtonElement;
    board.type = 'button';
    board.addEventListener('click', onBoard);
  }
  if (localStorage.getItem(CTA_KEY) !== '1') {
    const card = node('div', 'install-card', stage);
    card.setAttribute('role', 'note');
    node('p', 'install-card-title', card, 'This is a demo stream');
    node('p', 'install-card-text', card, 'Install Kiro Boss in Kiro IDE and your own prompts grow the field.');
    link(card, 'install-link', 'Get it on Open VSX');
    const close = node('button', 'install-close', card, 'Close') as HTMLButtonElement;
    close.type = 'button';
    close.addEventListener('click', () => {
      localStorage.setItem(CTA_KEY, '1');
      card.remove();
    });
  }
  const board = onlinePanel.querySelector('.board');
  if (board) {
    const line = document.createElement('p');
    line.className = 'pop-note install-board';
    line.append('Rank with your own work: ');
    link(line, 'install-link', 'Kiro Boss on Open VSX');
    board.after(line);
  }
}
