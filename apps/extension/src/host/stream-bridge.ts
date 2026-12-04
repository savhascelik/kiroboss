import { StreamTail, WINDOW_STALE_MS, WindowRegistry, bossPaths, type WindowEntry } from '@kiro-boss/hook-core';
import type { KiroEvent } from '@kiro-boss/protocol';
import { mkdirSync } from 'node:fs';
import * as vscode from 'vscode';
import { MAX_EVENTS_PER_MESSAGE, type WindowRef } from '../shared/messages.js';
import { originFor, presenceWindows, tagEvent, type TagContext } from './tag.js';
/**
 * Hook stream -> webview. Tails `~/.kiro/kiro-boss/stream/*.jsonl` by byte offset
 * (a node watcher plus a workspace file watcher that pokes it), registers this
 * window so other windows see it at once, and tags each event with its origin.
 * Runs only while the hook is installed.
 */
export interface StreamBridgeOptions {
  models(): { ide: string | null; cli: string | null };
  /** Real model of a session from Kiro's local record, when known. */
  sessionModel(sessionId: string): string | null;
  onEvents(events: KiroEvent[]): void;
  onWindows(windows: WindowRef[]): void;
  /** The set of other live windows changed, so the eldest window may have changed. */
  onLeader(): void;
}
const sanitizeId = (id: string) => (id.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64) || 'window');
export function windowFolders(): string[] {
  return (vscode.workspace.workspaceFolders ?? []).filter((f) => f.uri.scheme === 'file').map((f) => f.uri.fsPath);
}
export class StreamBridge implements vscode.Disposable {
  readonly windowId = sanitizeId(vscode.env.sessionId);
  private tail: StreamTail | null = null;
  private registry: WindowRegistry | null = null;
  private watcher: vscode.FileSystemWatcher | null = null;
  private readonly disposables: vscode.Disposable[] = [];
  private others: WindowEntry[] = [];
  /** Other windows whose own session already shows up on the field. */
  private readonly withSession = new Set<string>();
  private lastWindows = '';
  constructor(private readonly options: StreamBridgeOptions) {}
  get running(): boolean {
    return this.tail !== null;
  }
  /** True when this window is the eldest live one, or the only one known. */
  get leader(): boolean {
    return this.registry?.isEldest() ?? true;
  }
  get presence(): WindowRef[] {
    return presenceWindows(this.others, this.withSession);
  }
  start(): void {
    if (this.tail) return;
    const paths = bossPaths();
    mkdirSync(paths.streamDir, { recursive: true });
    this.registry = new WindowRegistry({
      windowId: this.windowId,
      label: vscode.workspace.name ?? 'Kiro',
      folders: windowFolders(),
      onChange: (others) => this.setOthers(others),
    });
    this.registry.start();
    this.others = this.registry.others();
    this.tail = new StreamTail({ onEvents: (events) => this.receive(events) });
    this.tail.start();
    this.watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(paths.streamDir), '*.jsonl'));
    const poke = () => this.tail?.poke();
    this.watcher.onDidChange(poke);
    this.watcher.onDidCreate(poke);
    this.disposables.push(
      vscode.workspace.onDidChangeWorkspaceFolders(() => this.restart()),
    );
    this.publishWindows();
    this.options.onLeader();
  }
  stop(): void {
    this.halt();
    this.options.onLeader();
  }
  dispose(): void {
    this.halt();
  }
  private halt(): void {
    this.tail?.stop();
    this.tail = null;
    this.registry?.stop();
    this.registry = null;
    this.watcher?.dispose();
    this.watcher = null;
    for (const d of this.disposables.splice(0)) d.dispose();
    this.others = [];
    this.withSession.clear();
    this.publishWindows();
  }
  private restart(): void {
    this.halt();
    this.start();
  }
  private setOthers(others: WindowEntry[]): void {
    const live = new Set(others.map((o) => o.windowId));
    for (const id of [...this.withSession]) if (!live.has(id)) this.withSession.delete(id);
    this.others = others;
    this.publishWindows();
    this.options.onLeader();
  }
  private publishWindows(): void {
    const windows = this.presence;
    const key = windows.map((w) => `${w.windowId}:${w.folder ?? ''}`).join('|');
    if (key === this.lastWindows) return;
    this.lastWindows = key;
    this.options.onWindows(windows);
  }
  private receive(events: KiroEvent[]): void {
    if (events.length === 0) return;
    const now = Date.now();
    const others = this.others.filter((o) => now - o.heartbeatAt <= WINDOW_STALE_MS);
    const models = this.options.models();
    const ctx: TagContext = { eldest: this.registry?.isEldest() ?? true, ideModel: models.ide, cliModel: models.cli, sessionModel: this.options.sessionModel };
    const folders = windowFolders();
    const tagged: KiroEvent[] = [];
    for (const event of events) {
      // Real credits come from the host's own reader only, never from a stream file.
      if (event.trigger === 'CreditUsage') continue;
      const where = originFor(event.cwd, folders, others);
      if (where.origin === 'other') this.withSession.add(where.windowId);
      tagged.push(tagEvent(event, where, ctx));
    }
    this.publishWindows();
    for (let i = 0; i < tagged.length; i += MAX_EVENTS_PER_MESSAGE) {
      this.options.onEvents(tagged.slice(i, i + MAX_EVENTS_PER_MESSAGE));
    }
  }
}
