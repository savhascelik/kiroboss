import {
  bossPaths,
  checkNode,
  hookStatus,
  installHook,
  installTargets,
  pruneStream,
  RECORDER_REVISION,
  removeHook,
  updateOfferKey,
  type NodeCheck,
} from '@kiro-boss/hook-core';
import { existsSync } from 'node:fs';
import * as vscode from 'vscode';
import type { SetupState } from '../shared/messages.js';
/**
 * Hook setup with a single consent: the Install button on the setup card is the
 * consent, and nothing is written before it. Remove deletes exactly what install
 * wrote and keeps the data folder.
 */
const REVEALED_KEY = 'kiroBoss.setupRevealed';
const UPDATE_OFFERED_KEY = 'kiroBoss.updateOfferedFor';
export class Setup {
  private node: NodeCheck | null = null;
  private current: SetupState = { status: 'untrusted' };
  constructor(
    private readonly context: vscode.ExtensionContext,
    /** Absolute path of the bundled recorder (`dist/recorder.mjs`). */
    private readonly recorderSource: string,
    private readonly onChange: (state: SetupState) => void,
  ) {}
  get state(): SetupState {
    return this.current;
  }
  /** True when the hook writes stream events this window should read. */
  get active(): boolean {
    return this.current.status === 'installed' || this.current.status === 'outdated';
  }
  /** Activation: compute the state, prune the own stream folder, reveal the card once. */
  activate(reveal: () => void): void {
    this.refresh();
    if (this.active && existsSync(bossPaths().streamDir)) {
      try {
        pruneStream();
      } catch {
        // Pruning is housekeeping; a failure never blocks the panel.
      }
    }
    const version = String(this.context.extension.packageJSON.version ?? '');
    const offerKey = updateOfferKey(version, RECORDER_REVISION);
    const status = this.current.status;
    if (status === 'needs-consent' && !this.context.globalState.get<boolean>(REVEALED_KEY)) {
      void this.context.globalState.update(REVEALED_KEY, true);
      reveal();
    } else if (status === 'outdated' && this.context.globalState.get<string>(UPDATE_OFFERED_KEY) !== offerKey) {
      void this.context.globalState.update(UPDATE_OFFERED_KEY, offerKey);
      reveal();
    }
  }
  refresh(): SetupState {
    return this.set(this.compute());
  }
  /** The setup card's Install or Update button. */
  install(): SetupState {
    const base = this.compute();
    if (base.status !== 'needs-consent' && base.status !== 'outdated') return this.set(base);
    const result = installHook({ recorderSource: this.recorderSource, node: this.nodeCheck() });
    if (!result.ok) {
      const detail = result.detail ? `${result.reason}: ${result.detail}` : result.reason;
      return this.set(result.reason === 'write-failed' ? { status: 'error', detail } : { status: 'node-missing', detail });
    }
    return this.refresh();
  }
  /** Deletes the hook file and the recorder copy; reports the kept data folder. */
  remove(): { state: SetupState; dataDir: string; removed: string[] } {
    const result = removeHook();
    return { state: this.refresh(), dataDir: result.dataDir, removed: result.removed };
  }
  private set(state: SetupState): SetupState {
    this.current = state;
    this.onChange(state);
    return state;
  }
  private nodeCheck(): NodeCheck {
    if (!this.node || !this.node.ok) this.node = checkNode();
    return this.node;
  }
  private compute(): SetupState {
    if (!vscode.workspace.isTrusted) return { status: 'untrusted' };
    try {
      const status = hookStatus(this.recorderSource);
      if (status === 'installed') return { status: 'installed', dataDir: bossPaths().dataDir };
      const node = this.nodeCheck();
      if (!node.ok) {
        const detail = node.reason === 'node-too-old' ? `Node.js ${node.version ?? ''} is older than 20.` : 'Node.js was not found on PATH.';
        return { status: 'node-missing', detail };
      }
      return status === 'outdated' ? { status: 'outdated', paths: installTargets() } : { status: 'needs-consent', paths: installTargets() };
    } catch (error) {
      return { status: 'error', detail: error instanceof Error ? error.message.slice(0, 400) : 'Setup check failed.' };
    }
  }
}
