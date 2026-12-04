import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { Leaderboard } from './leaderboard.js';
import { JsonStore } from './store.js';
import { freshHandle, newIdentity, startServer, TestClient } from './test-client.js';
import { api, authV2, claimMessage, grantMessage } from './test-watch.js';

const dirs: string[] = [];
const tempDir = () => {
  const dir = mkdtempSync(join(tmpdir(), 'kb-season-'));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});
const DAY = 24 * 3600_000;

describe('seasons', () => {
  it('archives the 1.0.0 board as Preseason and starts Season 1 fresh', () => {
    const dir = tempDir();
    writeFileSync(join(dir, 'leaderboard.json'), JSON.stringify({ 'old-hand': { points: 5000, credits: 100, updatedAt: 5 } }), 'utf8');
    const board = new Leaderboard(dir, { now: () => 10 * DAY });
    expect(board.seasons().current).toMatchObject({ id: 1, name: 'Season 1', endedAt: null });
    expect(board.seasons().archived.map((s) => s.name)).toEqual(['Preseason']);
    expect(board.top(50, 'preseason').map((e) => [e.handle, e.points])).toEqual([['old-hand', 5000]]);
    expect(board.top(50, 'season')).toEqual([]);
    expect(board.submit('old-hand', 5600, 110, 10 * DAY)).toMatchObject({ rank: 1, points: 600, credits: 10, efficiency: 6000 });
    expect(board.entry('old-hand', 'all')).toMatchObject({ points: 5600, credits: 110 });
    expect(board.top(50, 'preseason')[0]).toMatchObject({ points: 5000 });
    board.flush();
    expect(existsSync(join(dir, 'leaderboard.json.pre-migration'))).toBe(true);
  });

  it('gives a migrated 1.0.0 handle a default public profile', async () => {
    const dataDir = tempDir();
    writeFileSync(join(dataDir, 'leaderboard.json'), JSON.stringify({ 'old-hand': { points: 5000, credits: 100, updatedAt: 5 } }), 'utf8');
    const ts = await startServer({ dataDir });
    const profile = await api(ts.server.port, '/api/profile/old-hand');
    const missing = await api(ts.server.port, '/api/profile/never-played');
    await ts.stop();
    expect(profile.status).toBe(200);
    expect(profile.body).toMatchObject({ handle: 'old-hand', color: 'amber', state: 'offline', bosses: 0, duels: { won: 0, lost: 0, drawn: 0 } });
    expect(profile.body.all).toMatchObject({ points: 5000 });
    expect(missing.status).toBe(404);
  });

  it('archives the running season when the configured one is newer', () => {
    const dir = tempDir();
    const first = new Leaderboard(dir);
    first.submit('ada', 300, 12, 1);
    first.flush();
    const second = new Leaderboard(dir, { season: 2 });
    expect(second.season).toMatchObject({ id: 2, name: 'Season 2' });
    expect(second.seasons().archived.map((s) => s.id)).toEqual([1]);
    expect(second.top(50, 'season')).toEqual([]);
    expect(second.entry('ada', 'all')?.points).toBe(300);
  });

  it('keeps a today board that starts over at UTC midnight', () => {
    let now = 3 * DAY + 1000;
    const board = new Leaderboard(undefined, { now: () => now });
    board.submit('ada', 200, 10, now);
    expect(board.top(50, 'today').map((e) => e.points)).toEqual([200]);
    now += DAY;
    expect(board.top(50, 'today')).toEqual([]);
    board.submit('ada', 700, 20, now);
    expect(board.top(50, 'today').map((e) => [e.points, e.credits])).toEqual([[500, 10]]);
    expect(board.top(50, 'season').map((e) => e.points)).toEqual([700]);
  });

  it('floors public timestamps but keeps the own entry exact', () => {
    const board = new Leaderboard(undefined);
    board.submit('ada', 100, 10, 3_725_000);
    expect(board.top()[0]!.updatedAt).toBe(3_600_000);
    expect(board.entry('ada')!.updatedAt).toBe(3_725_000);
  });
});

describe('persistence', () => {
  it('recovers from a broken file with the newest backup', () => {
    const dir = tempDir();
    const store = new JsonStore<{ n: number }>(dir, 'doc.json');
    store.save({ n: 1 });
    store.backup(1000);
    store.save({ n: 2 });
    store.backup(2000);
    writeFileSync(join(dir, 'doc.json'), '{"n": 2, broken', 'utf8');
    const loaded = new JsonStore<{ n: number }>(dir, 'doc.json').load({ n: 0 }, (v): v is { n: number } => typeof (v as { n?: unknown }).n === 'number');
    expect(loaded).toEqual({ n: 2 });
    expect(readdirSync(dir).some((f) => f.startsWith('doc.json.broken-'))).toBe(true);
  });

  it('keeps the leaderboard, handles, delegates and profiles across a server restart', async () => {
    const dataDir = tempDir();
    const browser = newIdentity();
    const first = await startServer({ dataDir });
    const ext2 = await TestClient.open(first.server.port);
    const owner2 = newIdentity();
    const h2 = freshHandle('kept');
    await ext2.auth(h2, 'teal', owner2);
    ext2.send({ t: 'score.submit', points: 1500, credits: 40, bosses: 3 });
    await ext2.next('score.ok');
    ext2.send({ t: 'pair.begin' });
    const code = await ext2.next('pair.code');
    ext2.send(grantMessage(owner2, h2, code.pairCode, code.expiresAt));
    await ext2.next('pair.granted');
    ext2.send(claimMessage(browser, code.pairCode));
    await ext2.next('pair.ok');
    ext2.close();
    await first.stop();

    const second = await startServer({ dataDir });
    const port = second.server.port;
    const board = await api(port, '/api/board?scope=season');
    expect(board.body.entries.map((e: { handle: string; points: number }) => [e.handle, e.points])).toEqual([[h2, 1500]]);
    expect((await api(port, `/api/profile/${h2}`)).body).toMatchObject({ handle: h2, bosses: 3, season: { rank: 1, points: 1500 } });
    const again = await TestClient.open(port);
    await again.auth(h2, 'teal', owner2);
    const tab = await TestClient.open(port);
    authV2(tab, h2, browser);
    expect((await tab.next('account')).role).toBe('delegate');
    const thief = await TestClient.open(port);
    thief.sendAuth(h2);
    expect(await thief.error()).toBe('handle-taken');
    for (const c of [again, tab, thief]) c.close();
    await second.stop();
    expect(readFileSync(join(dataDir, 'handles.json'), 'utf8')).toContain(h2);
  });
});
