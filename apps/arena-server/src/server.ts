import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { ARENA_PATH, WATCH_PATH } from '@kiro-boss/protocol';
import { Arena } from './arena.js';
import { Gateway, refuse } from './gateway.js';
import { createApiHandler } from './http-api.js';
import { createStaticHandler, DEFAULT_PUBLIC_WS, securityHeaders, siteCsp } from './http-static.js';
import { clientIp, DEFAULT_ALLOWED_ORIGINS, originAllowed } from './origin.js';
import { IpLimits, resolveLimits, type RateLimits } from './rate-limit.js';
import { Reports } from './reports.js';
import { WatchGateway } from './watch-gateway.js';
export type { RateLimits } from './rate-limit.js';

/** The built showcase, relative to both `src/server.ts` and the bundled `dist/server.mjs`. */
export const DEFAULT_STATIC_DIR = fileURLToPath(new URL('../../showcase/dist/', import.meta.url));

export interface ArenaServerOptions {
  /** 0 picks a free port. Default 8787. */
  port?: number;
  host?: string;
  staticDir?: string;
  /** Where handles, boards, profiles, reports and backups persist. Without it, everything stays in memory. */
  dataDir?: string;
  /** Ban list file. Default `<dataDir>/bans.json`. */
  bansFile?: string;
  /** Take the client IP from `X-Forwarded-For` (behind the TLS proxy). */
  trustProxy?: boolean;
  /** Browser origins allowed besides this host. Default DEFAULT_ALLOWED_ORIGINS. */
  allowedOrigins?: readonly string[];
  /** WebSocket origin named in the site CSP `connect-src`. Default DEFAULT_PUBLIC_WS. */
  publicWs?: string;
  /** The season to run (default 1) and its name (default `Season <n>`). */
  season?: number;
  seasonName?: string;
  /** Hours between data backups; 0 disables. Default 6. */
  backupHours?: number;
  limits?: Partial<RateLimits>;
  /** Sim ticks multiplier for tests. */
  duelSpeed?: number;
  /** Seconds before an unanswered duel invite is declined. Default 20. */
  inviteSeconds?: number;
  /** Seconds a room boss lives before it leaves. Default 90. */
  bossSeconds?: number;
  /** Spectator flush period and activity delay in ms (tests shorten the delay). */
  watchIntervalMs?: number;
  watchDelayMs?: number;
}

export interface ArenaServer {
  readonly port: number;
  readonly arena: Arena;
  close(): Promise<void>;
}

/** HTTP server for the site and its API, the arena WebSocket on `/ws` and the spectator channel on `/watch`. */
export async function createArenaServer(options: ArenaServerOptions = {}): Promise<ArenaServer> {
  const limits = resolveLimits(options.limits);
  const now = () => performance.now();
  const wallNow = () => Date.now();
  const ipLimits = new IpLimits(limits, now);
  const trustProxy = options.trustProxy ?? false;
  const allowed = new Set(options.allowedOrigins ?? DEFAULT_ALLOWED_ORIGINS);
  const arena = new Arena({
    dataDir: options.dataDir,
    bansFile: options.bansFile,
    ipLimits,
    duelSpeed: options.duelSpeed && options.duelSpeed > 0 ? options.duelSpeed : 1,
    inviteSeconds: options.inviteSeconds ?? 20,
    bossSeconds: options.bossSeconds,
    season: options.season,
    seasonName: options.seasonName,
    watchIntervalMs: options.watchIntervalMs,
    watchDelayMs: options.watchDelayMs,
    now: wallNow,
  });
  const csp = siteCsp(options.publicWs ?? DEFAULT_PUBLIC_WS);
  const api = createApiHandler({
    view: arena.view,
    board: arena.board,
    reports: new Reports(options.dataDir),
    limits,
    headers: securityHeaders(csp),
    allowedOrigins: allowed,
    trustProxy,
    now,
    wallNow,
  });
  const serveStatic = createStaticHandler(options.staticDir ?? DEFAULT_STATIC_DIR, csp);
  const http = createServer((req, res) => {
    if (!api(req, res)) serveStatic(req, res);
  });
  http.headersTimeout = 10_000;
  http.requestTimeout = 15_000;
  const gateway = new Gateway({
    limits,
    ipLimits,
    now,
    wallNow,
    onMessage: (peer, message) => arena.handle(peer, message),
    onClose: (peer) => arena.disconnect(peer),
  });
  const watch = new WatchGateway({ limits, now, hub: arena.hub });
  http.on('upgrade', (req, socket, head: Buffer) => {
    const path = (req.url ?? '').split('?')[0];
    if (path !== ARENA_PATH && path !== WATCH_PATH) return refuse(socket, '404 Not Found');
    if (!originAllowed(req, allowed)) return refuse(socket, '403 Forbidden');
    const ip = clientIp(req, trustProxy);
    const refused = path === ARENA_PATH ? gateway.upgrade(req, socket, head, ip) : watch.upgrade(req, socket, head, ip);
    if (refused) refuse(socket, refused);
  });
  const backupHours = options.backupHours ?? 6;
  const backups = options.dataDir && backupHours > 0 ? setInterval(() => arena.backup(), backupHours * 3600_000) : null;
  backups?.unref();
  await new Promise<void>((resolve, reject) => {
    http.once('error', reject);
    http.listen(options.port ?? 8787, options.host, () => {
      http.off('error', reject);
      resolve();
    });
  });
  const port = (http.address() as AddressInfo).port;
  let closing: Promise<void> | null = null;
  return {
    port,
    arena,
    close() {
      closing ??= (async () => {
        if (backups) clearInterval(backups);
        await gateway.close();
        await watch.close();
        arena.close();
        await new Promise<void>((resolve) => {
          http.close(() => resolve());
          http.closeAllConnections();
        });
      })();
      return closing;
    },
  };
}
