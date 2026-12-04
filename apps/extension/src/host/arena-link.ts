import { randomBytes } from 'node:crypto';
import {
  MAX_WIRE_BYTES,
  authPayloadV2,
  delegationPayload,
  isClientMessage,
  isServerMessage,
  type ClientMessage,
  type OnlineColor,
  type ServerMessage,
} from '@kiro-boss/protocol';
import WebSocket from 'ws';
import type { OnlineState } from '../shared/messages.js';
import type { Identity } from './identity.js';
/**
 * The only network client. It lives in the extension host and stays closed until
 * Sign-In. Every incoming frame passes `isServerMessage`, every outgoing one
 * `isClientMessage`; anything else is dropped.
 */
export interface ArenaLinkOptions {
  url(): string;
  identity(): Promise<Identity>;
  onState(state: OnlineState): void;
  onMessage(message: ServerMessage): void;
}
const MAX_INCOMING = 256 * 1024;
const BACKOFF_MIN = 2_000;
const BACKOFF_MAX = 30_000;
/** Sign-in errors retrying cannot fix; the user picks another handle or acts first. */
const FATAL: ReadonlySet<string> = new Set(['auth-failed', 'handle-taken', 'handle-rejected', 'handle-cooldown', 'banned']);
/** A fresh client nonce for signed messages (24 base64url characters). */
export const clientNonce = (): string => randomBytes(18).toString('base64url');
export function isArenaUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'wss:' || u.protocol === 'ws:';
  } catch {
    return false;
  }
}
export class ArenaLink {
  private socket: WebSocket | null = null;
  private account: { handle: string; color: OnlineColor } | null = null;
  private authed = false;
  private backoff = BACKOFF_MIN;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private state: OnlineState = { status: 'off' };
  /** Server clock minus ours, from hello, so signed timestamps are never stale. */
  private skew = 0;
  constructor(private readonly options: ArenaLinkOptions) {}
  get online(): OnlineState {
    return this.state;
  }
  get ready(): boolean {
    return this.authed && this.socket?.readyState === WebSocket.OPEN;
  }
  signIn(handle: string, color: OnlineColor): void {
    this.close();
    this.account = { handle, color };
    this.backoff = BACKOFF_MIN;
    this.connect();
  }
  signOut(): void {
    this.account = null;
    this.close();
    this.setState({ status: 'off' });
  }
  /** Sends a validated client message; false when offline or the message fails its guard. */
  send(message: ClientMessage): boolean {
    if (!this.ready || !isClientMessage(message)) return false;
    const raw = JSON.stringify(message);
    if (raw.length > MAX_WIRE_BYTES) return false;
    this.socket!.send(raw);
    return true;
  }
  dispose(): void {
    this.account = null;
    this.close();
  }
  private now(): number {
    return Date.now() + this.skew;
  }
  private setState(state: OnlineState): void {
    this.state = state;
    this.options.onState(state);
  }
  private close(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.authed = false;
    const socket = this.socket;
    this.socket = null;
    if (socket) {
      socket.removeAllListeners();
      socket.on('error', () => {});
      socket.close();
    }
  }
  private connect(): void {
    const account = this.account;
    if (!account) return;
    const url = this.options.url();
    if (!isArenaUrl(url)) {
      this.setState({ status: 'error', reason: 'network' });
      return;
    }
    this.setState({ status: 'connecting', handle: account.handle });
    const socket = new WebSocket(url, { maxPayload: MAX_INCOMING, handshakeTimeout: 10_000 });
    this.socket = socket;
    socket.on('message', (data, isBinary) => {
      if (isBinary) return;
      const raw = data.toString();
      if (raw.length > MAX_INCOMING) return;
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        return;
      }
      if (isServerMessage(parsed)) void this.receive(socket, parsed);
    });
    socket.on('error', () => {});
    socket.on('close', () => {
      if (this.socket !== socket) return;
      this.socket = null;
      this.authed = false;
      this.retry();
    });
  }
  private retry(): void {
    if (!this.account || this.timer) return;
    if (this.state.status !== 'error') this.setState({ status: 'connecting', handle: this.account.handle });
    const wait = this.backoff;
    this.backoff = Math.min(BACKOFF_MAX, this.backoff * 2);
    this.timer = setTimeout(() => {
      this.timer = null;
      this.connect();
    }, wait);
  }
  private async receive(socket: WebSocket, message: ServerMessage): Promise<void> {
    const account = this.account;
    if (!account || socket !== this.socket) return;
    switch (message.t) {
      case 'hello': {
        this.skew = message.serverTime - Date.now();
        const identity = await this.options.identity();
        if (socket !== this.socket) return;
        const nonce = clientNonce();
        const ts = this.now();
        const auth: ClientMessage = {
          t: 'auth',
          v: 2,
          handle: account.handle,
          publicKey: identity.publicKey,
          signature: identity.sign(authPayloadV2(message.nonce, nonce, ts, account.handle)),
          color: account.color,
          nonce,
          ts,
        };
        if (isClientMessage(auth)) socket.send(JSON.stringify(auth));
        return;
      }
      case 'pair.code': {
        // The code stays inactive until this key signs the delegation; only then the webview shows it.
        const identity = await this.options.identity();
        if (socket !== this.socket) return;
        const nonce = clientNonce();
        const ts = this.now();
        const signature = identity.sign(delegationPayload(account.handle, message.pairCode, message.expiresAt, nonce, ts));
        this.send({ t: 'pair.grant', pairCode: message.pairCode, nonce, ts, signature });
        return;
      }
      case 'welcome':
        this.authed = true;
        this.backoff = BACKOFF_MIN;
        this.setState({ status: 'online', handle: message.handle, peerId: message.peerId, color: message.color });
        this.send({ t: 'room.join' });
        this.send({ t: 'board.get' });
        break;
      case 'error':
        if ((!this.authed && FATAL.has(message.reason)) || message.reason === 'banned') {
          // Retrying cannot fix these; the user picks another handle.
          this.account = null;
          this.close();
          this.setState({ status: 'error', reason: message.reason });
          return;
        }
        break;
    }
    this.options.onMessage(message);
  }
}
