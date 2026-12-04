import { isOnlineColor, type OnlineColor } from '../spirits.js';
import { BOARD_SCOPES, MAX_TS, type BoardScope, type SeasonInfo } from './account.js';
import { isSeasonInfo } from './account-guards.js';
import { hasExactKeys, hasForbiddenKey, isArrayOf, isInt, isNum, isRecord, matches, oneOf } from './guard-kit.js';
import { BOARD_SIZE, HANDLE_PATTERN, type BoardEntry } from './messages.js';
import { isBoardEntry } from './server-guards.js';

/**
 * Public HTTP API served next to the site (JSON, GET unless noted). Hidden and
 * banned handles never appear in it; unknown, hidden and banned profiles get
 * the same 404. Timestamps are floored (PUBLIC_TIME_GRAIN_MS).
 *
 * GET  /api/season               -> SeasonList
 * GET  /api/board?scope=<scope>  -> PublicBoard (scope defaults to `season`)
 * GET  /api/profile/<handle>     -> PublicProfile | 404 { error: 'not-found' }
 * POST /api/report               <- ReportBody, -> 202 { ok: true }
 */
export const API_PREFIX = '/api/';
export const REPORT_MAX_BYTES = 256;
export const REPORT_REASONS = ['impersonation', 'offensive-handle', 'cheating', 'harassment', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export interface SeasonList {
  current: SeasonInfo;
  /** Ended seasons, newest first; Preseason has id 0. */
  archived: SeasonInfo[];
}
export interface PublicBoard {
  scope: BoardScope;
  season: SeasonInfo;
  /** UTC date (YYYY-MM-DD) for `today`, else null. */
  day: string | null;
  entries: BoardEntry[];
}
export interface ScopeStats {
  rank: number | null;
  points: number;
  efficiency: number;
}
export interface PublicProfile {
  handle: string;
  color: OnlineColor;
  /** `offline` unless a public session is connected. */
  state: 'working' | 'resting' | 'duel' | 'offline';
  all: ScopeStats;
  season: ScopeStats;
  /** Room bosses cut online plus bosses cut on the player's own field. */
  bosses: number;
  /** Player-versus-player duels only. */
  duels: { won: number; lost: number; drawn: number };
  /** Floored to the day. */
  since: number;
}
export interface ReportBody {
  handle: string;
  reason: ReportReason;
}

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const isCount = (v: unknown) => isInt(v, 0, 1e9);

export function isSeasonList(value: unknown): value is SeasonList {
  return (
    isRecord(value) &&
    hasExactKeys(value, ['current', 'archived']) &&
    isSeasonInfo(value.current) &&
    isArrayOf(value.archived, 1000, isSeasonInfo) &&
    !hasForbiddenKey(value)
  );
}
export function isPublicBoard(value: unknown): value is PublicBoard {
  return (
    isRecord(value) &&
    hasExactKeys(value, ['scope', 'season', 'day', 'entries']) &&
    oneOf(BOARD_SCOPES, value.scope) &&
    isSeasonInfo(value.season) &&
    (value.day === null || matches(value.day, DAY_PATTERN)) &&
    isArrayOf(value.entries, BOARD_SIZE, isBoardEntry) &&
    !hasForbiddenKey(value)
  );
}
function isScopeStats(value: unknown): value is ScopeStats {
  return (
    isRecord(value) &&
    hasExactKeys(value, ['rank', 'points', 'efficiency']) &&
    (value.rank === null || isInt(value.rank, 1, 1e9)) &&
    isNum(value.points, 0, 1e12) &&
    isNum(value.efficiency, 0, 1e9)
  );
}
export function isPublicProfile(value: unknown): value is PublicProfile {
  if (!isRecord(value) || hasForbiddenKey(value)) return false;
  const d = value.duels;
  return (
    hasExactKeys(value, ['handle', 'color', 'state', 'all', 'season', 'bosses', 'duels', 'since']) &&
    matches(value.handle, HANDLE_PATTERN) &&
    isOnlineColor(value.color) &&
    oneOf(['working', 'resting', 'duel', 'offline'], value.state) &&
    isScopeStats(value.all) &&
    isScopeStats(value.season) &&
    isCount(value.bosses) &&
    isRecord(d) &&
    hasExactKeys(d, ['won', 'lost', 'drawn']) &&
    isCount(d.won) &&
    isCount(d.lost) &&
    isCount(d.drawn) &&
    isInt(value.since, 0, MAX_TS)
  );
}
export function isReportBody(value: unknown): value is ReportBody {
  return (
    isRecord(value) &&
    hasExactKeys(value, ['handle', 'reason']) &&
    matches(value.handle, HANDLE_PATTERN) &&
    oneOf(REPORT_REASONS, value.reason) &&
    !hasForbiddenKey(value)
  );
}
