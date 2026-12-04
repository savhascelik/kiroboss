/** Public Open VSX listing of the extension. */
export const OPEN_VSX_URL = 'https://open-vsx.org/extension/savhascelik/kiro-boss';
const CTA_KEY = 'kiro-boss.cta-closed';

function link(parent: HTMLElement, cls: string, text: string): HTMLAnchorElement {
  const a = document.createElement('a');
  a.className = cls;
  a.href = OPEN_VSX_URL;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.textContent = text;
  parent.appendChild(a);
  return a;
}

function node(tag: 'div' | 'p' | 'button', cls: string, parent: HTMLElement, text?: string): HTMLElement {
  const n = document.createElement(tag);
  n.className = cls;
  if (text !== undefined) n.textContent = text;
  parent.appendChild(n);
  return n;
}

/**
 * Where to get the extension: a quiet footer line, a small closable call-to-action card for the
 * demo stream, and a line right after the leaderboard inside the online panel.
 */
export function installLinks(stage: HTMLElement, onlinePanel: HTMLElement): void {
  const footer = node('p', 'install-footer', stage);
  footer.append('Kiro Boss for Kiro IDE · ');
  link(footer, 'install-link', 'Open VSX');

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
