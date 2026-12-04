import { hasExactKeys, isArrayOf, isInt, isRecord, matches, oneOf, type Rec } from './guard-kit.js';
import {
  CLIENT_NONCE_PATTERN,
  DELEGATE_ID_PATTERN,
  MAX_DELEGATES,
  MAX_TS,
  PAIR_CODE_PATTERN,
  SEASON_NAME_PATTERN,
  VISIBILITIES,
  type DelegateInfo,
  type SeasonInfo,
} from './account.js';
import { HANDLE_PATTERN, PUBLIC_KEY_PATTERN, SIGNATURE_PATTERN, type ClientMessage, type ServerMessage } from './messages.js';

type Shape = (message: Rec) => boolean;
const only = (...keys: string[]): Shape => (m) => hasExactKeys(m, ['t', ...keys]);
const isTs = (v: unknown) => isInt(v, 0, MAX_TS);
const signed = (m: Rec) => matches(m.nonce, CLIENT_NONCE_PATTERN) && isTs(m.ts) && matches(m.signature, SIGNATURE_PATTERN);
const code = (m: Rec) => matches(m.pairCode, PAIR_CODE_PATTERN);

export function isDelegateInfo(value: unknown): value is DelegateInfo {
  return isRecord(value) && hasExactKeys(value, ['id', 'createdAt', 'expiresAt']) && matches(value.id, DELEGATE_ID_PATTERN) && isTs(value.createdAt) && isTs(value.expiresAt);
}

export function isSeasonInfo(value: unknown): value is SeasonInfo {
  return (
    isRecord(value) &&
    hasExactKeys(value, ['id', 'name', 'startedAt', 'endedAt']) &&
    isInt(value.id, 0, 10_000) &&
    matches(value.name, SEASON_NAME_PATTERN) &&
    isTs(value.startedAt) &&
    (value.endedAt === null || isTs(value.endedAt))
  );
}

type AccountClientType = 'visibility.set' | 'pair.begin' | 'pair.grant' | 'pair.claim' | 'pair.list' | 'pair.revoke';
/** Shapes of the Phase B account messages a client sends. */
export const ACCOUNT_CLIENT_SHAPES: Readonly<Record<AccountClientType & ClientMessage['t'], Shape>> = {
  'visibility.set': (m) => only('visibility')(m) && oneOf(VISIBILITIES, m.visibility),
  'pair.begin': only(),
  'pair.grant': (m) => only('pairCode', 'nonce', 'ts', 'signature')(m) && code(m) && signed(m),
  'pair.claim': (m) => only('pairCode', 'publicKey', 'nonce', 'ts', 'signature')(m) && code(m) && matches(m.publicKey, PUBLIC_KEY_PATTERN) && signed(m),
  'pair.list': only(),
  'pair.revoke': (m) => only('id')(m) && (m.id === 'all' || matches(m.id, DELEGATE_ID_PATTERN)),
};

type AccountServerType = 'account' | 'pair.code' | 'pair.granted' | 'pair.ok' | 'pair.linked' | 'pair.delegates';
/** Shapes of the Phase B account messages the server sends. */
export const ACCOUNT_SERVER_SHAPES: Readonly<Record<AccountServerType & ServerMessage['t'], Shape>> = {
  account: (m) =>
    only('handle', 'role', 'visibility')(m) && matches(m.handle, HANDLE_PATTERN) && oneOf(['owner', 'delegate'], m.role) && oneOf(VISIBILITIES, m.visibility),
  'pair.code': (m) => only('pairCode', 'expiresAt')(m) && code(m) && isTs(m.expiresAt),
  'pair.granted': (m) => only('pairCode', 'expiresAt')(m) && code(m) && isTs(m.expiresAt),
  'pair.ok': (m) => only('handle', 'expiresAt')(m) && matches(m.handle, HANDLE_PATTERN) && isTs(m.expiresAt),
  'pair.linked': (m) => only('delegate')(m) && isDelegateInfo(m.delegate),
  'pair.delegates': (m) => only('delegates')(m) && isArrayOf(m.delegates, MAX_DELEGATES, isDelegateInfo),
};
