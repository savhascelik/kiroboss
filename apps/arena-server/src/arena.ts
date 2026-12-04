import { BOARD_SIZE, LEGACY_REASON, type ArenaErrorReason, type ClientMessage, type DuelResult } from '@kiro-boss/protocol';
import { AccountDesk } from './account-desk.js';
import { BanList } from './bans.js';
import { DuelHub, type DuelInfo } from './duels.js';
import { HandleRegistry } from './handle-registry.js';
import { Leaderboard } from './leaderboard.js';
import { PairingCodes } from './pairing.js';
import type { Peer } from './peer.js';
import { Presence } from './presence.js';
import { Profiles } from './profiles.js';
import { PublicView } from './public-view.js';
import type { IpLimits } from './rate-limit.js';
import { ReplayGuard } from './replay.js';
import { RoomHub } from './rooms.js';
import { WatchHub } from './watch-hub.js';

export interface ArenaOptions {
  dataDir?: string;
  /** Ban list file; default `<dataDir>/bans.json`. */
  bansFile?: string;
  ipLimits: IpLimits;
  duelSpeed: number;
  inviteSeconds: number;
  bossSeconds?: number;
  season?: number;
  seasonName?: string;
  /** Spectator flush period and activity delay (tests shorten them). */
  watchIntervalMs?: number;
  watchDelayMs?: number;
  now: () => number;
}

const MAINTENANCE_MS = 10_000;

/** Routes validated client messages to identity, rooms, duels, the leaderboard and the spectator streams. */
export class Arena {
  readonly board: Leaderboard;
  readonly view: PublicView;
  readonly hub: WatchHub;
  private readonly profiles: Profiles;
  private readonly bans: BanList;
  private readonly handles: HandleRegistry;
  private readonly presence = new Presence();
  private readonly rooms: RoomHub;
  private readonly duels: DuelHub;
  private readonly codes = new PairingCodes();
  private readonly replay: ReplayGuard;
  private readonly desk: AccountDesk;
  private readonly maintenance: ReturnType<typeof setInterval>;
  constructor(private readonly options: ArenaOptions) {
    const { dataDir, now } = options;
    this.profiles = new Profiles(dataDir);
    this.board = new Leaderboard(dataDir, { season: options.season, seasonName: options.seasonName, now });
    this.bans = new BanList(options.bansFile ?? (dataDir ? `${dataDir}/bans.json` : null));
    this.handles = new HandleRegistry(dataDir, (handle) => {
      this.board.forget(handle);
      this.profiles.forget(handle);
    });
    this.replay = new ReplayGuard(now);
    this.rooms = new RoomHub(options.bossSeconds, (cutters) => {
      for (const handle of new Set(cutters.map((p) => p.handle))) if (handle) this.profiles.roomBossCut(handle, now());
    });
    this.duels = new DuelHub(this.rooms, {
      speed: options.duelSpeed,
      inviteSeconds: options.inviteSeconds,
      events: { frame: (id, snapshot) => this.hub.duelFrame(id, snapshot), end: (duel, result) => this.duelEnded(duel, result) },
    });
    const { presence, profiles, bans, board, handles } = this;
    this.view = new PublicView({ presence, profiles, bans, board, handles, duels: () => this.duels, now });
    this.hub = new WatchHub(this.view, { now, intervalMs: options.watchIntervalMs, delayMs: options.watchDelayMs });
    this.desk = new AccountDesk({
      handles, bans, profiles, presence, now,
      replay: this.replay,
      codes: this.codes,
      ipLimits: options.ipLimits,
      // Auth and visibility can change who is listed, so ranks are recomputed too.
      changed: (handle) => {
        this.board.touch();
        this.changed(handle);
      },
    });
    this.maintenance = setInterval(() => this.maintain(), MAINTENANCE_MS);
    this.maintenance.unref();
  }

  private fail(peer: Peer, reason: ArenaErrorReason | null): void {
    if (reason) peer.send({ t: 'error', reason: peer.legacy ? (LEGACY_REASON[reason] ?? reason) : reason });
  }

  /** A handle's public state may have changed: the lobby and its player stream rebuild on the next flush. */
  private changed(handle: string): void {
    this.hub.lobbyChanged();
    this.hub.playerChanged(handle);
  }

  private hiddenPeer(p: Peer | null): boolean {
    return !!p?.handle && !this.view.listed(p.handle);
  }

  /** Spectators get the result; player-versus-player results count toward both profiles. */
  private duelEnded(duel: DuelInfo, result: DuelResult): void {
    const [a, b] = duel.sides;
    const { winner } = result;
    this.hub.duelEnd(duel.id, result);
    if (b?.handle && a.handle) {
      const now = this.options.now();
      this.profiles.duel(a.handle, winner === null ? 'drawn' : winner === 0 ? 'won' : 'lost', now);
      this.profiles.duel(b.handle, winner === null ? 'drawn' : winner === 1 ? 'won' : 'lost', now);
    }
    for (const p of duel.sides) if (p?.handle) this.changed(p.handle);
  }

  handle(peer: Peer, m: ClientMessage): void {
    if (m.t === 'ping') return peer.send({ t: 'pong' });
    // Only Phase B clients send these, so they understand the new error reasons.
    if (m.t.startsWith('pair.') || m.t === 'visibility.set') peer.legacy = false;
    if (m.t === 'auth') return this.fail(peer, this.desk.auth(peer, m));
    if (m.t === 'pair.claim') return this.fail(peer, this.desk.claim(peer, m));
    const handle = peer.handle;
    if (!handle) return this.fail(peer, 'not-authenticated');
    const { limits } = peer;
    switch (m.t) {
      case 'visibility.set': {
        const failed = this.desk.visibility(peer, m);
        // Hidden handles sit alone; going public seats them in a shared room again.
        if (!failed) for (const p of this.presence.peers(handle)) this.rooms.reseat(p, !this.view.listed(handle));
        return this.fail(peer, failed);
      }
      case 'pair.begin':
        return this.fail(peer, this.desk.begin(peer));
      case 'pair.grant':
        return this.fail(peer, this.desk.grant(peer, m));
      case 'pair.list':
        return this.fail(peer, this.desk.list(peer));
      case 'pair.revoke':
        return this.fail(peer, this.desk.revoke(peer, m));
      case 'room.join':
        return this.rooms.join(peer, !this.view.listed(handle));
      case 'room.leave':
        return this.rooms.leave(peer);
      case 'field.state':
        if (!this.rooms.state(peer, m.working, m.style)) return this.fail(peer, 'not-in-room');
        return this.changed(handle);
      case 'field.pulse':
        if (!limits.pulses.take()) return peer.rateLimited();
        if (!this.rooms.pulse(peer, m.category)) return this.fail(peer, 'not-in-room');
        if (this.view.listed(handle)) this.hub.pulse(handle, { category: m.category, test: m.test ?? null });
        return;
      case 'field.hit': {
        if (!limits.hits.take()) return peer.rateLimited();
        if (!this.rooms.roomOf(peer)) return this.fail(peer, 'not-in-room');
        const damage = limits.hitDamage.takeUpTo(m.damage);
        if (damage > 0) this.rooms.hit(peer, m.bossId, damage);
        return;
      }
      case 'duel.request':
        if (!limits.duelRequests.take()) return peer.rateLimited();
        // A hidden player is never a duel target; it sits in a private room, and this covers any race.
        if (this.hiddenPeer(this.rooms.neighbour(peer, m.to))) return this.fail(peer, 'not-in-room');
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
        // Scores come from real hook data, which only the extension (the owner key) has.
        if (peer.role !== 'owner') return this.fail(peer, 'not-allowed');
        if (!limits.scores.take()) return peer.rateLimited();
        const now = this.options.now();
        const entry = this.board.submit(handle, m.points, m.credits, now, this.view.listed);
        if (!entry) return this.fail(peer, 'score-rejected');
        if (m.bosses !== undefined) this.profiles.localBosses(handle, m.bosses, now);
        this.hub.lobbyChanged();
        return peer.send({ t: 'score.ok', entry });
      }
      case 'board.get': {
        const scope = m.scope ?? 'season';
        const entries = this.board.top(BOARD_SIZE, scope, this.view.listed);
        const you = this.board.entry(handle, scope, this.view.listed);
        if (!m.scope) return peer.send({ t: 'board', entries, you });
        return peer.send({ t: 'board.scope', scope, season: this.board.seasonOf(scope), entries, you });
      }
    }
  }

  /** A socket closed: forfeit its duel, decline its invite and free its seat. */
  disconnect(peer: Peer): void {
    this.duels.disconnect(peer);
    this.rooms.leave(peer);
    this.presence.remove(peer);
    if (peer.handle) this.changed(peer.handle);
  }

  /** Re-reads the ban list (closing banned sockets) and drops expired codes and nonces. */
  maintain(): void {
    const now = this.options.now();
    this.codes.sweep(now);
    this.replay.sweep();
    if (!this.bans.refresh()) return;
    for (const handle of this.presence.handles()) {
      for (const p of this.presence.peers(handle)) {
        if (!this.bans.isBanned(handle, p.publicKey) && !this.bans.isBanned(null, this.handles.ownerKey(handle))) continue;
        this.fail(p, 'banned');
        p.close(4003, 'banned');
      }
    }
    this.board.touch();
    this.hub.lobbyChanged();
  }

  backup(now = this.options.now()): void {
    this.handles.backup(now);
    this.board.backup(now);
    this.profiles.backup(now);
  }

  close(): void {
    clearInterval(this.maintenance);
    this.duels.close();
    this.rooms.close();
    this.hub.close();
    this.handles.flush();
    this.board.flush();
    this.profiles.flush();
  }
}
