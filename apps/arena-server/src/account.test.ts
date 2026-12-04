import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { HANDLE_CHANGE_COOLDOWN_MS, SIGNED_SKEW_MS } from '@kiro-boss/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import { HandleRegistry } from './handle-registry.js';
import { ReplayGuard } from './replay.js';
import { freshHandle, newIdentity, startServer, TestClient, type TestServer } from './test-client.js';
import { api, authV2, clientNonce, WatchClient } from './test-watch.js';

let ts: TestServer | null = null;
const open: Array<{ close(): void }> = [];
async function server(options: Parameters<typeof startServer>[0] = {}) {
  ts = await startServer({ watchDelayMs: 0, ...options });
  return ts.server.port;
}
async function client(port: number) {
  const c = await TestClient.open(port);
  open.push(c);
  return c;
}
const settle = () => new Promise((done) => setTimeout(done, 200));
afterEach(async () => {
  for (const c of open.splice(0)) c.close();
  await ts?.stop();
  ts = null;
});

describe('replay protection', () => {
  it('rejects a reused nonce and a stale timestamp', () => {
    let now = 1_000_000;
    const guard = new ReplayGuard(() => now);
    expect(guard.check('n1', now)).toBe('ok');
    guard.remember('n1', now);
    expect(guard.check('n1', now)).toBe('replayed');
    expect(guard.check('n2', now - SIGNED_SKEW_MS - 1)).toBe('stale');
    expect(guard.check('n2', now + SIGNED_SKEW_MS + 1)).toBe('stale');
    now += 2 * SIGNED_SKEW_MS + 2;
    guard.sweep();
    expect(guard.size).toBe(0);
  });

  it('accepts v2 auth once and rejects the replayed nonce and stale time on the wire', async () => {
    const port = await server();
    const id = newIdentity();
    const handle = freshHandle('rp');
    const a = await client(port);
    const nonce = clientNonce();
    authV2(a, handle, id, 'amber', nonce);
    await a.next('welcome');
    const b = await client(port);
    authV2(b, handle, id, 'amber', nonce);
    expect(await b.error()).toBe('replayed');
    authV2(b, handle, id, 'amber', clientNonce(), Date.now() - SIGNED_SKEW_MS - 5000);
    expect(await b.error()).toBe('stale');
    // A captured v2 auth cannot be replayed on another socket: the server challenge differs.
    const c = await client(port);
    const captured = authV2(a, handle, id);
    c.send(captured);
    expect(await c.error()).toBe('auth-failed');
  });
});

describe('handle rules', () => {
  it('refuses reserved, look-alike and profane handles, with 1.0.0 clients getting handle-taken', async () => {
    const port = await server();
    const v2 = await client(port);
    for (const handle of ['kiro-official', 'adm1n', 'sh1t-coder']) {
      authV2(v2, handle);
      expect(await v2.error()).toBe('handle-rejected');
    }
    const v1 = await client(port);
    v1.sendAuth('staff-team');
    expect(await v1.error()).toBe('handle-taken');
  });

  it('lets a key move to a new handle once per cooldown and keeps the old one reserved', () => {
    const registry = new HandleRegistry(undefined);
    const me = newIdentity().publicKey;
    const other = newIdentity().publicKey;
    expect(registry.claim('first-name', me, 1000)).toBe('owner');
    expect(registry.claim('second-name', me, 2000)).toBe('handle-cooldown');
    const later = 1000 + HANDLE_CHANGE_COOLDOWN_MS;
    expect(registry.claim('second-name', me, later)).toBe('owner');
    expect(registry.claim('first-name', other, later + 1)).toBe('handle-taken');
    expect(registry.claim('first-name', other, later + HANDLE_CHANGE_COOLDOWN_MS)).toBe('owner');
    expect(registry.claim('second-name', other, later + HANDLE_CHANGE_COOLDOWN_MS)).toBe('handle-taken');
  });
});

describe('visibility', () => {
  it('excludes a hidden player from the online list, spectating, profiles and boards', async () => {
    const port = await server();
    const shy = freshHandle('shy');
    const c = await TestClient.joined(port, shy);
    open.push(c);
    c.send({ t: 'score.submit', points: 900, credits: 30 });
    await c.next('score.ok');
    expect((await api(port, `/api/profile/${shy}`)).status).toBe(200);
    expect((await api(port, '/api/board?scope=season')).body.entries.map((e: { handle: string }) => e.handle)).toEqual([shy]);
    const w = await WatchClient.open(port);
    open.push(w);
    w.sub(`player:${shy}`);
    await w.next('watch.player');
    c.send({ t: 'visibility.set', visibility: 'hidden' });
    expect(await c.next('account')).toMatchObject({ handle: shy, visibility: 'hidden', role: 'owner' });
    expect(await w.next('watch.gone')).toMatchObject({ key: `player:${shy}`, reason: 'unavailable' });
    w.sub('lobby');
    w.sub(`player:${shy}`);
    expect((await w.next('watch.lobby')).online).toEqual([]);
    expect((await w.next('watch.gone')).key).toBe(`player:${shy}`);
    const missing = await api(port, '/api/profile/nobody-at-all');
    const hidden = await api(port, `/api/profile/${shy}`);
    expect([hidden.status, hidden.body]).toEqual([missing.status, missing.body]);
    for (const scope of ['all', 'season', 'today']) expect((await api(port, `/api/board?scope=${scope}`)).body.entries).toEqual([]);
    // The player still sees its own entry.
    c.send({ t: 'board.get' });
    expect((await c.next('board')).you?.handle).toBe(shy);
    c.send({ t: 'visibility.set', visibility: 'public' });
    await c.next('account');
    expect((await api(port, `/api/profile/${shy}`)).body.handle).toBe(shy);
  });
});

describe('hidden players in rooms', () => {
  it('seats a hidden handle alone, so room-mates never see it, and refuses duels aimed at it', async () => {
    const port = await server();
    const shy = freshHandle('shy');
    const mate = await TestClient.joined(port, freshHandle('mate'));
    open.push(mate);
    const c = await client(port);
    await c.auth(shy);
    c.send({ t: 'visibility.set', visibility: 'hidden' });
    await c.next('account');
    c.send({ t: 'room.join' });
    const solo = await c.next('room.state');
    expect(solo.members.map((m) => m.handle)).toEqual([shy]);
    c.send({ t: 'field.state', working: true, style: 'blade' });
    c.send({ t: 'field.pulse', category: 'write' });
    await settle();
    for (const m of mate.inbox) expect(JSON.stringify(m)).not.toContain(shy);
    // Going public seats it with others; going hidden again moves it out.
    c.send({ t: 'visibility.set', visibility: 'public' });
    expect((await c.next('room.state', 4000, (m) => m.members.length === 2)).members.map((m) => m.handle)).toContain(shy);
    expect((await mate.next('room.member')).member.handle).toBe(shy);
    c.send({ t: 'visibility.set', visibility: 'hidden' });
    expect((await mate.next('room.left')).peerId).toBe(c.peerId);
    expect((await c.next('room.state', 4000, (m) => m.room.startsWith('solo-'))).members).toHaveLength(1);
    mate.send({ t: 'duel.request', to: c.peerId });
    expect(await mate.error()).toBe('not-in-room');
    const late = await client(port);
    await late.auth(freshHandle('late'));
    late.send({ t: 'room.join' });
    c.send({ t: 'field.pulse', category: 'shell' });
    await settle();
    // Once hidden again, nothing about the handle reaches a room-mate, old or new.
    for (const m of [...late.inbox, ...mate.inbox]) expect(JSON.stringify(m)).not.toContain(shy);
    expect(late.inbox.some((m) => m.t === 'room.state')).toBe(true);
  });
});

describe('ban list', () => {
  it('refuses banned handles and keys, closes their sockets and hides them', async () => {
    const port = await server();
    const bad = freshHandle('ban');
    const c = await TestClient.joined(port, bad);
    open.push(c);
    const key = newIdentity();
    const bansFile = join(ts!.dataDir, 'bans.json');
    writeFileSync(bansFile, JSON.stringify({ handles: [bad], keys: [key.publicKey] }), 'utf8');
    ts!.server.arena.maintain();
    expect(await c.error()).toBe('auth-failed');
    expect(await c.closed).toBe(4003);
    const again = await client(port);
    authV2(again, bad);
    expect(await again.error()).toBe('banned');
    authV2(again, freshHandle('ok'), key);
    expect(await again.error()).toBe('banned');
    expect((await api(port, `/api/profile/${bad}`)).status).toBe(404);
  });
});
