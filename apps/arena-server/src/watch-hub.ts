import {
  PUBLIC_ACTIVITY_DELAY_MS,
  WATCH_HZ,
  WATCH_MAX_FRAMES,
  WATCH_MAX_PULSES,
  watchKey,
  type DuelResult,
  type DuelSnapshot,
  type OnlineColor,
  type OnlinePlayer,
  type PlayerState,
  type WatchPulse,
  type WatchServerMessage,
  type WatchSide,
  type WeaponFamily,
} from '@kiro-boss/protocol';

/** A spectator socket. */
export interface Viewer {
  readonly subs: Set<string>;
  sendRaw(raw: string): void;
}
export interface LobbyView {
  online: OnlinePlayer[];
  total: number;
  boardRev: number;
}
export interface PlayerView {
  color: OnlineColor;
  seed: number;
  state: PlayerState;
  rank: number | null;
}
export interface DuelView {
  seed: number;
  weapons: [WeaponFamily, WeaponFamily];
  sides: [WatchSide, WatchSide];
}
/** What spectators may see. Returns null for anything offline, hidden or banned. */
export interface WatchSource {
  lobby(): LobbyView;
  player(handle: string): PlayerView | null;
  duel(duelId: string): DuelView | null;
}
interface Stream {
  readonly key: string;
  readonly viewers: Set<Viewer>;
  dirty: boolean;
  /** The packet a new viewer gets at once; rebuilt only after a change. */
  base: string | null;
  pulses: Array<{ at: number; pulse: WatchPulse }>;
  frames: DuelSnapshot[];
  latest: DuelSnapshot | null;
  duel: DuelView | null;
  result: DuelResult | null;
}
export interface WatchHubOptions {
  now: () => number;
  delayMs?: number;
  /** Flush period; 0 disables the timer (tests call `flush`). Default 1000 / WATCH_HZ. */
  intervalMs?: number;
}
/** Pending pulses kept per watched player beyond what one packet carries. */
const MAX_QUEUED_PULSES = 64;

/**
 * Spectator streams. Producers only buffer for streams somebody watches. Every
 * flush (WATCH_HZ a second) builds at most one packet per stream, serializes
 * it once and sends the same text to every viewer, so the work per stream does
 * not grow with the number of viewers.
 */
export class WatchHub {
  private readonly streams = new Map<string, Stream>();
  private readonly timer: ReturnType<typeof setInterval> | null;
  private readonly delayMs: number;
  /** Packets serialized so far (tests compare it across viewer counts). */
  packets = 0;
  constructor(
    private readonly source: WatchSource,
    private readonly options: WatchHubOptions,
  ) {
    this.delayMs = options.delayMs ?? PUBLIC_ACTIVITY_DELAY_MS;
    const interval = options.intervalMs ?? 1000 / WATCH_HZ;
    this.timer = interval > 0 ? setInterval(() => this.flush(), interval) : null;
    this.timer?.unref();
  }

  private raw(message: WatchServerMessage): string {
    this.packets += 1;
    return JSON.stringify(message);
  }

  private playerPacket(key: string, handle: string, view: PlayerView, events: WatchPulse[]): string {
    return this.raw({ t: 'watch.player', key, handle, ...view, events });
  }

  private duelPacket(stream: Stream, duelId: string, frames: DuelSnapshot[]): string {
    const d = stream.duel!;
    return this.raw({ t: 'watch.duel', key: stream.key, duelId, seed: d.seed, weapons: d.weapons, sides: d.sides, frames, result: stream.result });
  }

  /** Adds a viewer to a stream and sends it the current packet. False when the stream is not available. */
  subscribe(viewer: Viewer, key: string): boolean {
    let stream = this.streams.get(key);
    if (!stream) {
      const duel = key.startsWith('duel:') ? this.source.duel(key.slice(5)) : null;
      if (key.startsWith('duel:') && !duel) return false;
      if (key.startsWith('player:') && !this.source.player(key.slice(7))) return false;
      stream = { key, viewers: new Set(), dirty: false, base: null, pulses: [], frames: [], latest: null, duel, result: null };
      this.streams.set(key, stream);
    }
    if (!stream.base) {
      const base = this.build(stream, true);
      if (!base) return false;
      stream.base = base;
    }
    stream.viewers.add(viewer);
    viewer.subs.add(key);
    viewer.sendRaw(stream.base);
    return true;
  }

  unsubscribe(viewer: Viewer, key: string): void {
    viewer.subs.delete(key);
    const stream = this.streams.get(key);
    if (!stream) return;
    stream.viewers.delete(viewer);
    if (stream.viewers.size === 0) this.streams.delete(key);
  }

  drop(viewer: Viewer): void {
    for (const key of [...viewer.subs]) this.unsubscribe(viewer, key);
  }

  lobbyChanged(): void {
    const s = this.streams.get(watchKey.lobby);
    if (s) s.dirty = true;
  }

  playerChanged(handle: string): void {
    const s = this.streams.get(watchKey.player(handle));
    if (s) s.dirty = true;
  }

  pulse(handle: string, pulse: WatchPulse): void {
    const s = this.streams.get(watchKey.player(handle));
    if (!s || s.pulses.length >= MAX_QUEUED_PULSES) return;
    s.pulses.push({ at: this.options.now(), pulse });
  }

  duelFrame(duelId: string, snapshot: DuelSnapshot): void {
    const s = this.streams.get(watchKey.duel(duelId));
    if (!s) return;
    s.frames.push(snapshot);
    if (s.frames.length > WATCH_MAX_FRAMES) s.frames.shift();
    s.latest = snapshot;
  }

  duelEnd(duelId: string, result: DuelResult): void {
    const s = this.streams.get(watchKey.duel(duelId));
    if (s) s.result = result;
  }

  watched(key: string): boolean {
    return this.streams.has(key);
  }

  /** Builds the stream's packet; `fresh` is the at-once packet for a new viewer. Null means the stream is gone. */
  private build(stream: Stream, fresh: boolean): string | null {
    const { key } = stream;
    if (key === watchKey.lobby) return this.raw({ t: 'watch.lobby', ...this.source.lobby() });
    if (key.startsWith('player:')) {
      const handle = key.slice(7);
      const view = this.source.player(handle);
      if (!view) return null;
      const due = this.options.now() - this.delayMs;
      const events: WatchPulse[] = [];
      while (!fresh && events.length < WATCH_MAX_PULSES && stream.pulses.length > 0 && stream.pulses[0]!.at <= due) {
        events.push(stream.pulses.shift()!.pulse);
      }
      if (!fresh && !stream.dirty && events.length === 0) return '';
      return this.playerPacket(key, handle, view, events);
    }
    const duelId = key.slice(5);
    if (!stream.result && !this.source.duel(duelId)) return null;
    if (fresh) return this.duelPacket(stream, duelId, stream.latest ? [stream.latest] : []);
    if (stream.frames.length === 0 && !stream.result) return '';
    const frames = stream.frames.splice(0);
    return this.duelPacket(stream, duelId, frames);
  }

  /** One aggregated packet per changed stream, the same text to all its viewers. */
  flush(): void {
    for (const stream of [...this.streams.values()]) {
      if (stream.key === watchKey.lobby && !stream.dirty) continue;
      const raw = this.build(stream, false);
      if (raw === null) {
        this.gone(stream.key, 'unavailable');
        continue;
      }
      stream.dirty = false;
      if (raw === '') continue;
      for (const viewer of stream.viewers) viewer.sendRaw(raw);
      stream.base = stream.key === watchKey.lobby ? raw : null;
      if (stream.result) this.gone(stream.key, 'ended');
    }
  }

  /** Tells every viewer of `key` the stream ended and drops it. */
  gone(key: string, reason: 'unavailable' | 'ended'): void {
    const stream = this.streams.get(key);
    if (!stream) return;
    this.streams.delete(key);
    const raw = this.raw({ t: 'watch.gone', key, reason });
    for (const viewer of stream.viewers) {
      viewer.subs.delete(key);
      viewer.sendRaw(raw);
    }
  }

  close(): void {
    if (this.timer) clearInterval(this.timer);
    this.streams.clear();
  }
}
