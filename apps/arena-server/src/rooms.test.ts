import { GHOST_HANDLE, ONLINE_COLORS, PEER_ID_PATTERN, ROOM_CAPACITY } from '@kiro-boss/protocol';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { freshHandle, newIdentity, startServer, TestClient, type TestServer } from './test-client.js';
let ts: TestServer;
let clients: TestClient[] = [];
const open = async () => {
  const c = await TestClient.open(ts.server.port);
  clients.push(c);
  return c;
};
const joined = async (color: (typeof ONLINE_COLORS)[number] = 'amber') => {
  const c = await TestClient.joined(ts.server.port, freshHandle(), color);
  clients.push(c);
  return c;
};
beforeEach(async () => {
  ts = await startServer({ bossSeconds: 0.4 });
});
afterEach(async () => {
  for (const c of clients) c.close();
  clients = [];
  await ts.stop();
});
describe('identity', () => {
  it('welcomes a valid Ed25519 claim', async () => {
    const c = await open();
    const handle = freshHandle();
    const welcome = await c.auth(handle, 'emerald');
    expect(welcome.handle).toBe(handle);
    expect(welcome.color).toBe('emerald');
    expect(welcome.peerId).toMatch(PEER_ID_PATTERN);
  });
  it('rejects a signature over the wrong nonce', async () => {
    const c = await open();
    c.sendAuth(freshHandle(), 'amber', newIdentity(), 'x'.repeat(32));
    expect(await c.error()).toBe('auth-failed');
  });
  it('binds a handle to the first key', async () => {
    const handle = freshHandle();
    const owner = newIdentity();
    const a = await open();
    await a.auth(handle, 'amber', owner);
    const b = await open();
    b.sendAuth(handle, 'amber', newIdentity());
    expect(await b.error()).toBe('handle-taken');
    const c = await open();
    expect((await c.auth(handle, 'amber', owner)).handle).toBe(handle);
  });
  it('reserves the ghost handle', async () => {
    const c = await open();
    c.sendAuth(GHOST_HANDLE);
    expect(await c.error()).toBe('handle-taken');
  });
  it('refuses everything but auth and ping before auth', async () => {
    const c = await open();
    c.send({ t: 'room.join' });
    expect(await c.error()).toBe('not-authenticated');
    c.send({ t: 'ping' });
    await c.next('pong');
  });
});
describe('shared field rooms', () => {
  it('caps rooms at 8 and keeps colors unique inside a room', async () => {
    const first: TestClient[] = [];
    for (let i = 0; i < ROOM_CAPACITY; i++) first.push(await joined('amber'));
    const ninth = await open();
    await ninth.auth(freshHandle(), 'amber');
    ninth.send({ t: 'room.join' });
    const state = await ninth.next('room.state');
    expect(state.room).toBe('field-2');
    expect(state.members).toHaveLength(1);
    expect(state.members[0]!.color).toBe('amber');
    first[0]!.send({ t: 'room.join' });
    const full = await first[0]!.next('room.state');
    expect(full.room).toBe('field-1');
    expect(full.members).toHaveLength(ROOM_CAPACITY);
    expect(new Set(full.members.map((m) => m.color)).size).toBe(ROOM_CAPACITY);
    expect(clients.every((c) => c.invalid === 0)).toBe(true);
  });
  it('announces joins and leaves to the other members', async () => {
    const a = await joined();
    const b = await joined('amber');
    const member = await a.next('room.member');
    expect(member.member.peerId).toBe(b.peerId);
    expect(member.member.color).not.toBe('amber');
    b.send({ t: 'room.leave' });
    expect((await a.next('room.left')).peerId).toBe(b.peerId);
  });
  it('relays pulses and state to others without echoing them', async () => {
    const a = await joined();
    const b = await joined();
    a.send({ t: 'field.pulse', category: 'write' });
    a.send({ t: 'field.state', working: true, style: 'nova' });
    const pulse = await b.next('field.pulse');
    expect(pulse).toEqual({ t: 'field.pulse', peerId: a.peerId, category: 'write' });
    const state = await b.next('field.state');
    expect(state).toEqual({ t: 'field.state', peerId: a.peerId, working: true, style: 'nova' });
    expect(await a.count('field.pulse')).toBe(0);
    expect(await a.count('field.state', 0)).toBe(0);
  });
  it('needs a seat for field messages', async () => {
    const c = await open();
    await c.auth(freshHandle());
    c.send({ t: 'field.pulse', category: 'shell' });
    expect(await c.error()).toBe('not-in-room');
  });
});
describe('room boss', () => {
  it('appears after 20 pulses with 2 members, takes capped hits and goes down', async () => {
    const a = await joined();
    const b = await joined();
    for (let i = 0; i < 20; i++) a.send({ t: 'field.pulse', category: 'write' });
    const boss = await b.next('room.boss');
    expect(boss.maxHp).toBe(60);
    expect(boss.hp).toBe(60);
    await a.next('room.boss');
    a.send({ t: 'field.hit', bossId: boss.bossId, damage: 40 });
    expect((await b.next('room.bossHp')).hp).toBe(20);
    // The member's budget is 60 per second, so the second 40 only deals 20.
    a.send({ t: 'field.hit', bossId: boss.bossId, damage: 40 });
    expect((await b.next('room.bossHp')).hp).toBe(0);
    const down = await b.next('room.bossDown');
    expect(down).toEqual({ t: 'room.bossDown', bossId: boss.bossId, by: [a.peerId] });
  });
  it('ignores hits on a stale boss id and leaves after its lifetime', async () => {
    const a = await joined();
    const b = await joined();
    for (let i = 0; i < 20; i++) b.send({ t: 'field.pulse', category: 'read' });
    const boss = await a.next('room.boss');
    a.send({ t: 'field.hit', bossId: 'bstale0000', damage: 10 });
    expect(await a.count('room.bossHp', 150)).toBe(0);
    const down = await a.next('room.bossDown', 2000);
    expect(down.bossId).toBe(boss.bossId);
    expect(down.by).toEqual([]);
  });
  it('shows a live boss to a late joiner', async () => {
    const a = await joined();
    const b = await joined();
    for (let i = 0; i < 20; i++) a.send({ t: 'field.pulse', category: 'web' });
    const boss = await b.next('room.boss');
    const c = await open();
    await c.auth(freshHandle());
    c.send({ t: 'room.join' });
    await c.next('room.state');
    expect((await c.next('room.boss')).bossId).toBe(boss.bossId);
  });
});
