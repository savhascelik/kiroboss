/**
 * Phase B account contract: signed-message replay rules, visibility, identity
 * pairing and leaderboard scopes. Signed payloads are plain ASCII strings so
 * the extension (node:crypto) and the browser (WebCrypto) sign identical bytes.
 */

/** A signed message's `ts` may differ from the server clock by at most this much. */
export const SIGNED_SKEW_MS = 120_000;
/** An `auth` must arrive within this long after the server's `hello`. */
export const AUTH_CHALLENGE_MS = 60_000;
/** Client nonce on signed messages (base64url, 16 to 48 bytes of randomness). */
export const CLIENT_NONCE_PATTERN = /^[A-Za-z0-9_-]{22,64}$/;
export const MAX_TS = 1e14;

export const VISIBILITIES = ['public', 'hidden'] as const;
export type Visibility = (typeof VISIBILITIES)[number];
export type AccountRole = 'owner' | 'delegate';

/** Pairing codes: 8 symbols without look-alikes (no 0, 1, I, O), shown as XXXX-XXXX. */
export const PAIR_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const PAIR_CODE_PATTERN = /^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/;
/** A code is claimable for this long after the server issues it, and only once. */
export const PAIR_CODE_TTL_MS = 5 * 60_000;
/** A browser key paired to a handle may act for it this long, unless revoked first. */
export const DELEGATION_TTL_MS = 7 * 24 * 3600_000;
/** Browser keys per handle; pairing another drops the oldest. */
export const MAX_DELEGATES = 3;
export const DELEGATE_ID_PATTERN = /^k[0-9a-z]{6,20}$/;

/** A key that owns a handle may move to another handle once per this period. */
export const HANDLE_CHANGE_COOLDOWN_MS = 24 * 3600_000;

/** Leaderboard tabs. `preseason` is the frozen board from before Season 1. */
export const BOARD_SCOPES = ['all', 'season', 'today', 'preseason'] as const;
export type BoardScope = (typeof BOARD_SCOPES)[number];

/** Public timestamps (board `updatedAt`, profile `lastSeen`) are floored to this grain. */
export const PUBLIC_TIME_GRAIN_MS = 3600_000;
/** Relayed activity reaches spectators this long after it happened. */
export const PUBLIC_ACTIVITY_DELAY_MS = 10_000;

export function coarseTime(ms: number, grain = PUBLIC_TIME_GRAIN_MS): number {
  return Math.max(0, Math.floor(ms / grain) * grain);
}

/** True when `ts` is within SIGNED_SKEW_MS of `now`. */
export function isFreshTimestamp(ts: number, now: number, skew = SIGNED_SKEW_MS): boolean {
  return Number.isFinite(ts) && Math.abs(now - ts) <= skew;
}

/** v2 auth: binds the server challenge, a client nonce, a timestamp and the handle. */
export function authPayloadV2(serverNonce: string, nonce: string, ts: number, handle: string): string {
  return `kiro-boss-auth:v2:${serverNonce}:${nonce}:${ts}:${handle}`;
}

/**
 * Signed by the extension's owner key: whoever claims `code` before
 * `codeExpiresAt` may act for `handle`.
 */
export function delegationPayload(handle: string, code: string, codeExpiresAt: number, nonce: string, ts: number): string {
  return `kiro-boss-delegate:v1:${handle}:${code}:${codeExpiresAt}:${nonce}:${ts}`;
}

/** Signed by the browser key that claims a pairing code (proof of possession). */
export function pairClaimPayload(code: string, publicKey: string, nonce: string, ts: number): string {
  return `kiro-boss-pair:v1:${code}:${publicKey}:${nonce}:${ts}`;
}

export interface DelegateInfo {
  id: string;
  /** Floored to the hour. */
  createdAt: number;
  expiresAt: number;
}

export interface SeasonInfo {
  /** 0 is the Preseason archive, 1.. the numbered seasons. */
  id: number;
  name: string;
  startedAt: number;
  endedAt: number | null;
}
export const SEASON_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 ]{0,23}$/;

