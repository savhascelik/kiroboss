import {
  BOARD_SCOPES,
  BOARD_SIZE,
  coarseTime,
  GHOST_COLOR,
  GHOST_HANDLE,
  ONLINE_LIST_MAX,
  type BoardScope,
  type OnlinePlayer,
  type PublicBoard,
  type PublicProfile,
  type ScopeStats,
  type WatchSide,
} from '@kiro-boss/protocol';
import type { BanList } from './bans.js';
import { utcDay } from './board-rank.js';
import type { DuelHub } from './duels.js';
import type { HandleRegistry } from './handle-registry.js';
import type { Leaderboard } from './leaderboard.js';
import type { Peer } from './peer.js';
import type { Presence } from './presence.js';
import type { Profiles } from './profiles.js';
import type { DuelView, LobbyView, PlayerView, WatchSource } from './watch-hub.js';

const DAY_MS = 24 * 3600_000;

export interface PublicViewDeps {
  presence: Presence;
  profiles: Profiles;
  bans: BanList;
  board: Leaderboard;
  duels: () => DuelHub;
  handles: HandleRegistry;
  now: () => number;
}

/**
 * Everything the public sees: the online list, spectator streams, boards and
 * profiles. A handle is listed only when it is public and not banned; hidden
 * and banned handles are left out of every one of these, and their duels
 * cannot be watched.
 */
export class PublicView implements WatchSource {
  private rankCache: { rev: number; ranks: Map<string, number> } | null = null;
  constructor(private readonly deps: PublicViewDeps) {}

  readonly listed = (handle: string): boolean => {
    const { bans, handles, profiles } = this.deps;
    return profiles.visibility(handle) === 'public' && !bans.isBanned(handle, handles.ownerKey(handle));
  };

  private seasonRanks(): Map<string, number> {
    const { board } = this.deps;
    if (this.rankCache?.rev !== board.rev) this.rankCache = { rev: board.rev, ranks: board.ranks('season', this.listed) };
    return this.rankCache.ranks;
  }

  private side(peer: Peer | null): WatchSide | null {
    if (!peer) return { handle: GHOST_HANDLE, color: GHOST_COLOR };
    return peer.handle && this.listed(peer.handle) ? { handle: peer.handle, color: peer.color } : null;
  }

  duel(duelId: string): DuelView | null {
    const info = this.deps.duels().info(duelId);
    if (!info) return null;
    const a = this.side(info.sides[0]);
    const b = this.side(info.sides[1]);
    return a && b ? { seed: info.seed, weapons: info.weapons, sides: [a, b] } : null;
  }

  player(handle: string): PlayerView | null {
    const { presence } = this.deps;
    const state = presence.state(handle);
    const seed = presence.seed(handle);
    const color = presence.color(handle);
    if (!state || seed === null || !color || !this.listed(handle)) return null;
    return { color, seed, state, rank: this.seasonRanks().get(handle) ?? null };
  }

  lobby(): LobbyView {
    const { presence, board } = this.deps;
    const online: OnlinePlayer[] = [];
    for (const handle of presence.handles()) {
      const view = this.player(handle);
      if (!view) continue;
      const duelId = presence.duelOf(handle);
      online.push({ handle, color: view.color, state: view.state, rank: view.rank, duelId: duelId && this.duel(duelId) ? duelId : null });
    }
    online.sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || (a.handle < b.handle ? -1 : 1));
    return { online: online.slice(0, ONLINE_LIST_MAX), total: online.length, boardRev: board.rev };
  }

  board(scope: BoardScope): PublicBoard {
    const { board, now } = this.deps;
    return {
      scope,
      season: board.seasonOf(scope),
      day: scope === 'today' ? utcDay(now()) : null,
      entries: board.top(BOARD_SIZE, scope, this.listed),
    };
  }

  private stats(handle: string, scope: BoardScope): ScopeStats {
    const entry = this.deps.board.entry(handle, scope, this.listed);
    const ranked = scope === 'season' ? this.seasonRanks().get(handle) : this.deps.board.ranks(scope, this.listed).get(handle);
    return { rank: ranked ?? null, points: entry?.points ?? 0, efficiency: entry?.efficiency ?? 0 };
  }

  /** A handle from before Phase B: no profile record yet, but a live owner key or board totals. */
  private known(handle: string): boolean {
    const { board, handles } = this.deps;
    return handles.ownerKey(handle) !== null || BOARD_SCOPES.some((scope) => board.entry(handle, scope) !== null);
  }

  /** The public profile, or null for unknown, hidden and banned handles alike. */
  profile(handle: string): PublicProfile | null {
    const { profiles, presence, handles } = this.deps;
    const record = profiles.get(handle);
    if (!this.listed(handle) || (!record && !this.known(handle))) return null;
    return {
      handle,
      color: presence.color(handle) ?? record?.color ?? 'amber',
      state: presence.state(handle) ?? 'offline',
      all: this.stats(handle, 'all'),
      season: this.stats(handle, 'season'),
      bosses: record ? record.roomBosses + record.localBosses : 0,
      duels: { won: record?.won ?? 0, lost: record?.lost ?? 0, drawn: record?.drawn ?? 0 },
      since: coarseTime(record?.firstSeen ?? handles.since(handle), DAY_MS),
    };
  }
}
