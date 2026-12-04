import { createGhostDuel, createRemoteDuel, type DuelSession, type ReplayPlayer, type World } from '@kiro-boss/game-engine';
import { DUEL_RULES, type DuelInput, type DuelResult, type DuelSnapshot, type DuelStartMessage, type WeaponFamily } from '@kiro-boss/protocol';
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
 * A knockout first plays a slow-motion replay of the final blow, then the result.
 */
export class DuelController {
  private session: DuelSession | null = null;
  private remote = false;
  private replay: ReplayPlayer | null = null;
  private resultLeft = 0;
  private shown: DuelResult | null = null;
  private readonly hud: DuelHudView;
  constructor(parent: HTMLElement, private readonly hooks: DuelHooks) {
    this.hud = new DuelHudView(parent, () => this.leave());
  }
  get active(): boolean {
    return this.session !== null;
  }
  /** What to draw: the knockout replay while it plays, else the duel. */
  get world(): World | null {
    return this.replay?.world ?? this.session?.world ?? null;
  }
  get duelId(): string | null {
    return this.session?.duelId ?? null;
  }
  startGhost(seed: number, weapon: WeaponFamily): void {
    this.begin(createGhostDuel(seed, weapon), false);
  }
  startRemote(start: DuelStartMessage, send: (duelId: string, input: DuelInput) => void): void {
    this.begin(createRemoteDuel(start, (input) => send(start.duelId, input)), true);
  }
  private begin(session: DuelSession, remote: boolean): void {
    this.session = session;
    this.remote = remote;
    this.replay = null;
    this.shown = null;
    this.resultLeft = 0;
    this.hud.open(session.hud, session.weapons);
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
  /** Dodge toward (x, z), or away from the opponent when it is there. */
  dodge(x: number, z: number): void {
    if (!this.session || this.session.result) return;
    this.session.input({ kind: 'dodge', x: Math.max(-LIMIT, Math.min(LIMIT, x)), z: Math.max(-LIMIT, Math.min(LIMIT, z)) });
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
    this.replay = null;
    this.hud.close();
    this.hooks.onChange(false);
  }
  /** `scale` slows the local ghost duel and replays; a server duel runs on real time. */
  update(dt: number, scale = 1): void {
    const session = this.session;
    if (!session) return;
    if (this.replay) {
      this.replay.advance(dt * scale);
      if (!this.replay.done) return;
      this.replay = null;
      if (session.result) this.showResult(session, session.result);
      return;
    }
    session.advance(this.remote ? dt : dt * scale);
    this.hud.update(session.hud);
    const result = session.result;
    if (result && this.shown !== result) {
      this.shown = result;
      this.replay = result.reason === 'knockout' ? session.knockoutReplay() : null;
      if (this.replay) return;
      this.showResult(session, result);
    }
    if (this.shown && !this.replay) {
      this.resultLeft -= dt;
      if (this.resultLeft <= 0) this.end();
    }
  }
  private showResult(session: DuelSession, result: DuelResult): void {
    this.resultLeft = DUEL_RULES.resultSeconds;
    const outcome = this.hud.showResult(result, session.hud);
    this.hooks.sound.cue(outcome === 'lose' ? 'duelLose' : 'duelWin');
  }
}
