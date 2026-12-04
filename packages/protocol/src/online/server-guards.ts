import { STRIKE_STYLES, TOOL_CATEGORIES } from '../classify.js';
import { isOnlineColor } from '../spirits.js';
import { isWeaponFamily } from '../weapons.js';
import { ACCOUNT_SERVER_SHAPES, isSeasonInfo } from './account-guards.js';
import { BOARD_SCOPES } from './account.js';
import { GHOST_HANDLE, isDuelResult, isDuelSnapshot } from './duel.js';
import { hasExactKeys, hasForbiddenKey, isArrayOf, isBool, isInt, isNum, isRecord, matches, oneOf, type Rec } from './guard-kit.js';
import {
  ARENA_ERROR_REASONS,
  BOARD_SIZE,
  BOSS_ID_PATTERN,
  DUEL_ID_PATTERN,
  HANDLE_PATTERN,
  NONCE_PATTERN,
  PEER_ID_PATTERN,
  ROOM_CAPACITY,
  ROOM_ID_PATTERN,
  type BoardEntry,
  type DuelOpponent,
  type RoomMember,
  type ServerMessage,
} from './messages.js';

const MAX_TIME = 1e14;

export function isRoomMember(value: unknown): value is RoomMember {
  return (
    isRecord(value) &&
    hasExactKeys(value, ['peerId', 'handle', 'color', 'working', 'style', 'inDuel']) &&
    matches(value.peerId, PEER_ID_PATTERN) &&
    matches(value.handle, HANDLE_PATTERN) &&
    isOnlineColor(value.color) &&
    isBool(value.working) &&
    oneOf(STRIKE_STYLES, value.style) &&
    isBool(value.inDuel)
  );
}

export function isBoardEntry(value: unknown): value is BoardEntry {
  return (
    isRecord(value) &&
    hasExactKeys(value, ['rank', 'handle', 'points', 'credits', 'efficiency', 'updatedAt']) &&
    isInt(value.rank, 1, 1e9) &&
    matches(value.handle, HANDLE_PATTERN) &&
    isNum(value.points, 0, 1e12) &&
    isNum(value.credits, 0, 1e12) &&
    isNum(value.efficiency, 0, 1e9) &&
    isNum(value.updatedAt, 0, MAX_TIME)
  );
}

function isOpponent(value: unknown): value is DuelOpponent {
  if (!isRecord(value)) return false;
  if (value.kind === 'ghost') {
    return hasExactKeys(value, ['kind', 'handle', 'color']) && value.handle === GHOST_HANDLE && isOnlineColor(value.color);
  }
  return (
    value.kind === 'player' &&
    hasExactKeys(value, ['kind', 'peerId', 'handle', 'color']) &&
    matches(value.peerId, PEER_ID_PATTERN) &&
    matches(value.handle, HANDLE_PATTERN) &&
    isOnlineColor(value.color)
  );
}

const isPeerOrHandle = (v: unknown): v is string => matches(v, PEER_ID_PATTERN) || matches(v, HANDLE_PATTERN);

type Shape = (message: Rec) => boolean;
const only = (...keys: string[]): Shape => (m) => hasExactKeys(m, ['t', ...keys]);
const peer = (m: Rec) => matches(m.peerId, PEER_ID_PATTERN);
const duel = (m: Rec) => matches(m.duelId, DUEL_ID_PATTERN);
const boss = (m: Rec) => matches(m.bossId, BOSS_ID_PATTERN);

const SERVER_SHAPES: Readonly<Record<ServerMessage['t'], Shape>> = {
  hello: (m) => only('v', 'nonce', 'serverTime')(m) && m.v === 1 && matches(m.nonce, NONCE_PATTERN) && isNum(m.serverTime, 0, MAX_TIME),
  welcome: (m) => only('peerId', 'handle', 'color')(m) && peer(m) && matches(m.handle, HANDLE_PATTERN) && isOnlineColor(m.color),
  error: (m) => only('reason')(m) && oneOf(ARENA_ERROR_REASONS, m.reason),
  'room.state': (m) => only('room', 'members')(m) && matches(m.room, ROOM_ID_PATTERN) && isArrayOf(m.members, ROOM_CAPACITY, isRoomMember),
  'room.member': (m) => only('member')(m) && isRoomMember(m.member),
  'room.left': (m) => only('peerId')(m) && peer(m),
  'field.state': (m) => only('peerId', 'working', 'style')(m) && peer(m) && isBool(m.working) && oneOf(STRIKE_STYLES, m.style),
  'field.pulse': (m) => only('peerId', 'category')(m) && peer(m) && oneOf(TOOL_CATEGORIES, m.category),
  'room.boss': (m) => only('bossId', 'hp', 'maxHp')(m) && boss(m) && isNum(m.maxHp, 1, 1e6) && isNum(m.hp, 0, m.maxHp as number),
  'room.bossHp': (m) => only('bossId', 'hp')(m) && boss(m) && isNum(m.hp, 0, 1e6),
  'room.bossDown': (m) => only('bossId', 'by')(m) && boss(m) && isArrayOf(m.by, ROOM_CAPACITY, isPeerOrHandle),
  'duel.sent': (m) => only('duelId', 'to')(m) && duel(m) && matches(m.to, PEER_ID_PATTERN),
  'duel.invite': (m) => only('duelId', 'from')(m) && duel(m) && isRoomMember(m.from),
  'duel.declined': (m) => only('duelId')(m) && duel(m),
  'duel.start': (m) =>
    hasExactKeys(m, ['t', 'duelId', 'seed', 'you', 'opponent'], ['weapons']) &&
    duel(m) &&
    isInt(m.seed, -(2 ** 32), 2 ** 32) &&
    oneOf([0, 1], m.you) &&
    isOpponent(m.opponent) &&
    (m.weapons === undefined || (Array.isArray(m.weapons) && m.weapons.length === 2 && m.weapons.every(isWeaponFamily))),
  'duel.state': (m) => only('duelId', 'snapshot')(m) && duel(m) && isDuelSnapshot(m.snapshot),
  'duel.end': (m) => only('duelId', 'result')(m) && duel(m) && isDuelResult(m.result),
  board: (m) => only('entries', 'you')(m) && isArrayOf(m.entries, BOARD_SIZE, isBoardEntry) && (m.you === null || isBoardEntry(m.you)),
  'score.ok': (m) => only('entry')(m) && isBoardEntry(m.entry),
  pong: only(),
  'board.scope': (m) =>
    only('scope', 'season', 'entries', 'you')(m) &&
    oneOf(BOARD_SCOPES, m.scope) &&
    isSeasonInfo(m.season) &&
    isArrayOf(m.entries, BOARD_SIZE, isBoardEntry) &&
    (m.you === null || isBoardEntry(m.you)),
  ...ACCOUNT_SERVER_SHAPES,
};

/** Guard for messages the server sends. Clients run it on every frame before acting on it. */
export function isServerMessage(value: unknown): value is ServerMessage {
  if (!isRecord(value) || typeof value.t !== 'string') return false;
  if (!Object.hasOwn(SERVER_SHAPES, value.t)) return false;
  if (hasForbiddenKey(value)) return false;
  return SERVER_SHAPES[value.t as ServerMessage['t']](value);
}
