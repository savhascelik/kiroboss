import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { Arena } from './arena.js';
import { Gateway } from './gateway.js';
import { createStaticHandler } from './http-static.js';
import { IpLimits, resolveLimits, type RateLimits } from './rate-limit.js';
export type { RateLimits } from './rate-limit.js';
/** The built showcase, relative to both `src/server.ts` and the bundled `dist/server.mjs`. */
export const DEFAULT_STATIC_DIR = fileURLToPath(new URL('../../showcase/dist/', import.meta.url));
export interface ArenaServerOptions {
  /** 0 picks a free port. Default 8787. */
  port?: number;
  host?: string;
  staticDir?: string;
  /** Where handles and the leaderboard persist. Without it, everything stays in memory. */
  dataDir?: string;
  /** Take the client IP from `X-Forwarded-For` (behind the TLS proxy). */
  trustProxy?: boolean;
  limits?: Partial<RateLimits>;
  /** Sim ticks multiplier for tests. */
  duelSpeed?: number;
  /** Seconds before an unanswered duel invite is declined. Default 20. */
  inviteSeconds?: number;
  /** Seconds a room boss lives before it leaves. Default 90. */
  bossSeconds?: number;
}
export interface ArenaServer {
  readonly port: number;
  close(): Promise<void>;
}
/** HTTP server for the showcase plus the arena WebSocket on `/ws`. */
export async function createArenaServer(options: ArenaServerOptions = {}): Promise<ArenaServer> {
  const limits = resolveLimits(options.limits);
  const now = () => performance.now();
  const ipLimits = new IpLimits(limits, now);
  const arena = new Arena({
    dataDir: options.dataDir,
    ipLimits,
    duelSpeed: options.duelSpeed && options.duelSpeed > 0 ? options.duelSpeed : 1,
    inviteSeconds: options.inviteSeconds ?? 20,
    bossSeconds: options.bossSeconds,
    now: () => Date.now(),
  });
  const http = createServer(createStaticHandler(options.staticDir ?? DEFAULT_STATIC_DIR));
  http.headersTimeout = 10_000;
  http.requestTimeout = 15_000;
  const gateway = new Gateway(http, {
    limits,
    ipLimits,
    trustProxy: options.trustProxy ?? false,
    now,
    onMessage: (peer, message) => arena.handle(peer, message),
    onClose: (peer) => arena.disconnect(peer),
  });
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
    close() {
      closing ??= (async () => {
        await gateway.close();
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
