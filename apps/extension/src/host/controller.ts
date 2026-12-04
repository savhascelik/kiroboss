import { ARENA_URL, isOnlineColor, matches, HANDLE_PATTERN, type OnlineColor } from '@kiro-boss/protocol';
import * as vscode from 'vscode';
import type { HostMessage, InitState, SetupState, WebviewMessage } from '../shared/messages.js';
import { ArenaLink } from './arena-link.js';
import { readArenaUrl, readBudget, watchBudget } from './credits.js';
import { loadIdentity, type Identity } from './identity.js';
import { ModelSource } from './model-source.js';
import { Scoring } from './scoring.js';
import { Setup } from './setup.js';
import { StatusItem } from './status.js';
import { StreamBridge } from './stream-bridge.js';
import { SUBMIT_EVERY_MS } from './totals.js';
import { ArenaViews, VIEW_ID, type ArenaView } from './view-provider.js';
/** Wires setup, stream, model, credits, scoring, arena link and the views together. */
const MUTED_KEY = 'kiroBoss.muted';
const DEMO_KEY = 'kiroBoss.demo';
const ACCOUNT_KEY = 'kiroBoss.account';
export const FOCUS_COMMAND = `${VIEW_ID}.focus`;
export class Controller implements vscode.Disposable {
  readonly views: ArenaViews;
  readonly setup: Setup;
  private readonly models: ModelSource;
  private readonly bridge: StreamBridge;
  private readonly link: ArenaLink;
  private readonly scoring: Scoring;
  private readonly status: StatusItem;
  private readonly disposables: vscode.Disposable[] = [];
  private identity: Promise<Identity> | null = null;
  private submitTimer: ReturnType<typeof setInterval> | null = null;
  constructor(private readonly context: vscode.ExtensionContext) {
    const state = context.globalState;
    this.views = new ArenaViews(context.extensionUri, {
      onMessage: (m, v) => this.onMessage(m, v),
      onOpen: (v) => this.scoring.open(v.id),
      onClose: (v) => this.scoring.close(v.id, this.views.views.map((x) => x.id)),
      onVisibility: (v) => {
        if (v.visible) this.clearUnseen();
      },
    });
    this.scoring = new Scoring(state);
    this.status = new StatusItem(FOCUS_COMMAND);
    const recorder = vscode.Uri.joinPath(context.extensionUri, 'dist', 'recorder.mjs').fsPath;
    this.setup = new Setup(context, recorder, (setup) => this.onSetup(setup));
    this.models = new ModelSource((model) => this.views.broadcast({ type: 'model', model }));
    this.bridge = new StreamBridge({
      models: () => ({ ide: this.models.ide, cli: this.models.cli }),
      onEvents: (events) => {
        this.views.broadcast({ type: 'events', events });
        this.noteUnseen(events.length);
      },
      onWindows: (windows) => this.views.broadcast({ type: 'windows', windows }),
    });
    this.link = new ArenaLink({
      url: () => readArenaUrl(ARENA_URL),
      identity: () => (this.identity ??= loadIdentity(context.secrets)),
      onState: (online) => {
        this.views.broadcast({ type: 'online', online });
        if (online.status === 'error' && online.reason !== 'network') void state.update(ACCOUNT_KEY, undefined);
      },
      onMessage: (message) => {
        if (message.t !== 'hello') this.views.broadcast({ type: 'arena', message });
      },
    });
    this.disposables.push(
      this.views.register(),
      this.views,
      this.models,
      this.bridge,
      this.status,
      watchBudget((credits) => this.views.broadcast({ type: 'budget', credits })),
      vscode.workspace.onDidGrantWorkspaceTrust(() => this.setup.refresh()),
    );
  }
  activate(): void {
    this.setup.activate(() => void vscode.commands.executeCommand(FOCUS_COMMAND));
    const account = this.context.globalState.get<{ handle?: unknown; color?: unknown }>(ACCOUNT_KEY);
    if (account && matches(account.handle, HANDLE_PATTERN) && isOnlineColor(account.color)) this.signIn(account.handle, account.color);
  }
  get muted(): boolean {
    return this.context.globalState.get<boolean>(MUTED_KEY) ?? true;
  }
  setMuted(muted: boolean): void {
    void this.context.globalState.update(MUTED_KEY, muted);
    this.views.broadcast({ type: 'sound', muted });
  }
  signOut(): void {
    void this.context.globalState.update(ACCOUNT_KEY, undefined);
    this.stopSubmitting();
    this.link.signOut();
  }
  removeHook(): string {
    const { dataDir } = this.setup.remove();
    return dataDir;
  }
  dispose(): void {
    this.stopSubmitting();
    this.link.dispose();
    for (const d of this.disposables.splice(0)) d.dispose();
  }
  private initState(view: ArenaView): InitState {
    const stored = this.context.globalState.get<boolean>(DEMO_KEY);
    return {
      version: String(this.context.extension.packageJSON.version ?? '1.0.0'),
      budget: readBudget(),
      model: this.models.ide,
      muted: this.muted,
      demo: stored ?? !this.setup.active,
      setup: this.setup.state,
      online: this.link.online,
      windows: this.bridge.presence,
      fullTab: view.fullTab,
    };
  }
  private onSetup(setup: SetupState): void {
    if (this.setup.active) this.bridge.start();
    else this.bridge.stop();
    this.views.broadcast({ type: 'setup', setup });
  }
  private signIn(handle: string, color: OnlineColor): void {
    void this.context.globalState.update(ACCOUNT_KEY, { handle, color });
    this.link.signIn(handle, color);
    this.startSubmitting();
  }
  private startSubmitting(): void {
    if (this.submitTimer) return;
    this.submitTimer = setInterval(() => {
      if (!this.link.ready) return;
      const next = this.scoring.takeSubmission();
      if (next) this.link.send({ t: 'score.submit', points: next.points, credits: next.credits });
    }, SUBMIT_EVERY_MS);
  }
  private stopSubmitting(): void {
    if (this.submitTimer) clearInterval(this.submitTimer);
    this.submitTimer = null;
  }
  private noteUnseen(count: number): void {
    if (this.views.views.some((v) => v.visible)) return;
    this.views.setBadge(this.status.noteUnseen(count));
  }
  private clearUnseen(): void {
    this.status.resetUnseen();
    this.views.setBadge(0);
  }
  private post(view: ArenaView, message: HostMessage): void {
    this.views.post(view, message);
  }
  private onMessage(message: WebviewMessage, view: ArenaView): void {
    switch (message.type) {
      case 'ready':
        this.post(view, { type: 'init', state: this.initState(view) });
        return;
      case 'install':
      case 'update':
        this.setup.install();
        return;
      case 'remove':
        this.removeHook();
        return;
      case 'signIn':
        this.signIn(message.handle, message.color);
        return;
      case 'signOut':
        this.signOut();
        return;
      case 'arenaSend':
        this.link.send(message.message);
        return;
      case 'stats':
        this.scoring.report(view.id, { code: message.code, credits: message.credits });
        this.status.setCode(this.scoring.sessionCode);
        return;
      case 'setMuted':
        this.setMuted(message.muted);
        return;
      case 'setDemo':
        void this.context.globalState.update(DEMO_KEY, message.demo);
        return;
      case 'openFullTab':
        this.views.openFullTab();
        return;
    }
  }
}
