import { createGhostDuel, createRemoteDuel, type DuelSession, type ReplayPlayer, type World } from '@kiro-boss/game-engine';
import { DUEL_RULES, type DuelInput, type DuelResult, type DuelSnapshot, type DuelStartMessage, type WeaponFamily } from '@kiro-boss/protocol';
import type { SoundBoard } from '@kiro-boss/renderer';
import type { DuelHudView } from './duel-hud.js';
import { send } from './host-link.js';
/**
 * Owns the current duel. Offline it runs the Ghost duel locally with zero wait;
 * online the server runs it and this mirrors snapshots and sends inputs. A
 * knockout first plays a slow-motion replay of the final blow, then the result.
 */
export class DuelControl {
  private session: DuelSession | null = null;
  private remote = false;
  private replay: ReplayPlayer | null = null;
  private phase: 'live' | 'replay' | 'result' = 'live';
  private resultFor = 0;
  constructor(private readonly view: DuelHudView, private readonly sound: SoundBoard) {}
  get active(): DuelSession | null {
    return this.session;
  }
  /** What to draw: the knockout replay while it plays, else the duel. */
  get world(): World | null {
    return this.replay?.world ?? this.session?.world ?? null;
  }
  startGhost(seed: number, weapon: WeaponFamily): void {
    this.begin(createGhostDuel(seed, weapon), false);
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
  /** `scale` slows the local ghost duel and replays; a server duel runs on real time. */
  update(dt: number, scale: number): void {
    const s = this.session;
    if (!s) return;
    if (this.phase === 'replay') {
      this.replay?.advance(dt * scale);
      if (this.replay && !this.replay.done) return;
      this.replay = null;
      if (s.result) this.showResult(s, s.result);
      return;
    }
    s.advance(this.remote ? dt : dt * scale);
    this.view.update(s.hud, s.weapons);
    if (this.phase === 'result') {
      this.resultFor -= dt;
      if (this.resultFor <= 0) this.end();
      return;
    }
    const result = s.result;
    if (!result) return;
    this.replay = result.reason === 'knockout' ? s.knockoutReplay() : null;
    if (this.replay) this.phase = 'replay';
    else this.showResult(s, result);
  }
  private showResult(s: DuelSession, result: DuelResult): void {
    this.phase = 'result';
    this.resultFor = DUEL_RULES.resultSeconds;
    this.view.showResult(result, s.hud.you);
    this.sound.cue(result.winner === s.hud.you ? 'duelWin' : 'duelLose');
  }
  private begin(session: DuelSession, remote: boolean): void {
    this.session = session;
    this.remote = remote;
    this.replay = null;
    this.phase = 'live';
    this.view.hideInvite();
    this.view.show(true);
    this.view.update(session.hud, session.weapons);
    this.sound.cue('duelStart');
  }
  private end(): void {
    this.session = null;
    this.replay = null;
    this.remote = false;
    this.phase = 'live';
    this.view.show(false);
  }
}
