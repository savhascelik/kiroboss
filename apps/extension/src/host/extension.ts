import * as vscode from 'vscode';
import { Controller, FOCUS_COMMAND } from './controller.js';
let controller: Controller | null = null;
export function activate(context: vscode.ExtensionContext): void {
  const c = new Controller(context);
  controller = c;
  context.subscriptions.push(
    c,
    vscode.commands.registerCommand('kiroBoss.openFullArena', () => c.views.openFullTab()),
    vscode.commands.registerCommand('kiroBoss.openArenaWindow', () => c.views.openInNewWindow()),
    // Installing needs the setup card: it lists every path, and its button is the consent.
    vscode.commands.registerCommand('kiroBoss.installHook', async () => {
      c.setup.refresh();
      await vscode.commands.executeCommand(FOCUS_COMMAND);
    }),
    vscode.commands.registerCommand('kiroBoss.removeHook', () => {
      const dataDir = c.removeHook();
      void vscode.window.showInformationMessage(`Kiro Boss hook removed. Your data stays in ${dataDir}.`);
    }),
    vscode.commands.registerCommand('kiroBoss.signOut', () => c.signOut()),
    vscode.commands.registerCommand('kiroBoss.toggleSound', () => c.setMuted(!c.muted)),
  );
  c.activate();
}
export function deactivate(): void {
  controller?.dispose();
  controller = null;
}
