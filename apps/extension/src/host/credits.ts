import * as vscode from 'vscode';
import { DEFAULT_MONTHLY_CREDITS, DEFAULT_RESET_DAY } from './credit-month.js';
const setting = (key: string) => vscode.workspace.getConfiguration('kiroBoss').get<unknown>(key);
/** Monthly Kiro credit allowance (`kiroBoss.monthlyCredits`). */
export function readAllowance(): number {
  const value = setting('monthlyCredits');
  return typeof value === 'number' && Number.isFinite(value) && value >= 1 && value <= 1e9 ? value : DEFAULT_MONTHLY_CREDITS;
}
/** Day of the month the allowance resets (`kiroBoss.creditResetDay`, 1 to 31; short months use their last day). */
export function readResetDay(): number {
  const value = setting('creditResetDay');
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 31 ? value : DEFAULT_RESET_DAY;
}
export function watchCredits(onChange: () => void): vscode.Disposable {
  return vscode.workspace.onDidChangeConfiguration((e) => {
    if (e.affectsConfiguration('kiroBoss.monthlyCredits') || e.affectsConfiguration('kiroBoss.creditResetDay')) onChange();
  });
}
/** Small whisper words next to new pumpkins (`kiroBoss.whispers`, on by default). */
export function readWhispers(): boolean {
  return vscode.workspace.getConfiguration('kiroBoss').get<unknown>('whispers') !== false;
}
export function watchWhispers(onChange: (on: boolean) => void): vscode.Disposable {
  return vscode.workspace.onDidChangeConfiguration((e) => {
    if (e.affectsConfiguration('kiroBoss.whispers')) onChange(readWhispers());
  });
}
/** Arena address (`kiroBoss.arenaUrl`, application scope so a workspace cannot redirect it). */
export function readArenaUrl(fallback: string): string {
  const value = vscode.workspace.getConfiguration('kiroBoss').get<unknown>('arenaUrl');
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : fallback;
}
