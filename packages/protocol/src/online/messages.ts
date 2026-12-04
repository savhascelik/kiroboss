import type { StrikeStyle, ToolCategory } from '../classify.js';
import type { OnlineColor } from '../spirits.js';
import type { WeaponFamily } from '../weapons.js';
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

export const ARENA_ERROR_REASONS = [
  'bad-message', 'auth-failed', 'handle-taken', 'not-authenticated', 'rate-limited',
  'room-full', 'not-in-room', 'peer-busy', 'duel-missing', 'score-rejected',
] as const;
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
  /** publicKey: base64 raw 32 B; signature: base64 64 B over authPayload(nonce, handle). */
  | { t: 'auth'; v: 1; handle: string; publicKey: string; signature: string; color: OnlineColor }
  | { t: 'room.join' }
  | { t: 'room.leave' }
  | { t: 'field.state'; working: boolean; style: StrikeStyle }
  | { t: 'field.pulse'; category: ToolCategory }
  /** damage: integer 1..40 */
  | { t: 'field.hit'; bossId: string; damage: number }
  /** weapon: the sender's duel weapon; missing means DEFAULT_DUEL_WEAPON (older clients). */
  | { t: 'duel.request'; to: string; weapon?: WeaponFamily }
  | { t: 'duel.answer'; duelId: string; accept: boolean; weapon?: WeaponFamily }
  | { t: 'duel.bot'; weapon?: WeaponFamily }
  | { t: 'duel.input'; duelId: string; input: DuelInput }
  | { t: 'duel.forfeit'; duelId: string }
  /** points: integer 0..1e9; credits: 0..1e7 */
  | { t: 'score.submit'; points: number; credits: number }
  | { t: 'board.get' }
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
  | { t: 'pong' };
