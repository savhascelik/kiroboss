import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import * as vscode from 'vscode';
import { pickIdeModel, readCliModel } from './cli-model.js';
/**
 * Live active model. The IDE model comes from `kiroAgent.modelSelection`
 * (fallback `kiroAgent.agentModelSelection`) and updates on every settings change;
 * the CLI model comes from `chat.defaultModel` in `~/.kiro/settings/cli.json`.
 */
export class ModelSource implements vscode.Disposable {
  private readonly disposables: vscode.Disposable[] = [];
  private ideModel: string | null = null;
  private cliModel: string | null = null;
  private readonly cliFile: string;
  constructor(private readonly onIdeChange: (model: string | null) => void, home: string = homedir()) {
    const settingsDir = join(home, '.kiro', 'settings');
    this.cliFile = join(settingsDir, 'cli.json');
    this.ideModel = this.readIde();
    this.cliModel = this.readCli();
    this.disposables.push(
      vscode.workspace.onDidChangeConfiguration((e) => {
        if (!e.affectsConfiguration('kiroAgent')) return;
        const next = this.readIde();
        if (next === this.ideModel) return;
        this.ideModel = next;
        this.onIdeChange(next);
      }),
    );
    const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(settingsDir), 'cli.json'));
    const refresh = () => {
      this.cliModel = this.readCli();
    };
    watcher.onDidChange(refresh);
    watcher.onDidCreate(refresh);
    watcher.onDidDelete(refresh);
    this.disposables.push(watcher);
  }
  get ide(): string | null {
    return this.ideModel;
  }
  get cli(): string | null {
    return this.cliModel;
  }
  dispose(): void {
    for (const d of this.disposables.splice(0)) d.dispose();
  }
  private readIde(): string | null {
    const config = vscode.workspace.getConfiguration('kiroAgent');
    return pickIdeModel(config.get<unknown>('modelSelection'), config.get<unknown>('agentModelSelection'));
  }
  private readCli(): string | null {
    try {
      return readCliModel(readFileSync(this.cliFile, 'utf8'));
    } catch {
      return null;
    }
  }
}
