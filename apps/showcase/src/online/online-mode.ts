import { OnlineAdapter, type GameEngine, type OnlineNotice } from '@kiro-boss/game-engine';
import type { KiroEvent, ServerMessage, WeaponFamily } from '@kiro-boss/protocol';
import type { SoundBoard } from '@kiro-boss/renderer';
import type { DuelController } from '../duel-ui.js';
import type { WeaponPick } from '../weapon-pick.js';
import { ArenaLink, arenaUrl, type LinkStatus } from './arena-link.js';
import { OnlinePanel } from './online-panel.js';
export interface OnlineModeOptions {
  engine: GameEngine;
  duel: DuelController;
  /** Holds the panel (the dock) and the invite card (the stage). */
  parent: HTMLElement;
  cardParent: HTMLElement;
  params: URLSearchParams;
  sound: SoundBoard;
  /** The weapon choice shown before every duel. */
  pick: WeaponPick;
  /** Seed for the next local ghost duel. */
  ghostSeed(): number;
  /** Handle of a simulated `?peers` spirit, for the offline hint. */
  simHandle(peerId: string): string | null;
}
/**
 * Online play for the showcase: the arena link, the adapter that turns room
 * members into spirits, the panel, and duel start/state/end routing. This
 * preview never submits a score: its Code comes from a simulated stream.
 */
export class OnlineMode {
  readonly panel: OnlinePanel;
  private readonly adapter: OnlineAdapter;
  private readonly link: ArenaLink;
  constructor(private readonly o: OnlineModeOptions) {
    this.adapter = new OnlineAdapter(o.engine);
    this.link = new ArenaLink(arenaUrl(o.params), {
      onMessage: (message) => this.receive(message),
      onStatus: (status) => this.status(status),
    });
    this.panel = new OnlinePanel(o.parent, o.cardParent, {
      signIn: (handle, color) => this.link.signIn(handle, color),
      signOut: () => this.link.signOut(),
      requestDuel: (to) => this.request(to),
      ghostDuel: () => this.ghostDuel(),
      answer: (duelId, accept) => this.answer(duelId, accept),
      loadBoard: () => this.link.send({ t: 'board.get' }),
      pair: (pairCode, color) => this.link.pair(pairCode, color),
      setVisibility: (visibility) => this.link.send({ t: 'visibility.set', visibility }),
    });
  }
  /** Account and pairing answers go to the panel; everything else through the field adapter. */
  private receive(message: ServerMessage): void {
    if (message.t === 'account') return this.panel.setAccount(message.role, message.visibility);
    if (message.t === 'pair.ok') return this.panel.say(`Paired as @${message.handle}. Signing in…`);
    this.notice(this.adapter.receive(message));
  }
  get online(): boolean {
    return this.link.online;
  }
  noteLocalEvent(event: KiroEvent): void {
    this.adapter.noteLocalEvent(event, Date.now());
  }
  tick(nowMs: number): void {
    if (!this.link.online) return;
    for (const message of this.adapter.flush(nowMs)) this.link.send(message);
  }
  /** Weapon choice, then zero wait: a server ghost duel when online, otherwise a local one. */
  ghostDuel(): void {
    if (this.o.duel.active) return;
    this.panel.toggle(false);
    this.o.pick.show('Duel the Ghost', (weapon) => this.startGhost(weapon));
  }
  /** Starts a ghost duel with `weapon` right away (`?duel=ghost` uses the preselected one). */
  startGhost(weapon: WeaponFamily): void {
    if (this.o.duel.active) return;
    if (this.link.online) this.link.send({ t: 'duel.bot', weapon });
    else this.o.duel.startGhost(this.o.ghostSeed(), weapon);
  }
  forfeit(duelId: string): void {
    if (!this.link.send({ t: 'duel.forfeit', duelId })) this.o.duel.drop();
  }
  /** A click on another player's spirit on the field. */
  clickSpirit(peerId: string): void {
    const member = this.adapter.members.find((m) => m.peerId === peerId);
    if (member && member.handle === this.adapter.handle) {
      this.panel.toggle(true);
      this.panel.say('That spirit is you, playing from Kiro. Duel someone else or the Ghost.');
      return;
    }
    if (this.link.online && member) return this.request(peerId);
    const handle = member?.handle ?? this.o.simHandle(peerId);
    this.panel.toggle(true);
    this.panel.say(handle ? `Sign in to duel @${handle}, or duel the Ghost right now.` : 'Sign in to duel other developers.');
  }
  private request(to: string): void {
    if (this.o.duel.active) return;
    this.o.pick.show('Choose your weapon', (weapon) => {
      if (!this.link.send({ t: 'duel.request', to, weapon })) this.panel.say('Sign in first to send a duel request.');
    });
  }
  /** Accepting asks for the weapon first; backing out of the choice declines. */
  private answer(duelId: string, accept: boolean): void {
    if (!accept) {
      this.link.send({ t: 'duel.answer', duelId, accept: false });
      return;
    }
    this.o.pick.show('Choose your weapon', (weapon) => this.link.send({ t: 'duel.answer', duelId, accept: true, weapon }), () => this.answer(duelId, false));
  }
  private status(status: LinkStatus): void {
    this.panel.setStatus(status);
    if (status.status === 'online') return;
    this.adapter.reset();
    this.panel.setMembers([], null);
    this.panel.hideInvite();
    this.o.duel.drop(true);
  }
  private notice(n: OnlineNotice | null): void {
    if (!n) return;
    const { duel, sound } = this.o;
    switch (n.kind) {
      case 'members':
        return this.panel.setMembers(this.adapter.members, this.adapter.selfPeerId, this.adapter.handle);
      case 'invite':
        if (duel.active) return;
        sound.cue('invite');
        return this.panel.showInvite(n.duelId, n.from);
      case 'sent': {
        const handle = this.adapter.members.find((m) => m.peerId === n.to)?.handle;
        return this.panel.say(`Duel request sent${handle ? ` to @${handle}` : ''}. Waiting for an answer.`);
      }
      case 'declined':
        return this.panel.say('The duel was declined.');
      case 'duelStart':
        this.panel.hideInvite();
        this.panel.toggle(false);
        return duel.startRemote(n.start, (duelId, input) => this.link.send({ t: 'duel.input', duelId, input }));
      case 'duelState':
        return duel.snapshot(n.duelId, n.snapshot);
      case 'duelEnd':
        return duel.finish(n.duelId, n.result);
      case 'board':
        return this.panel.setBoard(n.entries, n.you);
      case 'error':
        return this.panel.say(`Arena: ${n.reason.replace(/-/g, ' ')}.`);
      case 'welcome':
        return;
    }
  }
}
