import * as vscode from 'vscode';
import { isHostMessage, isWebviewMessage, type HostMessage, type WebviewMessage } from '../shared/messages.js';
import { buildWebviewHtml, makeNonce } from './html.js';
/**
 * The Activity Bar view and the full-size editor tab. Both run the same webview
 * bundle under the strict CSP, get every broadcast, and every message they send
 * passes `isWebviewMessage` before the host looks at it.
 */
export const VIEW_ID = 'kiroBoss.arena';
const PANEL_TYPE = 'kiroBoss.fullArena';
export interface ArenaView {
  readonly id: number;
  readonly fullTab: boolean;
  readonly visible: boolean;
}
export interface ArenaViewsEvents {
  onMessage(message: WebviewMessage, view: ArenaView): void;
  onOpen(view: ArenaView): void;
  onClose(view: ArenaView): void;
  onVisibility(view: ArenaView): void;
}
interface Entry extends ArenaView {
  readonly webview: vscode.Webview;
}
export class ArenaViews implements vscode.WebviewViewProvider, vscode.Disposable {
  private readonly entries = new Map<number, Entry>();
  private nextId = 1;
  private panel: vscode.WebviewPanel | null = null;
  private sideView: vscode.WebviewView | null = null;
  private readonly dist: vscode.Uri;
  constructor(extensionUri: vscode.Uri, private readonly events: ArenaViewsEvents) {
    this.dist = vscode.Uri.joinPath(extensionUri, 'dist');
  }
  register(): vscode.Disposable {
    return vscode.window.registerWebviewViewProvider(VIEW_ID, this, { webviewOptions: { retainContextWhenHidden: true } });
  }
  get views(): readonly ArenaView[] {
    return [...this.entries.values()];
  }
  resolveWebviewView(view: vscode.WebviewView): void {
    this.sideView = view;
    const entry = this.attach(view.webview, false, () => view.visible, view.onDidDispose);
    view.onDidChangeVisibility(() => {
      if (view.visible) view.badge = undefined;
      this.events.onVisibility(entry);
    });
  }
  /** Activity Bar badge for events that arrived while the side view was hidden. */
  setBadge(count: number): void {
    if (!this.sideView) return;
    this.sideView.badge = count > 0 ? { value: count, tooltip: `${count} new Kiro events` } : undefined;
  }
  get sideVisible(): boolean {
    return this.sideView?.visible ?? false;
  }
  openFullTab(): void {
    if (this.panel) {
      this.panel.reveal(vscode.ViewColumn.Active);
      return;
    }
    const panel = vscode.window.createWebviewPanel(PANEL_TYPE, 'Kiro Boss Arena', vscode.ViewColumn.Active, {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: [this.dist],
    });
    this.panel = panel;
    panel.onDidDispose(() => {
      this.panel = null;
    });
    this.attach(panel.webview, true, () => panel.visible, panel.onDidDispose);
  }
  post(view: ArenaView, message: HostMessage): void {
    if (!isHostMessage(message)) return;
    void this.entries.get(view.id)?.webview.postMessage(message);
  }
  broadcast(message: HostMessage): void {
    if (!isHostMessage(message)) return;
    for (const entry of this.entries.values()) void entry.webview.postMessage(message);
  }
  dispose(): void {
    this.panel?.dispose();
    this.entries.clear();
  }
  private attach(webview: vscode.Webview, fullTab: boolean, visible: () => boolean, onDispose: vscode.Event<void>): Entry {
    webview.options = { enableScripts: true, localResourceRoots: [this.dist] };
    const entry: Entry = {
      id: this.nextId++,
      fullTab,
      webview,
      get visible() {
        return visible();
      },
    };
    webview.html = buildWebviewHtml({
      cspSource: webview.cspSource,
      nonce: makeNonce(),
      scriptUri: webview.asWebviewUri(vscode.Uri.joinPath(this.dist, 'webview.js')).toString(),
      styleUri: webview.asWebviewUri(vscode.Uri.joinPath(this.dist, 'webview.css')).toString(),
      fullTab,
    });
    this.entries.set(entry.id, entry);
    webview.onDidReceiveMessage((raw: unknown) => {
      if (isWebviewMessage(raw)) this.events.onMessage(raw, entry);
    });
    onDispose(() => {
      this.entries.delete(entry.id);
      if (!fullTab) this.sideView = null;
      this.events.onClose(entry);
    });
    this.events.onOpen(entry);
    return entry;
  }
}
