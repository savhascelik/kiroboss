import { DEFAULT_CREDIT_BUDGET } from '@kiro-boss/protocol';
import * as vscode from 'vscode';
/** Session budget in model-weighted estimated credits (`kiroBoss.creditBudget`). */
export function readBudget(): number {
  const value = vscode.workspace.getConfiguration('kiroBoss').get<unknown>('creditBudget');
  return typeof value === 'number' && Number.isFinite(value) && value >= 1 && value <= 1e9 ? value : DEFAULT_CREDIT_BUDGET;
}
export function watchBudget(onChange: (credits: number) => void): vscode.Disposable {
  return vscode.workspace.onDidChangeConfiguration((e) => {
    if (e.affectsConfiguration('kiroBoss.creditBudget')) onChange(readBudget());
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
