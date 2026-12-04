import { resolve } from 'node:path';
import { SEASON_NAME_PATTERN } from '@kiro-boss/protocol';
import { createArenaServer, DEFAULT_STATIC_DIR } from './server.js';

function int(value: string | undefined, fallback: number, min: number, max: number): number {
  const n = Number.parseInt(value ?? '', 10);
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
}
function list(value: string | undefined): string[] | undefined {
  const items = value?.split(',').map((s) => s.trim()).filter(Boolean);
  return items && items.length > 0 ? items : undefined;
}

/** Entry point. Configuration comes from the environment only. */
async function main(): Promise<void> {
  const env = process.env;
  const name = env.ARENA_SEASON_NAME?.trim();
  const server = await createArenaServer({
    port: int(env.PORT, 8787, 0, 65535),
    host: env.HOST || undefined,
    staticDir: env.STATIC_DIR ? resolve(env.STATIC_DIR) : DEFAULT_STATIC_DIR,
    dataDir: resolve(env.DATA_DIR || './data'),
    bansFile: env.BANS_FILE ? resolve(env.BANS_FILE) : undefined,
    trustProxy: env.TRUST_PROXY === '1' || env.TRUST_PROXY === 'true',
    allowedOrigins: list(env.ALLOWED_ORIGINS),
    publicWs: env.PUBLIC_WS_ORIGIN && /^wss?:\/\/[A-Za-z0-9.:-]+$/.test(env.PUBLIC_WS_ORIGIN) ? env.PUBLIC_WS_ORIGIN : undefined,
    season: int(env.ARENA_SEASON, 1, 1, 10_000),
    seasonName: name && SEASON_NAME_PATTERN.test(name) ? name : undefined,
    backupHours: int(env.BACKUP_HOURS, 6, 0, 24 * 30),
  });
  console.log(`arena server listening on port ${server.port}`);
  const stop = () => {
    void server.close().finally(() => process.exit(0));
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

main().catch((error: unknown) => {
  console.error('arena server failed to start:', error instanceof Error ? error.message : error);
  process.exit(1);
});
