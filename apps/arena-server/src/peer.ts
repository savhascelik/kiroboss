import { randomBytes, randomInt } from 'node:crypto';
import type { OnlineColor, RoomMember, ServerMessage, StrikeStyle } from '@kiro-boss/protocol';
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
  readonly limits: PeerLimits;
  handle: string | null;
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
