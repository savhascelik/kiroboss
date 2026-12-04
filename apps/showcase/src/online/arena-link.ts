import {
  authPayload,
  isClientMessage,
  isServerMessage,
  type ArenaErrorReason,
  type ClientMessage,
  type OnlineColor,
  type ServerMessage,
} from '@kiro-boss/protocol';
import { loadIdentity } from './identity.js';
export type LinkStatus =
  | { status: 'off' }
  | { status: 'connecting'; handle: string }
  | { status: 'online'; handle: string; peerId: string; color: OnlineColor }
  | { status: 'error'; reason: ArenaErrorReason | 'network' | 'no-ed25519' };
export interface LinkHandlers {
  onMessage(message: ServerMessage): void;
  onStatus(status: LinkStatus): void;
}
/** Errors that retrying cannot fix: stop and let the player change the handle. */
const FATAL: ReadonlySet<string> = new Set(['auth-failed', 'handle-taken']);
const PING_MS = 25_000;
/** The arena address: `?arena=<url>`, else `/ws` on the host that served this page. */
export function arenaUrl(params: URLSearchParams): string {
  const custom = params.get('arena');
  if (custom && /^wss?:\/\//.test(custom)) return custom;
  return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
}
/**
 * WebSocket link to the arena. The network stays off until Sign In. Every frame
 * in is checked with `isServerMessage`, every frame out with `isClientMessage`.
 */
export class ArenaLink {
  private socket: WebSocket | null = null;
  private creds: { handle: string; color: OnlineColor } | null = null;
  private backoff = 2000;
  private retry: number | null = null;
  private ping: number | null = null;
  private welcomed = false;
  constructor(private readonly url: string, private readonly handlers: LinkHandlers) {}
  get online(): boolean {
    return this.welcomed && this.socket?.readyState === WebSocket.OPEN;
  }
  get signedIn(): boolean {
    return this.creds !== null;
  }
  signIn(handle: string, color: OnlineColor): void {
    this.creds = { handle, color };
    this.backoff = 2000;
    this.connect();
  }
  signOut(): void {
    this.creds = null;
    this.stop();
    this.handlers.onStatus({ status: 'off' });
  }
  send(message: ClientMessage): boolean {
    if (!this.online || !isClientMessage(message)) return false;
    this.socket!.send(JSON.stringify(message));
    return true;
  }
  private stop(): void {
    if (this.retry !== null) clearTimeout(this.retry);
    if (this.ping !== null) clearInterval(this.ping);
    this.retry = this.ping = null;
    this.welcomed = false;
    const socket = this.socket;
    this.socket = null;
    socket?.close();
  }
  private connect(): void {
    this.stop();
    const creds = this.creds;
    if (!creds) return;
    this.handlers.onStatus({ status: 'connecting', handle: creds.handle });
    let socket: WebSocket;
    try {
      socket = new WebSocket(this.url);
    } catch {
      return this.fail('network');
    }
    this.socket = socket;
    socket.onmessage = (e) => {
      if (this.socket !== socket || typeof e.data !== 'string') return;
      let value: unknown;
      try {
        value = JSON.parse(e.data);
      } catch {
        return;
      }
      if (isServerMessage(value)) void this.receive(socket, value);
    };
    socket.onclose = () => {
      if (this.socket !== socket) return;
      this.socket = null;
      this.welcomed = false;
      if (this.creds) this.scheduleRetry();
    };
  }
  private async receive(socket: WebSocket, message: ServerMessage): Promise<void> {
    const creds = this.creds;
    if (message.t === 'hello' && creds) {
      try {
        const identity = await loadIdentity();
        const signature = await identity.sign(authPayload(message.nonce, creds.handle));
        const auth: ClientMessage = { t: 'auth', v: 1, handle: creds.handle, publicKey: identity.publicKey, signature, color: creds.color };
        if (this.socket === socket && isClientMessage(auth)) socket.send(JSON.stringify(auth));
      } catch {
        this.creds = null;
        this.stop();
        this.handlers.onStatus({ status: 'error', reason: 'no-ed25519' });
      }
      return;
    }
    if (message.t === 'welcome') {
      this.welcomed = true;
      this.backoff = 2000;
      socket.send(JSON.stringify({ t: 'room.join' } satisfies ClientMessage));
      this.ping = window.setInterval(() => this.send({ t: 'ping' }), PING_MS);
      this.handlers.onStatus({ status: 'online', handle: message.handle, peerId: message.peerId, color: message.color });
    }
    if (message.t === 'error' && FATAL.has(message.reason)) {
      this.creds = null;
      this.stop();
      this.handlers.onStatus({ status: 'error', reason: message.reason });
    }
    this.handlers.onMessage(message);
  }
  private fail(reason: 'network'): void {
    this.handlers.onStatus({ status: 'error', reason });
    this.scheduleRetry();
  }
  private scheduleRetry(): void {
    if (!this.creds) return;
    this.handlers.onStatus({ status: 'connecting', handle: this.creds.handle });
    this.retry = window.setTimeout(() => this.connect(), this.backoff);
    this.backoff = Math.min(30_000, this.backoff * 2);
  }
}
