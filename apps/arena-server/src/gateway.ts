import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { MAX_WIRE_BYTES, parseClientMessage, type ClientMessage, type ServerMessage } from '@kiro-boss/protocol';
import { WebSocket, WebSocketServer, type RawData } from 'ws';
import { newId, newNonce, type Peer } from './peer.js';
import { PeerLimits, type Clock, type IpLimits, type RateLimits } from './rate-limit.js';
const HEARTBEAT_MS = 20_000;
/** Outgoing data a slow client may queue before it is dropped. */
const MAX_BUFFERED = 512 * 1024;
export interface GatewayOptions {
  limits: RateLimits;
  ipLimits: IpLimits;
  now: Clock;
  /** Wall clock for the auth challenge time. */
  wallNow: () => number;
  onMessage(peer: Peer, message: ClientMessage): void;
  onClose(peer: Peer): void;
}

function rawText(data: RawData): string {
  if (Buffer.isBuffer(data)) return data.toString('utf8');
  if (Array.isArray(data)) return Buffer.concat(data).toString('utf8');
  return Buffer.from(data).toString('utf8');
}
export function refuse(socket: Duplex, status: string): void {
  socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}
/**
 * WebSocket endpoint on ARENA_PATH. Every frame is size-capped, rate-limited and
 * checked by the protocol guard before anything acts on it; invalid frames are
 * answered with `bad-message` and never relayed.
 */
export class Gateway {
  private readonly wss = new WebSocketServer({ noServer: true, maxPayload: MAX_WIRE_BYTES });
  private readonly alive = new Map<WebSocket, boolean>();
  private readonly heartbeat: ReturnType<typeof setInterval>;
  constructor(private readonly options: GatewayOptions) {
    this.heartbeat = setInterval(() => this.beat(), HEARTBEAT_MS);
    this.heartbeat.unref();
  }
  /** Returns an HTTP status to refuse with, or null when the upgrade was taken. */
  upgrade(req: IncomingMessage, socket: Duplex, head: Buffer, ip: string): string | null {
    if (!this.options.ipLimits.open(ip)) return '429 Too Many Requests';
    socket.once('close', () => this.options.ipLimits.close(ip));
    this.wss.handleUpgrade(req, socket, head, (ws) => this.connect(ws, ip));
    return null;
  }
  private connect(ws: WebSocket, ip: string): void {
    const { options } = this;
    const limits = new PeerLimits(options.limits, options.now);
    const peer: Peer = {
      id: newId('p'),
      ip,
      nonce: newNonce(),
      helloAt: options.wallNow(),
      limits,
      handle: null,
      publicKey: null,
      role: null,
      legacy: false,
      color: 'amber',
      working: false,
      style: 'blade',
      roomId: null,
      duelId: null,
      inviteId: null,
      send(message: ServerMessage) {
        if (ws.readyState !== WebSocket.OPEN) return;
        if (ws.bufferedAmount > MAX_BUFFERED) return ws.terminate();
        ws.send(JSON.stringify(message));
      },
      rateLimited() {
        peer.send({ t: 'error', reason: 'rate-limited' });
        if (limits.strike()) ws.close(1008, 'rate limit');
      },
      close(code, reason) {
        ws.close(code, reason);
      },
    };
    this.alive.set(ws, true);
    ws.on('pong', () => this.alive.set(ws, true));
    ws.on('message', (data, isBinary) => {
      if (!limits.messages.take()) return peer.rateLimited();
      const message = isBinary ? null : parseClientMessage(rawText(data));
      if (!message) return peer.send({ t: 'error', reason: 'bad-message' });
      options.onMessage(peer, message);
    });
    ws.on('close', () => {
      this.alive.delete(ws);
      options.onClose(peer);
    });
    ws.on('error', () => ws.terminate());
    peer.send({ t: 'hello', v: 1, nonce: peer.nonce, serverTime: peer.helloAt });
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
    this.options.ipLimits.sweep();
  }
  close(): Promise<void> {
    clearInterval(this.heartbeat);
    for (const ws of this.alive.keys()) ws.terminate();
    return new Promise((done) => this.wss.close(() => done()));
  }
}
