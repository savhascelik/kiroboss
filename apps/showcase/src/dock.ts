import { NOVA_COOLDOWN, type World } from '@kiro-boss/game-engine';
import { ICONS } from './icons.js';

export type PointerMode = 'mark' | 'seed';

export type SimAction =
  | 'prompt' | 'read' | 'write' | 'shell' | 'web' | 'mcp'
  | 'pass' | 'fail' | 'commit' | 'crew' | 'window' | 'cli' | 'stop' | 'auto';

export const SIM_ACTIONS: Array<[SimAction, string, string]> = [
  ['prompt', 'Prompt', 'P'],
  ['read', 'Read', '1'],
  ['write', 'Write', '2'],
  ['shell', 'Shell', '3'],
  ['web', 'Web', '4'],
  ['mcp', 'MCP', '5'],
  ['pass', 'Test pass', '6'],
  ['fail', 'Test fail', '7'],
  ['commit', 'Commit', '8'],
  ['crew', 'Crew', 'C'],
  ['window', 'Window', 'W'],
  ['cli', 'CLI', 'L'],
  ['stop', 'Stop', 'S'],
  ['auto', 'Auto demo', 'A'],
];

export interface DockHandlers {
  onMode(mode: PointerMode): void;
  onNova(): void;
  onSound(): boolean;
  onSimulate(action: SimAction): void;
  /** One click: a duel against the Duel Champion Ghost (or a live duel request when online). */
  onDuel(): void;
  /** Toggles a popover; returns whether it is now open. */
  onPanel(panel: DockPanel): boolean;
}
export type DockPanel = 'online' | 'model';

function button(parent: HTMLElement, cls: string, label: string, html: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = cls;
  b.title = label;
  b.setAttribute('aria-label', label);
  b.innerHTML = html;
  parent.appendChild(b);
  return b;
}

/** Bottom dock: a few toys for the player, plus a tucked-away simulator for the preview. */
export class Dock {
  private readonly modeButtons = new Map<PointerMode, HTMLButtonElement>();
  private readonly nova: HTMLButtonElement;
  private readonly auto: HTMLButtonElement;
  private mode: PointerMode = 'mark';
  private readonly panelButtons = new Map<DockPanel, HTMLButtonElement>();

  constructor(root: HTMLElement, private readonly handlers: DockHandlers) {
    const bar = document.createElement('div');
    bar.className = 'dock-bar';
    root.appendChild(bar);
    for (const [mode, label] of [['mark', 'Mark a target (click a pumpkin). Right click or Shift: dodge'], ['seed', 'Plant a practice seed (click the soil)']] as const) {
      const b = button(bar, 'dock-btn', label, ICONS[mode]);
      b.addEventListener('click', () => this.setMode(mode));
      this.modeButtons.set(mode, b);
    }
    this.nova = button(bar, 'dock-btn dock-nova', 'Frost nova (Space)', ICONS.nova);
    this.nova.addEventListener('click', () => handlers.onNova());
    bar.appendChild(Object.assign(document.createElement('span'), { className: 'dock-sep' }));
    button(bar, 'dock-btn', 'Duel the Ghost', ICONS.duel).addEventListener('click', () => handlers.onDuel());
    for (const [panel, label] of [['online', 'Online field, duels and leaderboard'], ['model', 'Active model and credit budget']] as const) {
      const b = button(bar, 'dock-btn', label, ICONS[panel]);
      b.addEventListener('click', () => this.setPanel(panel, handlers.onPanel(panel)));
      this.panelButtons.set(panel, b);
    }
    const sep = document.createElement('span');
    sep.className = 'dock-sep';
    bar.appendChild(sep);
    const sound = button(bar, 'dock-btn', 'Sound', ICONS.muted);
    sound.addEventListener('click', () => {
      sound.innerHTML = handlers.onSound() ? ICONS.sound : ICONS.muted;
    });
    const simToggle = button(bar, 'dock-btn', 'Simulate Kiro events', ICONS.simulate);

    const panel = document.createElement('div');
    panel.className = 'sim-panel';
    panel.hidden = true;
    root.appendChild(panel);
    const title = document.createElement('div');
    title.className = 'sim-title';
    title.textContent = 'Simulate Kiro';
    panel.appendChild(title);
    const grid = document.createElement('div');
    grid.className = 'sim-grid';
    panel.appendChild(grid);
    let autoButton: HTMLButtonElement | null = null;
    for (const [action, label, key] of SIM_ACTIONS) {
      const b = button(grid, 'sim-btn', `${label} (${key})`, `<span>${label}</span><kbd>${key}</kbd>`);
      b.addEventListener('click', () => handlers.onSimulate(action));
      if (action === 'auto') autoButton = b;
    }
    this.auto = autoButton!;
    simToggle.addEventListener('click', () => {
      panel.hidden = !panel.hidden;
      simToggle.classList.toggle('is-on', !panel.hidden);
    });
    this.setMode('mark');
  }

  setPanel(panel: DockPanel, open: boolean): void {
    this.panelButtons.get(panel)?.classList.toggle('is-on', open);
  }
  get pointerMode(): PointerMode {
    return this.mode;
  }

  setMode(mode: PointerMode): void {
    this.mode = mode;
    for (const [m, b] of this.modeButtons) b.classList.toggle('is-on', m === mode);
    this.handlers.onMode(mode);
  }

  update(world: World, autoDemo: boolean): void {
    const cool = world.novaCooldown / NOVA_COOLDOWN;
    this.nova.style.setProperty('--cool', cool.toFixed(3));
    this.nova.classList.toggle('is-cooling', cool > 0);
    this.auto.classList.toggle('is-on', autoDemo);
  }
}
