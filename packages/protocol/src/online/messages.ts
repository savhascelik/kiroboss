import type { StrikeStyle, ToolCategory } from '../classify.js';
import type { OnlineColor } from '../spirits.js';
import type { WeaponFamily } from '../weapons.js';
import type { TestOutcome } from '../events.js';
import type { AccountRole, BoardScope, DelegateInfo, SeasonInfo, Visibility } from './account.js';
import type { DuelInput, DuelResult, DuelSide, DuelSnapshot, GHOST_HANDLE } from './duel.js';

/**
 * Arena wire protocol (JSON text frames over one WebSocket). Only presence,
 * activity categories, duel inputs and score totals travel. Code, prompts and
 * file paths never do.
 */
export const ARENA_URL = 'wss://boss.flownie.com/ws';
export const ARENA_PATH = '/ws';
export const ARENA_PROTOCOL = 1;
export const ROOM_CAPACITY = 8;
/** Client -> server message size cap. */
export const MAX_WIRE_BYTES = 2048;
export const MIN_RANKED_CREDITS = 10;
export const BOARD_SIZE = 50;

export const HANDLE_PATTERN = /^[a-z0-9][a-z0-9_-]{2,19}$/;
export const PEER_ID_PATTERN = /^p[0-9a-z]{6,20}$/;
export const DUEL_ID_PATTERN = /^d[0-9a-z]{6,20}$/;
export const BOSS_ID_PATTERN = /^b[0-9a-z]{6,20}$/;
export const ROOM_ID_PATTERN = /^[a-z0-9-]{1,32}$/;
/** Base64 of a raw 32-byte Ed25519 public key. */
export const PUBLIC_KEY_PATTERN = /^[A-Za-z0-9+/]{43}=$/;
/** Base64 of a 64-byte Ed25519 signature. */
export const SIGNATURE_PATTERN = /^[A-Za-z0-9+/]{86}==$/;
export const NONCE_PATTERN = /^[A-Za-z0-9_-]{22,64}$/;

/** The exact text a client signs to prove it owns the key for `handle`. */
export function authPayload(nonce: string, handle: string): string {
  return `kiro-boss-auth:v1:${nonce}:${handle}`;
}

/**
 * The first ten reasons are the 1.0.0 set. The rest are sent only to clients
 * that use v2 auth or the Phase B messages; 1.0.0 clients get the old reason
 * that means the same to them (see LEGACY_REASON).
 */
export const ARENA_ERROR_REASONS = [
  'bad-message', 'auth-failed', 'handle-taken', 'not-authenticated', 'rate-limited',
  'room-full', 'not-in-room', 'peer-busy', 'duel-missing', 'score-rejected',
  'banned', 'handle-rejected', 'handle-cooldown', 'replayed', 'stale', 'pair-invalid', 'not-allowed', 'revoked',
] as const;
export const LEGACY_REASON: Readonly<Partial<Record<ArenaErrorReason, ArenaErrorReason>>> = {
  banned: 'auth-failed',
  'handle-rejected': 'handle-taken',
  'handle-cooldown': 'handle-taken',
  replayed: 'auth-failed',
  stale: 'auth-failed',
  'pair-invalid': 'bad-message',
  'not-allowed': 'bad-message',
  revoked: 'auth-failed',
};
export type ArenaErrorReason = (typeof ARENA_ERROR_REASONS)[number];

export interface RoomMember {
  peerId: string;
  handle: string;
  color: OnlineColor;
  working: boolean;
  style: StrikeStyle;
  inDuel: boolean;
}

export interface BoardEntry {
  rank: number;
  handle: string;
  points: number;
  credits: number;
  efficiency: number;
  updatedAt: number;
}

export type DuelOpponent =
  | { kind: 'player'; peerId: string; handle: string; color: OnlineColor }
  | { kind: 'ghost'; handle: typeof GHOST_HANDLE; color: OnlineColor };

export interface DuelStartMessage {
  t: 'duel.start';
  duelId: string;
  seed: number;
  you: DuelSide;
  opponent: DuelOpponent;
  /** Weapons by side. The server always sends it; clients fall back to DEFAULT_DUEL_WEAPON for both. */
  weapons?: [WeaponFamily, WeaponFamily];
}

export type ClientMessage =
  /** publicKey: base64 raw 32 B; signature: base64 64 B over authPayload(nonce, handle). 1.0.0 clients. */
  | { t: 'auth'; v: 1; handle: string; publicKey: string; signature: string; color: OnlineColor }
  /** signature over authPayloadV2(serverNonce, nonce, ts, handle); nonce is the client's, ts in ms. */
  | { t: 'auth'; v: 2; handle: string; publicKey: string; signature: string; color: OnlineColor; nonce: string; ts: number }
  | { t: 'room.join' }
  | { t: 'room.leave' }
  | { t: 'field.state'; working: boolean; style: StrikeStyle }
  /** test: outcome of a test run, when the event carried one. */
  | { t: 'field.pulse'; category: ToolCategory; test?: TestOutcome }
  /** Owner or delegate. Answered with `account`. */
  | { t: 'visibility.set'; visibility: Visibility }
  /** Owner only. Answered with `pair.code`. */
  | { t: 'pair.begin' }
  /** Owner only. signature over delegationPayload(handle, pairCode, expiresAt, nonce, ts). Answered with `pair.granted`. */
  | { t: 'pair.grant'; pairCode: string; nonce: string; ts: number; signature: string }
  /** Unauthenticated socket. signature over pairClaimPayload(pairCode, publicKey, nonce, ts) by the browser key. */
  | { t: 'pair.claim'; pairCode: string; publicKey: string; nonce: string; ts: number; signature: string }
  /** Owner only. Answered with `pair.delegates`. */
  | { t: 'pair.list' }
  /** Owner only. id: a delegate id or 'all'. Answered with `pair.delegates`. */
  | { t: 'pair.revoke'; id: string }
  /** damage: integer 1..40 */
  | { t: 'field.hit'; bossId: string; damage: number }
  /** weapon: the sender's duel weapon; missing means DEFAULT_DUEL_WEAPON (older clients). */
  | { t: 'duel.request'; to: string; weapon?: WeaponFamily }
  | { t: 'duel.answer'; duelId: string; accept: boolean; weapon?: WeaponFamily }
  | { t: 'duel.bot'; weapon?: WeaponFamily }
  | { t: 'duel.input'; duelId: string; input: DuelInput }
  | { t: 'duel.forfeit'; duelId: string }
  /** points: integer 0..1e9; credits: 0..1e7; bosses: cumulative bosses cut on the local field, integer 0..1e7. */
  | { t: 'score.submit'; points: number; credits: number; bosses?: number }
  /** Without scope: the current season as a `board` message (1.0.0 clients). With scope: `board.scope`. */
  | { t: 'board.get'; scope?: BoardScope }
  | { t: 'ping' };

export type ServerMessage =
  | { t: 'hello'; v: 1; nonce: string; serverTime: number }
  | { t: 'welcome'; peerId: string; handle: string; color: OnlineColor }
  | { t: 'error'; reason: ArenaErrorReason }
  /** Members include the receiver. */
  | { t: 'room.state'; room: string; members: RoomMember[] }
  /** A member joined or changed. */
  | { t: 'room.member'; member: RoomMember }
  | { t: 'room.left'; peerId: string }
  | { t: 'field.state'; peerId: string; working: boolean; style: StrikeStyle }
  | { t: 'field.pulse'; peerId: string; category: ToolCategory }
  | { t: 'room.boss'; bossId: string; hp: number; maxHp: number }
  | { t: 'room.bossHp'; bossId: string; hp: number }
  /** by: peer ids of the members who hit the boss. */
  | { t: 'room.bossDown'; bossId: string; by: string[] }
  | { t: 'duel.sent'; duelId: string; to: string }
  | { t: 'duel.invite'; duelId: string; from: RoomMember }
  | { t: 'duel.declined'; duelId: string }
  | DuelStartMessage
  | { t: 'duel.state'; duelId: string; snapshot: DuelSnapshot }
  | { t: 'duel.end'; duelId: string; result: DuelResult }
  /** entries: at most BOARD_SIZE */
  | { t: 'board'; entries: BoardEntry[]; you: BoardEntry | null }
  | { t: 'score.ok'; entry: BoardEntry }
  | { t: 'pong' }
  /** Sent after `welcome` and after every `visibility.set`. */
  | { t: 'account'; handle: string; role: AccountRole; visibility: Visibility }
  /** The code is inactive until the owner answers with `pair.grant`. */
  | { t: 'pair.code'; pairCode: string; expiresAt: number }
  | { t: 'pair.granted'; pairCode: string; expiresAt: number }
  /** To the browser that claimed a code: it may now auth as `handle` with its own key. */
  | { t: 'pair.ok'; handle: string; expiresAt: number }
  /** To the owner's sockets when a browser claimed its code. */
  | { t: 'pair.linked'; delegate: DelegateInfo }
  | { t: 'pair.delegates'; delegates: DelegateInfo[] }
  /** entries: at most BOARD_SIZE; ranks count public handles only. */
  | { t: 'board.scope'; scope: BoardScope; season: SeasonInfo; entries: BoardEntry[]; you: BoardEntry | null };
