import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { parseWatchMessage, WATCH_MAX_BYTES, WATCH_MAX_SUBS } from '@kiro-boss/protocol';
import { WebSocket, WebSocketServer, type RawData } from 'ws';
import { IpLimits, TokenBucket, type Clock, type RateLimits } from './rate-limit.js';
import type { Viewer, WatchHub } from './watch-hub.js';

const HEARTBEAT_MS = 20_000;
/** A viewer that cannot keep up with this much queued output is dropped. */
const MAX_BUFFERED = 256 * 1024;
/** 1008 policy violation: the channel is read-only. */
const CLOSE_POLICY = 1008;

export interface WatchGatewayOptions {
  limits: RateLimits;
  now: Clock;
  hub: WatchHub;
}

function rawText(data: RawData): string {
  if (Buffer.isBuffer(data)) return data.toString('utf8');
  if (Array.isArray(data)) return Buffer.concat(data).toString('utf8');
  return Buffer.from(data).toString('utf8');
}

/**
 * The anonymous, read-only spectator endpoint. A viewer may only send
 * `watch.sub` and `watch.unsub`; anything else (another type, bad JSON, a
 * binary frame, a frame above WATCH_MAX_BYTES, too many subscriptions or too
 * many frames a second) closes the socket. Sockets are capped per IP and in
 * total.
 */
export class WatchGateway {
  private readonly wss = new WebSocketServer({ noServer: true, maxPayload: WATCH_MAX_BYTES });
  private readonly alive = new Map<WebSocket, boolean>();
  private readonly perIp: IpLimits;
  private readonly heartbeat: ReturnType<typeof setInterval>;
  constructor(private readonly options: WatchGatewayOptions) {
    this.perIp = new IpLimits({ ...options.limits, socketsPerIp: options.limits.watchSocketsPerIp }, options.now);
    this.heartbeat = setInterval(() => this.beat(), HEARTBEAT_MS);
    this.heartbeat.unref();
  }

  get size(): number {
    return this.alive.size;
  }

  /** Returns an HTTP status to refuse with, or null when the upgrade was taken. */
  upgrade(req: IncomingMessage, socket: Duplex, head: Buffer, ip: string): string | null {
    const total = this.options.limits.watchSockets;
    if (total > 0 && this.alive.size >= total) return '503 Service Unavailable';
    if (!this.perIp.open(ip)) return '429 Too Many Requests';
    socket.once('close', () => this.perIp.close(ip));
    this.wss.handleUpgrade(req, socket, head, (ws) => this.connect(ws));
    return null;
  }

  private connect(ws: WebSocket): void {
    const { hub, limits, now } = this.options;
    const bucket = new TokenBucket(limits.watchMessagesPerSecond, limits.watchMessageBurst, now);
    const viewer: Viewer = {
      subs: new Set(),
      sendRaw(raw) {
        if (ws.readyState !== WebSocket.OPEN) return;
        if (ws.bufferedAmount > MAX_BUFFERED) return ws.terminate();
        ws.send(raw);
      },
    };
    const reject = (reason: string) => ws.close(CLOSE_POLICY, reason);
    this.alive.set(ws, true);
    ws.on('pong', () => this.alive.set(ws, true));
    ws.on('message', (data, isBinary) => {
      if (!bucket.take()) return reject('rate limit');
      const message = isBinary ? null : parseWatchMessage(rawText(data));
      if (!message) return reject('read-only');
      if (message.t === 'watch.unsub') return hub.unsubscribe(viewer, message.key);
      if (viewer.subs.has(message.key)) return;
      if (viewer.subs.size >= WATCH_MAX_SUBS) return reject('too many subscriptions');
      if (!hub.subscribe(viewer, message.key)) viewer.sendRaw(JSON.stringify({ t: 'watch.gone', key: message.key, reason: 'unavailable' }));
    });
    ws.on('close', () => {
      this.alive.delete(ws);
      hub.drop(viewer);
    });
    ws.on('error', () => ws.terminate());
  }

  private beat(): void {
    for (const [ws, alive] of this.alive) {
      if (!alive) {
        ws.terminate();
        continue;
      }
      this.alive.set(ws, false);
      ws.ping();
    }
  }

  close(): Promise<void> {
    clearInterval(this.heartbeat);
    for (const ws of this.alive.keys()) ws.terminate();
    return new Promise((done) => this.wss.close(() => done()));
  }
}
