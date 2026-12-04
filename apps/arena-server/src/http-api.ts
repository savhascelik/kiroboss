import type { IncomingMessage, ServerResponse } from 'node:http';
import { API_PREFIX, BOARD_SCOPES, HANDLE_PATTERN, isReportBody, oneOf, REPORT_MAX_BYTES, type BoardScope } from '@kiro-boss/protocol';
import { utcDay } from './board-rank.js';
import { clientIp, originAllowed } from './origin.js';
import type { Leaderboard } from './leaderboard.js';
import type { PublicView } from './public-view.js';
import { IpBuckets, type Clock, type RateLimits } from './rate-limit.js';
import type { Reports } from './reports.js';

export interface ApiOptions {
  view: PublicView;
  board: Leaderboard;
  reports: Reports;
  limits: RateLimits;
  headers: Record<string, string>;
  allowedOrigins: ReadonlySet<string>;
  trustProxy: boolean;
  now: Clock;
  wallNow: () => number;
}

/** Board JSON is rebuilt at most once per board change (or UTC day) per scope, whatever the request rate. */
interface Cached {
  rev: string;
  body: string;
}

/**
 * The public JSON API next to the site: seasons, boards, profiles and the
 * report endpoint. Per-IP rate-limited; reports also need a same-site Origin.
 * Returns false for paths outside API_PREFIX so the static handler serves them.
 */
export function createApiHandler(options: ApiOptions) {
  const { view, board, reports, limits, headers, now, wallNow } = options;
  const api = new IpBuckets(limits.apiPerMinute / 60, limits.apiPerMinute, now);
  const reportBuckets = new IpBuckets(limits.reportsPerHour / 3600, limits.reportsPerHour, now);
  const boards = new Map<BoardScope, Cached>();
  const json = (res: ServerResponse, status: number, body: string | object): void => {
    res.writeHead(status, { ...headers, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.end(typeof body === 'string' ? body : JSON.stringify(body));
  };
  const boardBody = (scope: BoardScope): string => {
    const rev = `${board.rev}:${utcDay(wallNow())}`;
    let cached = boards.get(scope);
    if (cached?.rev !== rev) {
      cached = { rev, body: JSON.stringify(view.board(scope)) };
      boards.set(scope, cached);
    }
    return cached.body;
  };
  const report = (req: IncomingMessage, res: ServerResponse, ip: string): void => {
    if (!originAllowed(req, options.allowedOrigins) || req.headers.origin === undefined) return json(res, 403, { error: 'origin' });
    if (!(req.headers['content-type'] ?? '').startsWith('application/json')) return json(res, 415, { error: 'type' });
    if (!reportBuckets.take(ip)) return json(res, 429, { error: 'rate-limited' });
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      // Past the cap the rest is read and dropped (the request timeout bounds it).
      if (size <= REPORT_MAX_BYTES) chunks.push(chunk);
    });
    req.on('end', () => {
      if (size > REPORT_MAX_BYTES) return json(res, 413, { error: 'too-large' });
      let body: unknown = null;
      try {
        body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        body = null;
      }
      if (!isReportBody(body)) return json(res, 400, { error: 'bad-report' });
      reports.add(body, wallNow());
      // The same answer whether or not the handle exists.
      json(res, 202, { ok: true });
    });
  };

  return (req: IncomingMessage, res: ServerResponse): boolean => {
    const url = new URL(req.url ?? '/', 'http://local');
    if (!url.pathname.startsWith(API_PREFIX)) return false;
    const ip = clientIp(req, options.trustProxy);
    if (!api.take(ip)) {
      json(res, 429, { error: 'rate-limited' });
      return true;
    }
    const path = url.pathname.slice(API_PREFIX.length);
    if (path === 'report') {
      if (req.method !== 'POST') json(res, 405, { error: 'method' });
      else report(req, res, ip);
      return true;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      json(res, 405, { error: 'method' });
      return true;
    }
    if (path === 'season') {
      json(res, 200, board.seasons());
    } else if (path === 'board') {
      const scope = url.searchParams.get('scope') ?? 'season';
      if (oneOf(BOARD_SCOPES, scope)) json(res, 200, boardBody(scope));
      else json(res, 400, { error: 'scope' });
    } else if (path.startsWith('profile/')) {
      const handle = path.slice('profile/'.length);
      const profile = HANDLE_PATTERN.test(handle) ? view.profile(handle) : null;
      if (profile) json(res, 200, profile);
      else json(res, 404, { error: 'not-found' });
    } else {
      json(res, 404, { error: 'not-found' });
    }
    return true;
  };
}
