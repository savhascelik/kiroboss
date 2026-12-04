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
/** "View: Move Editor into New Window" (floating editor windows). */
const MOVE_TO_WINDOW = 'workbench.action.moveEditorToNewWindow';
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
    return vscode.Disposable.from(
      vscode.window.registerWebviewViewProvider(VIEW_ID, this, { webviewOptions: { retainContextWhenHidden: true } }),
      vscode.window.registerWebviewPanelSerializer(PANEL_TYPE, {
        deserializeWebviewPanel: async (panel) => this.restore(panel),
      }),
    );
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
  /** Opens the tab, or reveals it where it is (no column: a tab moved to its own window stays there). */
  openFullTab(): void {
    if (this.panel) {
      this.panel.reveal(undefined, false);
      return;
    }
    const panel = vscode.window.createWebviewPanel(PANEL_TYPE, 'Kiro Boss Arena', vscode.ViewColumn.Active, {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: [this.dist],
    });
    this.adopt(panel);
  }
  /** Opens the tab and moves it into its own window for a second screen, or explains how when that command is missing. */
  async openInNewWindow(): Promise<void> {
    this.openFullTab();
    const commands = await vscode.commands.getCommands(true);
    if (commands.includes(MOVE_TO_WINDOW)) {
      await vscode.commands.executeCommand(MOVE_TO_WINDOW);
      return;
    }
    void vscode.window.showInformationMessage('Drag the Kiro Boss Arena tab out of the window to place it on another screen.');
  }
  /** A tab restored after a restart (also in a floating window) gets the same wiring as a new one. */
  private restore(panel: vscode.WebviewPanel): void {
    if (this.panel) {
      panel.dispose();
      return;
    }
    this.adopt(panel);
  }
  private adopt(panel: vscode.WebviewPanel): void {
    this.panel = panel;
    panel.onDidDispose(() => {
      if (this.panel === panel) this.panel = null;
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
