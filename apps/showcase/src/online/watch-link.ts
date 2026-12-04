import { isWatchKey, isWatchServerMessage, WATCH_MAX_SUBS, type WatchServerMessage } from '@kiro-boss/protocol';

export type WatchStatus = 'connecting' | 'open' | 'closed';
export interface WatchHandlers {
  onPacket(packet: WatchServerMessage): void;
  onStatus?(status: WatchStatus): void;
}
const MAX_FRAME = 512 * 1024;
const BACKOFF_MIN = 2_000;
const BACKOFF_MAX = 30_000;

/**
 * Anonymous, read-only link to the spectator channel. It only ever sends
 * `watch.sub` and `watch.unsub` for at most WATCH_MAX_SUBS keys, and drops every
 * packet that fails `isWatchServerMessage`. Subscriptions survive reconnects.
 */
export class WatchLink {
  private socket: WebSocket | null = null;
  private readonly keys = new Set<string>();
  private backoff = BACKOFF_MIN;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private stopped = true;
  constructor(private readonly url: string, private readonly handlers: WatchHandlers) {}
  get subscriptions(): readonly string[] {
    return [...this.keys];
  }
  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    this.connect();
  }
  stop(): void {
    this.stopped = true;
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
    const socket = this.socket;
    this.socket = null;
    socket?.close();
  }
  /** False when the key is malformed or the subscription cap is reached. */
  sub(key: string): boolean {
    if (!isWatchKey(key)) return false;
    if (this.keys.has(key)) return true;
    if (this.keys.size >= WATCH_MAX_SUBS) return false;
    this.keys.add(key);
    this.frame('watch.sub', key);
    return true;
  }
  unsub(key: string): void {
    if (!this.keys.delete(key)) return;
    this.frame('watch.unsub', key);
  }
  private frame(t: 'watch.sub' | 'watch.unsub', key: string): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify({ t, key }));
  }
  private connect(): void {
    if (this.stopped) return;
    this.handlers.onStatus?.('connecting');
    let socket: WebSocket;
    try {
      socket = new WebSocket(this.url);
    } catch {
      return this.again();
    }
    this.socket = socket;
    socket.onopen = () => {
      if (this.socket !== socket) return;
      this.backoff = BACKOFF_MIN;
      this.handlers.onStatus?.('open');
      for (const key of this.keys) socket.send(JSON.stringify({ t: 'watch.sub', key }));
    };
    socket.onmessage = (e: MessageEvent) => {
      if (this.socket !== socket || typeof e.data !== 'string' || e.data.length > MAX_FRAME) return;
      let value: unknown;
      try {
        value = JSON.parse(e.data);
      } catch {
        return;
      }
      if (!isWatchServerMessage(value)) return;
      // A stream that ended or is not available is no longer held.
      if (value.t === 'watch.gone') this.keys.delete(value.key);
      this.handlers.onPacket(value);
    };
    socket.onclose = () => {
      if (this.socket !== socket) return;
      this.socket = null;
      this.handlers.onStatus?.('closed');
      this.again();
    };
  }
  private again(): void {
    if (this.stopped || this.retry) return;
    const wait = this.backoff;
    this.backoff = Math.min(BACKOFF_MAX, this.backoff * 2);
    this.retry = setTimeout(() => {
      this.retry = null;
      this.connect();
    }, wait);
  }
}
