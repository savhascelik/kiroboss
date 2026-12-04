import { createGhostDuel, createRemoteDuel, type DuelSession, type World } from '@kiro-boss/game-engine';
import { DUEL_RULES, type DuelInput, type DuelResult, type DuelSnapshot, type DuelStartMessage } from '@kiro-boss/protocol';
import type { SoundBoard } from '@kiro-boss/renderer';
import { DuelHudView } from './duel-hud.js';
export interface DuelHooks {
  sound: SoundBoard;
  /** Online duels: tell the server this side leaves. */
  forfeit(duelId: string): void;
  onChange(active: boolean): void;
}
const LIMIT = DUEL_RULES.arenaRadius * 1.5;
/**
 * Switches the view between the field and a duel. A ghost duel runs locally with
 * zero wait; a remote duel mirrors the server. The field keeps running underneath.
 */
export class DuelController {
  private session: DuelSession | null = null;
  private remote = false;
  private resultLeft = 0;
  private shown: DuelResult | null = null;
  private readonly hud: DuelHudView;
  constructor(parent: HTMLElement, private readonly hooks: DuelHooks) {
    this.hud = new DuelHudView(parent, () => this.leave());
  }
  get active(): boolean {
    return this.session !== null;
  }
  get world(): World | null {
    return this.session?.world ?? null;
  }
  get duelId(): string | null {
    return this.session?.duelId ?? null;
  }
  startGhost(seed: number): void {
    this.begin(createGhostDuel(seed), false);
  }
  startRemote(start: DuelStartMessage, send: (duelId: string, input: DuelInput) => void): void {
    this.begin(createRemoteDuel(start, (input) => send(start.duelId, input)), true);
  }
  private begin(session: DuelSession, remote: boolean): void {
    this.session = session;
    this.remote = remote;
    this.shown = null;
    this.resultLeft = 0;
    this.hud.open(session.hud);
    this.hud.update(session.hud);
    this.hooks.sound.cue('duelStart');
    this.hooks.onChange(true);
  }
  snapshot(duelId: string, snapshot: DuelSnapshot): void {
    if (this.session?.duelId === duelId) this.session.applySnapshot(snapshot);
  }
  finish(duelId: string, result: DuelResult): void {
    if (this.session?.duelId === duelId) this.session.finish(result);
  }
  aim(x: number, z: number): void {
    if (!this.session || this.session.result) return;
    this.session.input({ kind: 'aim', x: Math.max(-LIMIT, Math.min(LIMIT, x)), z: Math.max(-LIMIT, Math.min(LIMIT, z)) });
  }
  frost(): void {
    if (this.session && !this.session.result) this.session.input({ kind: 'frost' });
  }
  /** Leave button and Escape: forfeit online, simply end a local duel. */
  leave(): void {
    const session = this.session;
    if (!session) return;
    if (this.remote && !session.result) {
      this.hooks.forfeit(session.duelId);
      return;
    }
    this.end();
  }
  /** Ends the duel view now (lost connection, or a forfeit that could not be sent). */
  drop(remoteOnly = false): void {
    if (this.session && (!remoteOnly || this.remote)) this.end();
  }
  private end(): void {
    this.session = null;
    this.hud.close();
    this.hooks.onChange(false);
  }
  update(dt: number): void {
    const session = this.session;
    if (!session) return;
    session.advance(dt);
    this.hud.update(session.hud);
    const result = session.result;
    if (result && this.shown !== result) {
      this.shown = result;
      this.resultLeft = DUEL_RULES.resultSeconds;
      const outcome = this.hud.showResult(result, session.hud);
      this.hooks.sound.cue(outcome === 'lose' ? 'duelLose' : 'duelWin');
    }
    if (this.shown) {
      this.resultLeft -= dt;
      if (this.resultLeft <= 0) this.end();
    }
  }
}
