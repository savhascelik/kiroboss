import { request } from 'node:http';
import { join, sep } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { SHOWCASE_CSP } from './http-static.js';
import { DEFAULT_STATIC_DIR } from './server.js';
import { startServer, type TestServer } from './test-client.js';
let ts: TestServer;
beforeAll(async () => {
  ts = await startServer();
});
afterAll(async () => {
  await ts.stop();
});
/** Raw request, so the path reaches the server exactly as written (no client-side normalization). */
function get(path: string, method = 'GET'): Promise<{ status: number; headers: Record<string, unknown>; body: string }> {
  return new Promise((done, fail) => {
    const req = request({ host: '127.0.0.1', port: ts.server.port, path, method }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk: string) => (body += chunk));
      res.on('end', () => done({ status: res.statusCode ?? 0, headers: res.headers, body }));
    });
    req.on('error', fail);
    req.end();
  });
}
describe('static showcase', () => {
  it('defaults to the showcase build output', () => {
    expect(DEFAULT_STATIC_DIR.replace(/[\\/]+$/, '').endsWith(join('apps', 'showcase', 'dist'))).toBe(true);
  });
  it('serves index.html at / with the strict policy headers', async () => {
    const res = await get('/');
    expect(res.status).toBe(200);
    expect(res.body).toContain('<title>Kiro Boss</title>');
    expect(res.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(res.headers['content-security-policy']).toBe(SHOWCASE_CSP);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
  });
  it('serves assets with long caching', async () => {
    const res = await get('/assets/app.js?v=1');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('text/javascript; charset=utf-8');
    expect(res.headers['cache-control']).toContain('immutable');
  });
  it('never leaves the static root', async () => {
    for (const path of ['/../package.json', '/%2e%2e/package.json', '/..%2fpackage.json', '/..\\package.json', '/%00']) {
      expect((await get(path)).status, path).toBe(404);
    }
    expect((await get('/missing.js')).status).toBe(404);
    expect(ts.staticDir.endsWith(`${sep}public`)).toBe(true);
  });
  it('answers health checks and refuses other methods', async () => {
    const health = await get('/healthz');
    expect(health.status).toBe(200);
    expect(health.body).toBe('ok');
    expect((await get('/', 'POST')).status).toBe(405);
    const head = await get('/', 'HEAD');
    expect(head.status).toBe(200);
    expect(head.body).toBe('');
  });
  it('upgrades WebSockets only on /ws', async () => {
    const ws = new WebSocket(`ws://127.0.0.1:${ts.server.port}/other`);
    const status = await new Promise<number>((done) => {
      ws.on('unexpected-response', (_req, res) => done(res.statusCode ?? 0));
      ws.on('open', () => done(101));
    });
    expect(status).toBe(404);
  });
});
