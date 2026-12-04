import { createGhostDuel, createRemoteDuel, type DuelSession } from '@kiro-boss/game-engine';
import { DUEL_RULES, type DuelInput, type DuelResult, type DuelSnapshot, type DuelStartMessage } from '@kiro-boss/protocol';
import type { SoundBoard } from '@kiro-boss/renderer';
import type { DuelHudView } from './duel-hud.js';
import { send } from './host-link.js';
/**
 * Owns the current duel. Offline it runs the Ghost duel locally with zero wait;
 * online the server runs it and this mirrors snapshots and sends inputs.
 */
export class DuelControl {
  private session: DuelSession | null = null;
  private remote = false;
  private resultFor = 0;
  private resultShown = false;
  constructor(private readonly view: DuelHudView, private readonly sound: SoundBoard) {}
  get active(): DuelSession | null {
    return this.session;
  }
  startGhost(seed: number): void {
    this.begin(createGhostDuel(seed), false);
  }
  startRemote(start: DuelStartMessage): void {
    const duelId = start.duelId;
    const forward = (input: DuelInput) => send({ type: 'arenaSend', message: { t: 'duel.input', duelId, input } });
    this.begin(createRemoteDuel(start, forward), true);
  }
  snapshot(duelId: string, snapshot: DuelSnapshot): void {
    if (this.session?.duelId === duelId) this.session.applySnapshot(snapshot);
  }
  finish(duelId: string, result: DuelResult): void {
    if (this.session?.duelId === duelId) this.session.finish(result);
  }
  input(input: DuelInput): void {
    if (this.session && !this.session.result) this.session.input(input);
  }
  /** Leave button: forfeit a server duel, or just close a local one. */
  leave(): void {
    const s = this.session;
    if (!s) return;
    if (this.remote && !s.result) send({ type: 'arenaSend', message: { t: 'duel.forfeit', duelId: s.duelId } });
    this.end();
  }
  /** The network went away: a server duel cannot continue. */
  dropRemote(): void {
    if (this.remote) this.end();
  }
  update(dt: number): void {
    const s = this.session;
    if (!s) return;
    s.advance(dt);
    this.view.update(s.hud);
    const result = s.result;
    if (!result) return;
    if (!this.resultShown) {
      this.resultShown = true;
      this.resultFor = DUEL_RULES.resultSeconds;
      this.view.showResult(result, s.hud.you);
      this.sound.cue(result.winner === s.hud.you ? 'duelWin' : 'duelLose');
    }
    this.resultFor -= dt;
    if (this.resultFor <= 0) this.end();
  }
  private begin(session: DuelSession, remote: boolean): void {
    this.session = session;
    this.remote = remote;
    this.resultShown = false;
    this.view.hideInvite();
    this.view.show(true);
    this.view.update(session.hud);
    this.sound.cue('duelStart');
  }
  private end(): void {
    this.session = null;
    this.remote = false;
    this.view.show(false);
  }
}
