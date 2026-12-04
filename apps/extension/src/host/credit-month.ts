import type { CreditView } from '../shared/messages.js';
/**
 * Credits used since the monthly reset, from the real usage Kiro records on this machine.
 * Pure: no `vscode` import. Times are local, like the reset day the user picks.
 */
export const DEFAULT_MONTHLY_CREDITS = 1000;
export const DEFAULT_RESET_DAY = 1;
const round2 = (n: number) => Math.round(n * 100) / 100;
function dayIn(year: number, month: number, day: number): Date {
  const last = new Date(year, month + 1, 0).getDate();
  return new Date(year, month, Math.min(Math.max(1, Math.floor(day)), last));
}
/** Start (local midnight) of the current allowance period for a reset day of the month. */
export function resetStart(now: number, day: number): number {
  const date = new Date(now);
  const thisMonth = dayIn(date.getFullYear(), date.getMonth(), day);
  if (thisMonth.getTime() <= now) return thisMonth.getTime();
  return dayIn(date.getFullYear(), date.getMonth() - 1, day).getTime();
}
export class CreditMonth {
  private readonly turns: Array<{ at: number; credits: number }> = [];
  add(at: number, credits: number): void {
    this.turns.push({ at, credits });
  }
  used(since: number): number {
    let sum = 0;
    for (const t of this.turns) if (t.at >= since) sum += t.credits;
    return sum;
  }
}
export interface CreditInputs {
  /** Real usage of every local session since the reset. */
  monthReal: number;
  /** Estimates still waiting for their real value. */
  open: number;
  /** Final estimates that no real value replaced. */
  estimated: number;
  /** Local session records were found. */
  available: boolean;
  allowance: number;
}
/** What the HUD shows: used this period, the allowance, and how much of it is an estimate. */
export function creditView(input: CreditInputs): CreditView {
  const estimate = input.open + input.estimated;
  const used = round2(Math.max(0, (input.available ? input.monthReal : 0) + estimate));
  const source = !input.available ? 'estimated' : round2(estimate) > 0 ? 'mixed' : 'real';
  return { used, allowance: input.allowance, source };
}
