import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isPublicBoard, isPublicProfile, isSeasonList } from '@kiro-boss/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import { freshHandle, startServer, TestClient, type TestServer } from './test-client.js';
import { api } from './test-watch.js';

let ts: TestServer | null = null;
afterEach(async () => {
  await ts?.stop();
  ts = null;
});
const json = { 'Content-Type': 'application/json' };

describe('public API', () => {
  it('serves seasons, boards and profiles that pass the client guards', async () => {
    ts = await startServer();
    const port = ts.server.port;
    const handle = freshHandle('pub');
    const c = await TestClient.joined(port, handle);
    c.send({ t: 'score.submit', points: 2000, credits: 25, bosses: 4 });
    await c.next('score.ok');
    const seasons = await api(port, '/api/season');
    expect(isSeasonList(seasons.body)).toBe(true);
    expect(seasons.body.current.name).toBe('Season 1');
    for (const scope of ['all', 'season', 'today', 'preseason']) {
      const board = await api(port, `/api/board?scope=${scope}`);
      expect(isPublicBoard(board.body), scope).toBe(true);
    }
    expect((await api(port, '/api/board')).body.entries[0]).toMatchObject({ handle, rank: 1, points: 2000 });
    expect((await api(port, '/api/board?scope=ever')).status).toBe(400);
    const profile = await api(port, `/api/profile/${handle}`);
    expect(isPublicProfile(profile.body)).toBe(true);
    expect(profile.body).toMatchObject({ state: 'resting', bosses: 4, duels: { won: 0, lost: 0, drawn: 0 } });
    expect((await api(port, '/api/profile/..%2fhandles')).status).toBe(404);
    expect((await api(port, '/api/nothing')).status).toBe(404);
    c.close();
  });

  it('sends the site CSP with only self and the wss endpoint', async () => {
    ts = await startServer({ publicWs: 'wss://arena.example.test' });
    for (const path of ['/', '/api/season']) {
      const csp = String((await api(ts.server.port, path)).headers['content-security-policy']);
      expect(csp).toContain("script-src 'self';");
      expect(csp).toContain("connect-src 'self' wss://arena.example.test;");
      expect(csp).not.toMatch(/unsafe-eval|script-src[^;]*unsafe-inline|https?:\/\//);
    }
  });

  it('accepts reports only from the site, with a fixed reason and no free text', async () => {
    ts = await startServer();
    const port = ts.server.port;
    const origin = { ...json, Origin: `http://127.0.0.1:${port}` };
    const body = JSON.stringify({ handle: 'some-dev', reason: 'impersonation' });
    expect((await api(port, '/api/report', { method: 'POST', headers: json, body })).status).toBe(403);
    expect((await api(port, '/api/report', { method: 'POST', headers: { ...json, Origin: 'https://evil.example' }, body })).status).toBe(403);
    expect((await api(port, '/api/report', { method: 'POST', headers: { Origin: origin.Origin, 'Content-Type': 'text/plain' }, body })).status).toBe(415);
    expect((await api(port, '/api/report', { method: 'GET' })).status).toBe(405);
    const bad = JSON.stringify({ handle: 'some-dev', reason: 'other', message: 'free text' });
    expect((await api(port, '/api/report', { method: 'POST', headers: origin, body: bad })).status).toBe(400);
    expect((await api(port, '/api/report', { method: 'POST', headers: origin, body: 'x'.repeat(400) })).status).toBe(413);
    const ok = await api(port, '/api/report', { method: 'POST', headers: origin, body });
    expect([ok.status, ok.body]).toEqual([202, { ok: true }]);
    const lines = readFileSync(join(ts.dataDir, 'reports.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    expect(lines).toEqual([{ handle: 'some-dev', reason: 'impersonation', at: expect.any(Number) }]);
  });

  it('rate-limits the API per IP', async () => {
    ts = await startServer({ limits: { apiPerMinute: 3 } });
    const statuses = [];
    for (let i = 0; i < 5; i++) statuses.push((await api(ts.server.port, '/api/season')).status);
    expect(statuses).toEqual([200, 200, 200, 429, 429]);
  });
});
