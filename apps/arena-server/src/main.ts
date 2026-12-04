import { resolve } from 'node:path';
import { createArenaServer, DEFAULT_STATIC_DIR } from './server.js';
/** Entry point. Configuration comes from the environment only. */
async function main(): Promise<void> {
  const env = process.env;
  const port = Number.parseInt(env.PORT ?? '8787', 10);
  const server = await createArenaServer({
    port: Number.isInteger(port) && port >= 0 && port < 65536 ? port : 8787,
    host: env.HOST || undefined,
    staticDir: env.STATIC_DIR ? resolve(env.STATIC_DIR) : DEFAULT_STATIC_DIR,
    dataDir: resolve(env.DATA_DIR || './data'),
    trustProxy: env.TRUST_PROXY === '1' || env.TRUST_PROXY === 'true',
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
