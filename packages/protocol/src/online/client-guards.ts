import { STRIKE_STYLES, TOOL_CATEGORIES } from '../classify.js';
import { isOnlineColor } from '../spirits.js';
import { isWeaponFamily } from '../weapons.js';
import { ACCOUNT_CLIENT_SHAPES } from './account-guards.js';
import { BOARD_SCOPES, CLIENT_NONCE_PATTERN, MAX_TS } from './account.js';
import { isDuelInput } from './duel.js';
import { hasExactKeys, hasForbiddenKey, isBool, isInt, isNum, isRecord, matches, oneOf, type Rec } from './guard-kit.js';
import {
  BOSS_ID_PATTERN,
  DUEL_ID_PATTERN,
  HANDLE_PATTERN,
  MAX_WIRE_BYTES,
  PEER_ID_PATTERN,
  PUBLIC_KEY_PATTERN,
  SIGNATURE_PATTERN,
  type ClientMessage,
} from './messages.js';

type Shape = (message: Rec) => boolean;
const only = (...keys: string[]): Shape => (m) => hasExactKeys(m, ['t', ...keys]);
/** Exact keys plus an optional duel `weapon`. */
const armed = (...keys: string[]): Shape => (m) =>
  hasExactKeys(m, ['t', ...keys], ['weapon']) && (m.weapon === undefined || isWeaponFamily(m.weapon));

const CLIENT_SHAPES: Readonly<Record<ClientMessage['t'], Shape>> = {
  auth: (m) =>
    (m.v === 1
      ? only('v', 'handle', 'publicKey', 'signature', 'color')(m)
      : m.v === 2 && only('v', 'handle', 'publicKey', 'signature', 'color', 'nonce', 'ts')(m) && matches(m.nonce, CLIENT_NONCE_PATTERN) && isInt(m.ts, 0, MAX_TS)) &&
    matches(m.handle, HANDLE_PATTERN) &&
    matches(m.publicKey, PUBLIC_KEY_PATTERN) &&
    matches(m.signature, SIGNATURE_PATTERN) &&
    isOnlineColor(m.color),
  'room.join': only(),
  'room.leave': only(),
  'field.state': (m) => only('working', 'style')(m) && isBool(m.working) && oneOf(STRIKE_STYLES, m.style),
  'field.pulse': (m) =>
    hasExactKeys(m, ['t', 'category'], ['test']) && oneOf(TOOL_CATEGORIES, m.category) && (m.test === undefined || m.test === 'pass' || m.test === 'fail'),
  'field.hit': (m) => only('bossId', 'damage')(m) && matches(m.bossId, BOSS_ID_PATTERN) && isInt(m.damage, 1, 40),
  'duel.request': (m) => armed('to')(m) && matches(m.to, PEER_ID_PATTERN),
  'duel.answer': (m) => armed('duelId', 'accept')(m) && matches(m.duelId, DUEL_ID_PATTERN) && isBool(m.accept),
  'duel.bot': armed(),
  'duel.input': (m) => only('duelId', 'input')(m) && matches(m.duelId, DUEL_ID_PATTERN) && isDuelInput(m.input),
  'duel.forfeit': (m) => only('duelId')(m) && matches(m.duelId, DUEL_ID_PATTERN),
  'score.submit': (m) =>
    hasExactKeys(m, ['t', 'points', 'credits'], ['bosses']) &&
    isInt(m.points, 0, 1e9) &&
    isNum(m.credits, 0, 1e7) &&
    (m.bosses === undefined || isInt(m.bosses, 0, 1e7)),
  'board.get': (m) => hasExactKeys(m, ['t'], ['scope']) && (m.scope === undefined || oneOf(BOARD_SCOPES, m.scope)),
  ping: only(),
  ...ACCOUNT_CLIENT_SHAPES,
};

/** Guard for messages a client sends. The server runs it on every frame. */
export function isClientMessage(value: unknown): value is ClientMessage {
  if (!isRecord(value) || typeof value.t !== 'string') return false;
  if (!Object.hasOwn(CLIENT_SHAPES, value.t)) return false;
  if (hasForbiddenKey(value)) return false;
  return CLIENT_SHAPES[value.t as ClientMessage['t']](value);
}

/** Parses one raw client frame. Returns null when it is too large, not JSON or not a valid message. */
export function parseClientMessage(raw: string): ClientMessage | null {
  if (typeof raw !== 'string' || raw.length > MAX_WIRE_BYTES) return null;
  try {
    const value: unknown = JSON.parse(raw);
    return isClientMessage(value) ? value : null;
  } catch {
    return null;
  }
}
