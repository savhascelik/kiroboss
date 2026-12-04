import { DuelSim } from '@kiro-boss/game-engine';
import {
  DEFAULT_DUEL_WEAPON,
  GHOST_COLOR,
  GHOST_HANDLE,
  ghostWeapon,
  type ArenaErrorReason,
  type DuelInput,
  type DuelOpponent,
  type DuelResult,
  type DuelSide,
  type DuelSnapshot,
  type WeaponFamily,
} from '@kiro-boss/protocol';
import { memberOf, newId, newSeed, type Peer } from './peer.js';
import type { RoomHub } from './rooms.js';
/** Wire snapshots carry at most this many effects (the client guard's cap). */
const MAX_SNAPSHOT_FX = 32;
const LOOP_MS = 50;
/** Sim ticks per loop at speed 1: 3 ticks per 50 ms = 60 Hz. */
const TICKS_PER_LOOP = 3;
interface Invite {
  id: string;
  from: Peer;
  to: Peer;
  /** The challenger's weapon, chosen before the request. */
  weapon: WeaponFamily;
  timer: ReturnType<typeof setTimeout>;
}
/** A running duel. Side 1 is null for the Duel Champion Ghost. */
export interface DuelInfo {
  readonly id: string;
  readonly seed: number;
  readonly weapons: [WeaponFamily, WeaponFamily];
  readonly sides: [Peer, Peer | null];
}
interface LiveDuel extends DuelInfo {
  sim: DuelSim;
}
/** Spectator feed: the same snapshots the players get, and the result. */
export interface DuelEvents {
  frame(duelId: string, snapshot: DuelSnapshot): void;
  end(duel: DuelInfo, result: DuelResult): void;
}
export interface DuelHubOptions {
  /** Sim ticks multiplier (tests run duels fast). */
  speed: number;
  inviteSeconds: number;
  events?: DuelEvents;
}
type Outcome = ArenaErrorReason | null;
const busy = (peer: Peer) => peer.duelId !== null || peer.inviteId !== null;
/** Player and ghost duels. The server runs the authoritative DuelSim for each. */
export class DuelHub {
  private readonly invites = new Map<string, Invite>();
  private readonly duels = new Map<string, LiveDuel>();
  private loop: ReturnType<typeof setInterval> | null = null;
  private loopCount = 0;
  constructor(
    private readonly rooms: RoomHub,
    private readonly options: DuelHubOptions,
  ) {}
  request(peer: Peer, to: string, weapon: WeaponFamily = DEFAULT_DUEL_WEAPON): Outcome {
    if (!this.rooms.roomOf(peer)) return 'not-in-room';
    if (to === peer.id) return 'bad-message';
    const target = this.rooms.neighbour(peer, to);
    if (!target) return 'not-in-room';
    // A paired browser and the extension share one handle: that is the same player.
    if (target.handle !== null && target.handle === peer.handle) return 'bad-message';
    if (busy(peer) || busy(target)) return 'peer-busy';
    const id = newId('d');
    const timer = setTimeout(() => this.decline(id), this.options.inviteSeconds * 1000);
    timer.unref();
    this.invites.set(id, { id, from: peer, to: target, weapon, timer });
    peer.inviteId = id;
    target.inviteId = id;
    peer.send({ t: 'duel.sent', duelId: id, to: target.id });
    target.send({ t: 'duel.invite', duelId: id, from: memberOf(peer) });
    return null;
  }
  answer(peer: Peer, duelId: string, accept: boolean, weapon: WeaponFamily = DEFAULT_DUEL_WEAPON): Outcome {
    const invite = this.invites.get(duelId);
    if (!invite || invite.to !== peer) return 'duel-missing';
    if (!accept) {
      this.decline(duelId);
      return null;
    }
    this.dropInvite(invite);
    this.start(duelId, invite.from, invite.to, invite.weapon, weapon);
    return null;
  }
  /** Starts a duel against the Duel Champion Ghost at once. */
  bot(peer: Peer, weapon: WeaponFamily = DEFAULT_DUEL_WEAPON): Outcome {
    if (busy(peer)) return 'peer-busy';
    this.start(newId('d'), peer, null, weapon, null);
    return null;
  }
  input(peer: Peer, duelId: string, input: DuelInput): Outcome {
    const duel = this.duels.get(duelId);
    const side = duel ? this.sideOf(duel, peer) : null;
    if (!duel || side === null) return 'duel-missing';
    duel.sim.input(side, input);
    return null;
  }
  forfeit(peer: Peer, duelId: string): Outcome {
    const duel = this.duels.get(duelId);
    const side = duel ? this.sideOf(duel, peer) : null;
    if (!duel || side === null) return 'duel-missing';
    duel.sim.forfeit(side, 'forfeit');
    this.end(duel, duel.sim.result!);
    return null;
  }
  /** A socket closed: its invite is declined and its duel is lost by disconnect. */
  disconnect(peer: Peer): void {
    if (peer.inviteId) this.decline(peer.inviteId, peer);
    const duel = peer.duelId ? this.duels.get(peer.duelId) : undefined;
    const side = duel ? this.sideOf(duel, peer) : null;
    if (duel && side !== null) {
      duel.sim.forfeit(side, 'disconnect');
      this.end(duel, duel.sim.result!, peer);
    }
  }
  private sideOf(duel: LiveDuel, peer: Peer): DuelSide | null {
    if (duel.sides[0] === peer) return 0;
    if (duel.sides[1] === peer) return 1;
    return null;
  }
  private dropInvite(invite: Invite): void {
    clearTimeout(invite.timer);
    this.invites.delete(invite.id);
    invite.from.inviteId = null;
    invite.to.inviteId = null;
  }
  private decline(duelId: string, gone?: Peer): void {
    const invite = this.invites.get(duelId);
    if (!invite) return;
    this.dropInvite(invite);
    for (const p of [invite.from, invite.to]) if (p !== gone) p.send({ t: 'duel.declined', duelId });
  }
  /** Side 1 is the ghost when  is null; its weapon then comes from the seed. */
  private start(id: string, a: Peer, b: Peer | null, weaponA: WeaponFamily, weaponB: WeaponFamily | null): void {
    const seed = newSeed();
    const weapons: [WeaponFamily, WeaponFamily] = [weaponA, b ? (weaponB ?? DEFAULT_DUEL_WEAPON) : ghostWeapon(seed)];
    const sim = new DuelSim({ seed, ghost: b ? null : 1, weapons });
    const duel: LiveDuel = { id, seed, weapons, sim, sides: [a, b] };
    this.duels.set(id, duel);
    const opponentOf = (p: Peer | null): DuelOpponent =>
      p
        ? { kind: 'player', peerId: p.id, handle: p.handle ?? '', color: p.color }
        : { kind: 'ghost', handle: GHOST_HANDLE, color: GHOST_COLOR };
    a.duelId = id;
    a.send({ t: 'duel.start', duelId: id, seed, you: 0, opponent: opponentOf(b), weapons });
    this.rooms.changed(a);
    if (b) {
      b.duelId = id;
      b.send({ t: 'duel.start', duelId: id, seed, you: 1, opponent: opponentOf(a), weapons });
      this.rooms.changed(b);
    }
    this.ensureLoop();
  }
  private ensureLoop(): void {
    if (this.loop) return;
    this.loop = setInterval(() => this.step(), LOOP_MS);
    this.loop.unref();
  }
  private step(): void {
    this.loopCount += 1;
    const ticks = Math.max(1, Math.round(TICKS_PER_LOOP * this.options.speed));
    const sendState = this.loopCount % 2 === 0;
    for (const duel of [...this.duels.values()]) {
      for (let i = 0; i < ticks && !duel.sim.result; i++) duel.sim.tick();
      const result = duel.sim.result;
      if (sendState || result) this.broadcastState(duel);
      if (result) this.end(duel, result);
    }
    if (this.duels.size === 0 && this.loop) {
      clearInterval(this.loop);
      this.loop = null;
    }
  }
  private broadcastState(duel: LiveDuel): void {
    const snapshot = duel.sim.snapshot();
    snapshot.fx = snapshot.fx.slice(-MAX_SNAPSHOT_FX);
    for (const p of duel.sides) p?.send({ t: 'duel.state', duelId: duel.id, snapshot });
    this.options.events?.frame(duel.id, snapshot);
  }

  info(duelId: string): DuelInfo | null {
    return this.duels.get(duelId) ?? null;
  }
  private end(duel: LiveDuel, result: DuelResult, gone?: Peer): void {
    if (!this.duels.delete(duel.id)) return;
    this.options.events?.end(duel, result);
    for (const p of duel.sides) {
      if (!p) continue;
      p.duelId = null;
      if (p === gone) continue;
      p.send({ t: 'duel.end', duelId: duel.id, result });
      this.rooms.changed(p);
    }
  }
  close(): void {
    for (const invite of [...this.invites.values()]) this.dropInvite(invite);
    this.duels.clear();
    if (this.loop) clearInterval(this.loop);
    this.loop = null;
  }
}
