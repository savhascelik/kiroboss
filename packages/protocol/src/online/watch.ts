import { TOOL_CATEGORIES, type ToolCategory } from '../classify.js';
import type { TestOutcome } from '../events.js';
import { isOnlineColor, type OnlineColor } from '../spirits.js';
import { isWeaponFamily, type WeaponFamily } from '../weapons.js';
import { isDuelResult, isDuelSnapshot, type DuelResult, type DuelSnapshot } from './duel.js';
import { hasExactKeys, hasForbiddenKey, isArrayOf, isInt, isRecord, matches, oneOf, type Rec } from './guard-kit.js';
import { DUEL_ID_PATTERN, HANDLE_PATTERN } from './messages.js';

/**
 * Read-only spectator channel on WATCH_PATH. Anonymous viewers may only
 * subscribe and unsubscribe; any other frame closes the socket. The server
 * sends each watched stream as one aggregated packet at most WATCH_HZ times a
 * second, the same bytes to every viewer.
 */
export const WATCH_PATH = '/watch';
export const WATCH_HZ = 2;
/** Viewer -> server frame cap (bytes). Larger frames close the socket (1009). */
export const WATCH_MAX_BYTES = 256;
/** Streams one viewer socket may hold at once. */
export const WATCH_MAX_SUBS = 4;
/** Online players listed in one lobby packet. */
export const ONLINE_LIST_MAX = 100;
/** Relayed pulses in one player packet. */
export const WATCH_MAX_PULSES = 16;
/** Duel frames in one duel packet (10 Hz snapshots, 2 packets a second). */
export const WATCH_MAX_FRAMES = 8;

/** `lobby`, `player:<handle>` or `duel:<duelId>`. */
export const WATCH_KEY_PATTERN = /^(lobby|player:[a-z0-9][a-z0-9_-]{2,19}|duel:d[0-9a-z]{6,20})$/;
export const watchKey = {
  lobby: 'lobby',
  player: (handle: string) => `player:${handle}`,
  duel: (duelId: string) => `duel:${duelId}`,
} as const;

export const PLAYER_STATES = ['working', 'resting', 'duel'] as const;
export type PlayerState = (typeof PLAYER_STATES)[number];

export interface OnlinePlayer {
  handle: string;
  color: OnlineColor;
  state: PlayerState;
  /** Rank this season among public handles; null when unranked. */
  rank: number | null;
  /** Set when the player is in a duel that may be watched. */
  duelId: string | null;
}
/** One relayed activity: the category only, plus a test outcome when there was one. */
export interface WatchPulse {
  category: ToolCategory;
  test: TestOutcome | null;
}
export interface WatchSide {
  handle: string;
  color: OnlineColor;
}

export type WatchClientMessage = { t: 'watch.sub'; key: string } | { t: 'watch.unsub'; key: string };

export type WatchServerMessage =
  /** total: public players online (the list holds at most ONLINE_LIST_MAX); boardRev changes when any board changes. */
  | { t: 'watch.lobby'; online: OnlinePlayer[]; total: number; boardRev: number }
  /** events: pulses released since the last packet, PUBLIC_ACTIVITY_DELAY_MS after they happened. */
  | { t: 'watch.player'; key: string; handle: string; color: OnlineColor; seed: number; state: PlayerState; rank: number | null; events: WatchPulse[] }
  /** frames: the players' own duel.state snapshots since the last packet, in order. */
  | { t: 'watch.duel'; key: string; duelId: string; seed: number; weapons: [WeaponFamily, WeaponFamily]; sides: [WatchSide, WatchSide]; frames: DuelSnapshot[]; result: DuelResult | null }
  | { t: 'watch.gone'; key: string; reason: 'unavailable' | 'ended' };

const MAX_RANK = 1e9;
const isRank = (v: unknown) => v === null || isInt(v, 1, MAX_RANK);
const isSeed = (v: unknown) => isInt(v, -(2 ** 32), 2 ** 32);
export function isWatchKey(value: unknown): value is string {
  return matches(value, WATCH_KEY_PATTERN);
}
export function isOnlinePlayer(value: unknown): value is OnlinePlayer {
  return (
    isRecord(value) &&
    hasExactKeys(value, ['handle', 'color', 'state', 'rank', 'duelId']) &&
    matches(value.handle, HANDLE_PATTERN) &&
    isOnlineColor(value.color) &&
    oneOf(PLAYER_STATES, value.state) &&
    isRank(value.rank) &&
    (value.duelId === null || matches(value.duelId, DUEL_ID_PATTERN))
  );
}
function isWatchPulse(value: unknown): value is WatchPulse {
  return (
    isRecord(value) &&
    hasExactKeys(value, ['category', 'test']) &&
    oneOf(TOOL_CATEGORIES, value.category) &&
    (value.test === null || value.test === 'pass' || value.test === 'fail')
  );
}
function isWatchSide(value: unknown): value is WatchSide {
  return isRecord(value) && hasExactKeys(value, ['handle', 'color']) && matches(value.handle, HANDLE_PATTERN) && isOnlineColor(value.color);
}
const pairOf = (v: unknown, item: (x: unknown) => boolean) => Array.isArray(v) && v.length === 2 && v.every(item);

type Shape = (m: Rec) => boolean;
const WATCH_SERVER_SHAPES: Readonly<Record<WatchServerMessage['t'], Shape>> = {
  'watch.lobby': (m) =>
    hasExactKeys(m, ['t', 'online', 'total', 'boardRev']) &&
    isArrayOf(m.online, ONLINE_LIST_MAX, isOnlinePlayer) &&
    isInt(m.total, 0, 1e9) &&
    isInt(m.boardRev, 0, Number.MAX_SAFE_INTEGER),
  'watch.player': (m) =>
    hasExactKeys(m, ['t', 'key', 'handle', 'color', 'seed', 'state', 'rank', 'events']) &&
    isWatchKey(m.key) &&
    matches(m.handle, HANDLE_PATTERN) &&
    m.key === watchKey.player(m.handle as string) &&
    isOnlineColor(m.color) &&
    isSeed(m.seed) &&
    oneOf(PLAYER_STATES, m.state) &&
    isRank(m.rank) &&
    isArrayOf(m.events, WATCH_MAX_PULSES, isWatchPulse),
  'watch.duel': (m) =>
    hasExactKeys(m, ['t', 'key', 'duelId', 'seed', 'weapons', 'sides', 'frames', 'result']) &&
    matches(m.duelId, DUEL_ID_PATTERN) &&
    m.key === watchKey.duel(m.duelId as string) &&
    isSeed(m.seed) &&
    pairOf(m.weapons, isWeaponFamily) &&
    pairOf(m.sides, isWatchSide) &&
    isArrayOf(m.frames, WATCH_MAX_FRAMES, isDuelSnapshot) &&
    (m.result === null || isDuelResult(m.result)),
  'watch.gone': (m) => hasExactKeys(m, ['t', 'key', 'reason']) && isWatchKey(m.key) && (m.reason === 'unavailable' || m.reason === 'ended'),
};

/** Guard for spectator packets. The site runs it on every frame. */
export function isWatchServerMessage(value: unknown): value is WatchServerMessage {
  if (!isRecord(value) || typeof value.t !== 'string') return false;
  if (!Object.hasOwn(WATCH_SERVER_SHAPES, value.t)) return false;
  if (hasForbiddenKey(value)) return false;
  return WATCH_SERVER_SHAPES[value.t as WatchServerMessage['t']](value);
}

/** Guard for viewer frames: exactly `{ t: 'watch.sub' | 'watch.unsub', key }`. */
export function isWatchClientMessage(value: unknown): value is WatchClientMessage {
  return (
    isRecord(value) &&
    (value.t === 'watch.sub' || value.t === 'watch.unsub') &&
    hasExactKeys(value, ['t', 'key']) &&
    isWatchKey(value.key)
  );
}

/** Parses one raw viewer frame; null when it is too large, not JSON or not a subscribe/unsubscribe. */
export function parseWatchMessage(raw: string): WatchClientMessage | null {
  if (typeof raw !== 'string' || raw.length > WATCH_MAX_BYTES) return null;
  try {
    const value: unknown = JSON.parse(raw);
    return isWatchClientMessage(value) ? value : null;
  } catch {
    return null;
  }
}
