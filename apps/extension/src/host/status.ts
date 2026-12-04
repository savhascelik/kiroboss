import * as vscode from 'vscode';
/** Status bar entry `Kiro Boss · <Code> Code`; a click opens the arena view. */
export class StatusItem implements vscode.Disposable {
  private readonly item: vscode.StatusBarItem;
  private readonly format = new Intl.NumberFormat('en-US');
  private unseen = 0;
  private code = 0;
  constructor(focusCommand: string) {
    this.item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 20);
    this.item.command = focusCommand;
    this.item.tooltip = 'Open the Kiro Boss arena';
    this.setCode(0);
    this.item.show();
  }
  setCode(code: number): void {
    const suffix = this.unseen > 0 ? ` (+${this.unseen})` : '';
    this.item.text = `Kiro Boss · ${this.format.format(Math.floor(code))} Code${suffix}`;
    this.code = code;
  }
  /** Counts events that arrived while the view was hidden; returns the new count. */
  noteUnseen(count: number): number {
    this.unseen += count;
    this.setCode(this.code);
    return this.unseen;
  }
  resetUnseen(): void {
    this.unseen = 0;
    this.setCode(this.code);
  }
  dispose(): void {
    this.item.dispose();
  }
}
