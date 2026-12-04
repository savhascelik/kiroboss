import { bossPaths } from '@kiro-boss/hook-core';
import { ARENA_URL, isOnlineColor, matches, HANDLE_PATTERN, type OnlineColor } from '@kiro-boss/protocol';
import * as vscode from 'vscode';
import type { HostMessage, InitState, OnlineState, SetupState, WebviewMessage } from '../shared/messages.js';
import { ArenaLink } from './arena-link.js';
import { BossTally } from './boss-tally.js';
import { CreditFeed } from './credit-feed.js';
import { readAllowance, readArenaUrl, readResetDay, readWhispers, watchCredits, watchWhispers } from './credits.js';
import { loadIdentity, type Identity } from './identity.js';
import { ModelSource } from './model-source.js';
import { ScoreFile } from './score-store.js';
import { Scoring } from './scoring.js';
import { Setup } from './setup.js';
import { StatusItem } from './status.js';
import { StreamBridge } from './stream-bridge.js';
import { SUBMIT_EVERY_MS } from './totals.js';
import { ArenaViews, VIEW_ID, type ArenaView } from './view-provider.js';
/**
 * Wires setup, stream, model, credits, scoring, arena link and the views together.
 * The account is shared by every window, but only the eldest live window holds the
 * arena link and submits the shared score totals; the others show 'elsewhere'.
 */
const MUTED_KEY = 'kiroBoss.muted';
const DEMO_KEY = 'kiroBoss.demo';
const ACCOUNT_KEY = 'kiroBoss.account';
const TICK_MS = 2_000;
export const FOCUS_COMMAND = `${VIEW_ID}.focus`;
export class Controller implements vscode.Disposable {
  readonly views: ArenaViews;
  readonly setup: Setup;
  private readonly models: ModelSource;
  private readonly bridge: StreamBridge;
  private readonly credits: CreditFeed;
  private readonly link: ArenaLink;
  private readonly scoring: Scoring;
  private readonly bosses: BossTally;
  private readonly status: StatusItem;
  private readonly disposables: vscode.Disposable[] = [];
  private identity: Promise<Identity> | null = null;
  private tick: ReturnType<typeof setInterval> | null = null;
  private lastSubmit = 0;
  /** `handle:color` the link is signed in with in this window. */
  private linked: string | null = null;
  /** Handle shown while another window holds the link. */
  private elsewhere: string | null = null;
  constructor(private readonly context: vscode.ExtensionContext) {
    const state = context.globalState;
    this.views = new ArenaViews(context.extensionUri, {
      onMessage: (m, v) => this.onMessage(m, v),
      onOpen: (v) => {
        this.scoring.open(v.id);
        this.bosses.open(v.id);
      },
      onClose: (v) => {
        const open = this.views.views.map((x) => x.id);
        this.scoring.close(v.id, open);
        this.bosses.close(v.id, open);
      },
      onVisibility: (v) => {
        if (v.visible) this.clearUnseen();
      },
    });
    this.scoring = new Scoring(new ScoreFile(bossPaths().scoreFile));
    this.bosses = new BossTally(state);
    this.status = new StatusItem(FOCUS_COMMAND);
    const recorder = vscode.Uri.joinPath(context.extensionUri, 'dist', 'recorder.mjs').fsPath;
    this.setup = new Setup(context, recorder, (setup) => this.onSetup(setup));
    this.models = new ModelSource((model) => this.views.broadcast({ type: 'model', model }));
    this.credits = new CreditFeed({
      allowance: readAllowance,
      resetDay: readResetDay,
      onUsage: (events) => this.views.broadcast({ type: 'events', events }),
      onSettled: (credits) => this.scoring.addCredits(credits),
      onView: (credits) => this.views.broadcast({ type: 'credits', credits }),
    });
    this.bridge = new StreamBridge({
      models: () => ({ ide: this.models.ide, cli: this.models.cli }),
      sessionModel: (sessionId) => this.credits.modelOf(sessionId),
      onEvents: (events) => {
        this.credits.note(events);
        this.views.broadcast({ type: 'events', events });
        this.noteUnseen(events.length);
      },
      onWindows: (windows) => this.views.broadcast({ type: 'windows', windows }),
      onLeader: () => this.syncOnline(),
    });
    this.link = new ArenaLink({
      url: () => readArenaUrl(ARENA_URL),
      identity: () => (this.identity ??= loadIdentity(context.secrets)),
      onState: (online) => {
        this.views.broadcast({ type: 'online', online: this.online });
        if (online.status === 'error' && online.reason !== 'network') {
          this.linked = null;
          void state.update(ACCOUNT_KEY, undefined);
        }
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
      watchCredits(() => this.credits.reconfigure()),
      watchWhispers((on) => this.views.broadcast({ type: 'whispers', on })),
      vscode.workspace.onDidGrantWorkspaceTrust(() => this.setup.refresh()),
    );
  }
  activate(): void {
    this.setup.activate(() => void vscode.commands.executeCommand(FOCUS_COMMAND));
    this.syncOnline();
    this.tick ??= setInterval(() => this.onTick(), TICK_MS);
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
    this.linked = null;
    this.link.signOut();
    this.syncOnline();
  }
  removeHook(): string {
    const { dataDir } = this.setup.remove();
    return dataDir;
  }
  dispose(): void {
    if (this.tick) clearInterval(this.tick);
    this.tick = null;
    this.link.dispose();
    for (const d of this.disposables.splice(0)) d.dispose();
  }
  private initState(view: ArenaView): InitState {
    const stored = this.context.globalState.get<boolean>(DEMO_KEY);
    return {
      version: String(this.context.extension.packageJSON.version ?? '1.0.0'),
      credits: this.credits.view,
      model: this.models.ide,
      muted: this.muted,
      demo: stored ?? !this.setup.active,
      setup: this.setup.state,
      online: this.online,
      windows: this.bridge.presence,
      fullTab: view.fullTab,
      whispers: readWhispers(),
    };
  }
  private onSetup(setup: SetupState): void {
    if (this.setup.active) this.bridge.start();
    else this.bridge.stop();
    this.views.broadcast({ type: 'setup', setup });
  }
  private get online(): OnlineState {
    return this.elsewhere ? { status: 'elsewhere', handle: this.elsewhere } : this.link.online;
  }
  private signIn(handle: string, color: OnlineColor): void {
    void this.context.globalState.update(ACCOUNT_KEY, { handle, color });
    this.linked = null;
    this.syncOnline();
  }
  private account(): { handle: string; color: OnlineColor } | null {
    const a = this.context.globalState.get<{ handle?: unknown; color?: unknown }>(ACCOUNT_KEY);
    return a && matches(a.handle, HANDLE_PATTERN) && isOnlineColor(a.color) ? { handle: a.handle, color: a.color } : null;
  }
  /** Connects in the eldest window when an account is stored; every other window steps back. */
  private syncOnline(): void {
    const account = this.account();
    const leader = this.bridge.leader;
    const elsewhere = account && !leader ? account.handle : null;
    const changed = elsewhere !== this.elsewhere;
    this.elsewhere = elsewhere;
    const key = account ? `${account.handle}:${account.color}` : null;
    if (account && leader && key !== this.linked) {
      this.linked = key;
      this.link.signIn(account.handle, account.color);
    } else if (this.linked && (!account || !leader)) {
      this.linked = null;
      this.link.signOut();
    } else if (changed) {
      this.views.broadcast({ type: 'online', online: this.online });
    }
  }
  private onTick(): void {
    this.syncOnline();
    this.credits.tick();
    this.scoring.flush();
    if (!this.link.ready || Date.now() - this.lastSubmit < SUBMIT_EVERY_MS) return;
    this.lastSubmit = Date.now();
    const next = this.scoring.takeSubmission();
    if (next) this.link.send({ t: 'score.submit', points: next.points, credits: next.credits, bosses: this.bosses.next() });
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
        // Credits reach the score from the credit feed (real when known), so the world report adds Code only.
        this.scoring.report(view.id, { code: message.code, credits: 0 });
        if (message.bosses !== undefined) this.bosses.report(view.id, message.bosses);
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
