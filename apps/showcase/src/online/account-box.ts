import type { AccountRole, Visibility } from '@kiro-boss/protocol';
import { node } from './dom.js';
import { extensionCta } from './open-vsx.js';
import { normalizePairCode } from './signed.js';

export interface AccountHandlers {
  pair(pairCode: string): void;
  setVisibility(visibility: Visibility): void;
}

/**
 * Pairing and visibility on the site. Signed out: a field for the one-time code
 * the extension shows, plus an Open VSX note for people without it. Signed in:
 * the "Appear offline" switch (public by default).
 */
export class AccountBox {
  private readonly pairForm: HTMLFormElement;
  private readonly code: HTMLInputElement;
  private readonly cta: HTMLElement;
  private readonly account: HTMLElement;
  private readonly role: HTMLElement;
  private readonly hidden: HTMLInputElement;
  constructor(parent: HTMLElement, private readonly handlers: AccountHandlers, private readonly say: (text: string) => void) {
    this.pairForm = node('form', 'signin pair-form', parent);
    node('label', 'pop-note', this.pairForm, 'Use your extension handle here: in Kiro, open Kiro Boss, Online, Pair a browser, and type the code.').htmlFor = 'pair-code';
    const row = node('div', 'pair-row', this.pairForm);
    this.code = node('input', 'signin-handle pair-code', row);
    Object.assign(this.code, { id: 'pair-code', placeholder: 'XXXX-XXXX', maxLength: 9, autocomplete: 'off', spellcheck: false });
    const go = node('button', 'pop-btn', row, 'Pair');
    go.type = 'submit';
    this.pairForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const code = normalizePairCode(this.code.value);
      if (!code) return this.say('A code has 8 letters and digits, like 7KQ4-M2XD.');
      this.code.value = '';
      handlers.pair(code);
    });
    this.cta = extensionCta(parent, 'Real scores come only from the extension, from your own Kiro work. The site can watch, duel and pair.');
    this.account = node('div', 'account-box', parent);
    this.role = node('p', 'pop-note', this.account);
    const label = node('label', 'toggle', this.account);
    this.hidden = node('input', '', label);
    this.hidden.type = 'checkbox';
    node('span', '', label, 'Appear offline');
    this.hidden.addEventListener('change', () => handlers.setVisibility(this.hidden.checked ? 'hidden' : 'public'));
    this.setSignedIn(false);
  }
  setSignedIn(on: boolean): void {
    this.pairForm.hidden = on;
    this.cta.hidden = on;
    this.account.hidden = !on;
    if (!on) this.role.textContent = '';
  }
  setAccount(role: AccountRole, visibility: Visibility): void {
    this.hidden.checked = visibility === 'hidden';
    const who = role === 'delegate' ? 'This browser is paired with your extension.' : 'This browser holds its own key.';
    const seen = visibility === 'hidden' ? 'You appear offline: no lists, spectating or profile.' : 'Visitors can see you online and watch your field.';
    this.role.textContent = `${who} ${seen}`;
  }
}
