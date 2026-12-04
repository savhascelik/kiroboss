import { randomBytes, randomInt } from 'node:crypto';
import type { AccountRole, OnlineColor, RoomMember, ServerMessage, StrikeStyle } from '@kiro-boss/protocol';
import type { PeerLimits } from './rate-limit.js';

/** Random id with a one-letter prefix, matching the wire id patterns (`p…`, `d…`, `b…`). */
export function newId(prefix: 'p' | 'd' | 'b'): string {
  let body = '';
  for (let i = 0; i < 12; i++) body += randomInt(36).toString(36);
  return prefix + body;
}

/** Nonce for the auth challenge (32 base64url characters). */
export function newNonce(): string {
  return randomBytes(24).toString('base64url');
}

/** A random 32-bit seed for a duel. */
export function newSeed(): number {
  return randomInt(0, 2 ** 31);
}

/** One connected socket. `handle` is null until the auth challenge is passed. */
export interface Peer {
  readonly id: string;
  readonly ip: string;
  readonly nonce: string;
  /** Server time of the `hello` challenge. */
  readonly helloAt: number;
  readonly limits: PeerLimits;
  handle: string | null;
  /** The key the socket authenticated with, and whether it owns the handle or is a paired browser key. */
  publicKey: string | null;
  role: AccountRole | null;
  /** True for 1.0.0 clients (v1 auth): they only understand the 1.0.0 error reasons. */
  legacy: boolean;
  color: OnlineColor;
  working: boolean;
  style: StrikeStyle;
  roomId: string | null;
  duelId: string | null;
  /** A pending duel invite this peer sent or received. */
  inviteId: string | null;
  send(message: ServerMessage): void;
  /** Sends `rate-limited` and records a strike; enough strikes close the socket with 1008. */
  rateLimited(): void;
  /** Closes the socket (revoked delegate, banned handle). */
  close(code: number, reason: string): void;
}

export function memberOf(peer: Peer): RoomMember {
  return {
    peerId: peer.id,
    handle: peer.handle ?? '',
    color: peer.color,
    working: peer.working,
    style: peer.style,
    inDuel: peer.duelId !== null,
  };
}
