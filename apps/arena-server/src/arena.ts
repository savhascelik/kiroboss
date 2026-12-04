import type { ArenaErrorReason, ClientMessage } from '@kiro-boss/protocol';
import { HandleRegistry, verifyAuthSignature } from './auth.js';
import { DuelHub } from './duels.js';
import { Leaderboard } from './leaderboard.js';
import type { Peer } from './peer.js';
import type { IpLimits } from './rate-limit.js';
import { RoomHub } from './rooms.js';
export interface ArenaOptions {
  dataDir?: string;
  ipLimits: IpLimits;
  duelSpeed: number;
  inviteSeconds: number;
  bossSeconds?: number;
  now: () => number;
}
type AuthMessage = Extract<ClientMessage, { t: 'auth' }>;
/** Routes validated client messages to identity, rooms, duels and the leaderboard. */
export class Arena {
  private readonly handles: HandleRegistry;
  private readonly rooms: RoomHub;
  private readonly duels: DuelHub;
  readonly board: Leaderboard;
  constructor(private readonly options: ArenaOptions) {
    this.handles = new HandleRegistry(options.dataDir);
    this.board = new Leaderboard(options.dataDir);
    this.rooms = new RoomHub(options.bossSeconds);
    this.duels = new DuelHub(this.rooms, { speed: options.duelSpeed, inviteSeconds: options.inviteSeconds });
  }
  private fail(peer: Peer, reason: ArenaErrorReason | null): void {
    if (reason) peer.send({ t: 'error', reason });
  }
  private auth(peer: Peer, m: AuthMessage): void {
    if (peer.handle) return this.fail(peer, 'bad-message');
    if (!this.options.ipLimits.allowAuth(peer.ip)) return peer.rateLimited();
    if (!verifyAuthSignature(peer.nonce, m.handle, m.publicKey, m.signature)) return this.fail(peer, 'auth-failed');
    if (this.handles.claim(m.handle, m.publicKey) !== 'ok') return this.fail(peer, 'handle-taken');
    peer.handle = m.handle;
    peer.color = m.color;
    peer.send({ t: 'welcome', peerId: peer.id, handle: m.handle, color: m.color });
  }
  handle(peer: Peer, m: ClientMessage): void {
    if (m.t === 'ping') return peer.send({ t: 'pong' });
    if (m.t === 'auth') return this.auth(peer, m);
    const handle = peer.handle;
    if (!handle) return this.fail(peer, 'not-authenticated');
    const { limits } = peer;
    switch (m.t) {
      case 'room.join':
        return this.rooms.join(peer);
      case 'room.leave':
        return this.rooms.leave(peer);
      case 'field.state':
        return this.fail(peer, this.rooms.state(peer, m.working, m.style) ? null : 'not-in-room');
      case 'field.pulse':
        if (!limits.pulses.take()) return peer.rateLimited();
        return this.fail(peer, this.rooms.pulse(peer, m.category) ? null : 'not-in-room');
      case 'field.hit': {
        if (!limits.hits.take()) return peer.rateLimited();
        if (!this.rooms.roomOf(peer)) return this.fail(peer, 'not-in-room');
        const damage = limits.hitDamage.takeUpTo(m.damage);
        if (damage > 0) this.rooms.hit(peer, m.bossId, damage);
        return;
      }
      case 'duel.request':
        if (!limits.duelRequests.take()) return peer.rateLimited();
        return this.fail(peer, this.duels.request(peer, m.to, m.weapon));
      case 'duel.answer':
        return this.fail(peer, this.duels.answer(peer, m.duelId, m.accept, m.weapon));
      case 'duel.bot':
        return this.fail(peer, this.duels.bot(peer, m.weapon));
      case 'duel.input':
        return this.fail(peer, this.duels.input(peer, m.duelId, m.input));
      case 'duel.forfeit':
        return this.fail(peer, this.duels.forfeit(peer, m.duelId));
      case 'score.submit': {
        if (!limits.scores.take()) return peer.rateLimited();
        const entry = this.board.submit(handle, m.points, m.credits, this.options.now());
        return entry ? peer.send({ t: 'score.ok', entry }) : this.fail(peer, 'score-rejected');
      }
      case 'board.get':
        return peer.send({ t: 'board', entries: this.board.top(), you: this.board.entry(handle) });
    }
  }
  /** A socket closed: forfeit its duel, decline its invite and free its seat. */
  disconnect(peer: Peer): void {
    this.duels.disconnect(peer);
    this.rooms.leave(peer);
  }
  close(): void {
    this.duels.close();
    this.rooms.close();
    this.handles.flush();
    this.board.flush();
  }
}
