import type { World } from '@kiro-boss/game-engine';
import { watchKey, type OnlinePlayer, type WatchServerMessage } from '@kiro-boss/protocol';
import { BoardSheet } from './board-sheet.js';
import { DuelWatch } from './duel-watch.js';
import { LobbyView } from './lobby-view.js';
import { ProfileView } from './profile-view.js';
import { SiteApi, type SiteEndpoints } from './site-api.js';
import { parseRoute, routeHash, type SiteRoute } from './site-route.js';
import { SpectatorField } from './spectate-field.js';
import { WatchBar } from './watch-bar.js';
import { WatchLink } from './watch-link.js';

/**
 * The visitor pages around the demo field: "Online now", spectating a player
 * or a live duel, the leaderboard and profiles. Everything here is read-only:
 * the spectator channel and the public API, never the player channel.
 */
export class SiteMode {
  private readonly api: SiteApi;
  private readonly link: WatchLink;
  private readonly lobby: LobbyView;
  private readonly bar: WatchBar;
  private readonly board: BoardSheet;
  private readonly profile: ProfileView;
  private route: SiteRoute = { page: 'demo' };
  private stream: string | null = null;
  private field: SpectatorField | null = null;
  private duel: DuelWatch | null = null;
  private boardRev = -1;
  private profileFor: string | null = null;
  constructor(private readonly stage: HTMLElement, endpoints: SiteEndpoints) {
    this.api = new SiteApi(endpoints.http);
    this.lobby = new LobbyView(stage, { watch: (p) => this.watchPlayer(p), board: () => this.go({ page: 'board', scope: this.board.current }) });
    this.bar = new WatchBar(stage, { back: () => this.go({ page: 'demo' }), profile: (handle) => this.go({ page: 'profile', handle }) });
    this.board = new BoardSheet(stage, {
      load: (scope) => void this.api.board(scope).then((b) => this.board.show(b)),
      profile: (handle) => this.go({ page: 'profile', handle }),
      close: () => this.go({ page: 'demo' }),
    });
    this.profile = new ProfileView(stage, {
      watch: (handle) => this.go({ page: 'watch', handle }),
      board: () => this.go({ page: 'board', scope: this.board.current }),
      close: () => this.go({ page: 'demo' }),
      report: (handle, reason) => this.api.report(handle, reason),
    });
    this.link = new WatchLink(endpoints.watch, {
      onPacket: (p) => this.packet(p),
      onStatus: (s) => this.lobby.setAvailable(s === 'open'),
    });
    void this.api.seasons().then((s) => s && this.board.seasons(s));
    this.link.sub(watchKey.lobby);
    this.link.start();
    addEventListener('hashchange', () => this.apply(parseRoute(location.hash)));
    addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.route.page !== 'demo') this.go({ page: 'demo' });
    });
    this.apply(parseRoute(location.hash));
  }
  /** The world to draw instead of the demo while spectating; null on the demo. */
  get world(): World | null {
    return this.duel?.world ?? this.field?.world ?? null;
  }
  get spectating(): boolean {
    return this.route.page === 'watch' || this.route.page === 'duel';
  }
  update(dt: number): void {
    if (this.duel) {
      this.duel.update(dt);
      this.bar.duelView(this.duel);
    } else if (this.field) {
      this.field.update(dt);
      this.bar.player(this.field);
    }
  }
  /** Opens the leaderboard page (the footer's Leaderboard link). */
  openBoard(): void {
    this.go({ page: 'board', scope: this.board.current });
  }
  private go(route: SiteRoute): void {
    const hash = routeHash(route);
    if (hash === '') {
      if (location.hash) history.pushState(null, '', location.pathname + location.search);
      return this.apply(route);
    }
    if (location.hash === hash) return this.apply(route);
    // The hashchange listener applies it, so Back and Forward work the same way.
    location.hash = hash;
  }
  private watchPlayer(p: OnlinePlayer): void {
    this.go(p.state === 'duel' && p.duelId ? { page: 'duel', duelId: p.duelId } : { page: 'watch', handle: p.handle });
  }
  private apply(route: SiteRoute): void {
    this.route = route;
    const want = route.page === 'watch' ? watchKey.player(route.handle) : route.page === 'duel' ? watchKey.duel(route.duelId) : null;
    if (want !== this.stream) this.follow(want);
    this.stage.classList.toggle('is-spectating', this.spectating);
    if (route.page === 'board') this.board.open(route.scope);
    else this.board.close();
    if (route.page === 'profile') this.openProfile(route.handle);
    else {
      this.profileFor = null;
      this.profile.close();
    }
  }
  private follow(key: string | null): void {
    if (this.stream) this.link.unsub(this.stream);
    this.stream = key;
    this.field = null;
    this.duel = null;
    if (!key) return this.bar.hide();
    this.bar.note('Connecting…');
    if (!this.link.sub(key)) this.bar.note('This stream cannot be opened right now.');
  }
  private openProfile(handle: string): void {
    this.profileFor = handle;
    this.profile.loading(handle);
    void this.api.profile(handle).then((p) => {
      if (this.profileFor !== handle) return;
      if (p) this.profile.show(p);
      else this.profile.missing(handle);
    });
  }
  private packet(p: WatchServerMessage): void {
    switch (p.t) {
      case 'watch.lobby':
        this.lobby.show(p.online, p.total);
        if (p.boardRev !== this.boardRev) {
          const first = this.boardRev < 0;
          this.boardRev = p.boardRev;
          if (!first && !this.board.root.hidden) this.board.select(this.board.current);
        }
        return;
      case 'watch.player':
        if (p.key !== this.stream) return;
        if (this.field) this.field.apply(p);
        else this.field = new SpectatorField(p);
        return;
      case 'watch.duel':
        if (p.key !== this.stream) return;
        if (this.duel) this.duel.apply(p);
        else this.duel = new DuelWatch(p);
        return;
      case 'watch.gone':
        if (p.key !== this.stream) return;
        // An ended duel keeps its last frame and result on screen; anything else explains itself.
        if (p.reason === 'ended' && this.duel) return;
        this.field = null;
        this.duel = null;
        this.bar.note(p.reason === 'ended' ? 'This stream has ended.' : 'Not available: the player is offline or appears offline.');
        return;
    }
  }
}
