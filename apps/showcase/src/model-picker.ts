import { DEMO_MODELS } from '@kiro-boss/game-engine';
import { DEFAULT_CREDIT_BUDGET, modelTier, modelWeight, strikeStyleForModel, type StrikeStyle } from '@kiro-boss/protocol';
export const CREDIT_TOOLTIP = 'Model-weighted estimate: hooks carry no billing data.';
export interface ModelOption {
  tier: 'heavy' | 'balanced' | 'light' | 'auto';
  label: string;
  model: string;
}
/** Manual picker for the preview and demo mode, mapped onto the demo model ids. */
export const MODEL_OPTIONS: readonly ModelOption[] = [
  { tier: 'heavy', label: 'Heavy', model: DEMO_MODELS[1]! },
  { tier: 'balanced', label: 'Balanced', model: DEMO_MODELS[0]! },
  { tier: 'light', label: 'Light', model: DEMO_MODELS[2]! },
  { tier: 'auto', label: 'Auto', model: DEMO_MODELS[3]! },
];
export const STRIKE_NAMES: Record<StrikeStyle, string> = {
  nova: 'Frost nova',
  blade: 'Crescent blade',
  swift: 'Twin cuts',
  lance: 'Ice lance',
};
export function weightText(model: string | null): string {
  return `${modelWeight(model).toFixed(1)}x`;
}
export function tierLabel(model: string | null): string {
  const tier = modelTier(model);
  return MODEL_OPTIONS.find((o) => o.tier === tier)?.label ?? 'Unknown';
}
export interface PickerHandlers {
  onModel(model: string): void;
  onBudget(budget: number): void;
}
/** Small popover above the dock: the active model tier and the session credit budget. */
export class ModelPicker {
  readonly panel: HTMLElement;
  private readonly rows = new Map<string, HTMLButtonElement>();
  private readonly budgetInput: HTMLInputElement;
  model: string;
  budget: number;
  constructor(root: HTMLElement, initial: { model: string; budget: number }, private readonly handlers: PickerHandlers) {
    this.model = initial.model;
    this.budget = initial.budget;
    this.panel = document.createElement('div');
    this.panel.className = 'pop-panel model-panel';
    this.panel.hidden = true;
    root.appendChild(this.panel);
    const title = document.createElement('div');
    title.className = 'sim-title';
    title.textContent = 'Active model';
    this.panel.appendChild(title);
    for (const option of MODEL_OPTIONS) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'model-row';
      const style = STRIKE_NAMES[strikeStyleForModel(option.model)];
      row.innerHTML = `<span class="model-name">${option.label}</span><span class="model-style">${style}</span><span class="model-weight">${weightText(option.model)}</span>`;
      row.addEventListener('click', () => this.pick(option.model));
      this.panel.appendChild(row);
      this.rows.set(option.model, row);
    }
    const budget = document.createElement('label');
    budget.className = 'model-budget';
    budget.textContent = 'Session budget';
    this.budgetInput = document.createElement('input');
    this.budgetInput.type = 'number';
    this.budgetInput.min = '1';
    this.budgetInput.max = '100000';
    this.budgetInput.step = '1';
    this.budgetInput.value = String(this.budget);
    this.budgetInput.addEventListener('change', () => {
      const value = Math.round(Number(this.budgetInput.value));
      this.budget = Number.isFinite(value) && value >= 1 ? Math.min(100000, value) : DEFAULT_CREDIT_BUDGET;
      this.budgetInput.value = String(this.budget);
      this.handlers.onBudget(this.budget);
    });
    budget.appendChild(this.budgetInput);
    const unit = document.createElement('span');
    unit.textContent = 'credits';
    budget.appendChild(unit);
    this.panel.appendChild(budget);
    const note = document.createElement('p');
    note.className = 'pop-note';
    note.textContent = `${CREDIT_TOOLTIP} Each prompt costs 1 and each tool call 0.2, times the model weight.`;
    this.panel.appendChild(note);
    this.mark();
  }
  pick(model: string): void {
    this.model = model;
    this.mark();
    this.handlers.onModel(model);
  }
  toggle(open = this.panel.hidden): boolean {
    this.panel.hidden = !open;
    return open;
  }
  private mark(): void {
    for (const [model, row] of this.rows) row.classList.toggle('is-on', model === this.model);
  }
}
