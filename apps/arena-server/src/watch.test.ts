import { WATCH_MAX_BYTES, WATCH_MAX_SUBS, type DuelSnapshot } from '@kiro-boss/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import { freshHandle, startServer, TestClient, type TestServer } from './test-client.js';
import { WatchClient } from './test-watch.js';

let ts: TestServer | null = null;
const open: Array<{ close(): void }> = [];
async function server(options: Parameters<typeof startServer>[0] = {}) {
  ts = await startServer({ watchDelayMs: 50, ...options });
  return ts.server.port;
}
async function watcher(port: number) {
  const w = await WatchClient.open(port);
  open.push(w);
  return w;
}
async function player(port: number, handle = freshHandle('ply')) {
  const c = await TestClient.joined(port, handle);
  open.push(c);
  return { c, handle };
}
afterEach(async () => {
  for (const c of open.splice(0)) c.close();
  await ts?.stop();
  ts = null;
});

describe('spectator channel is read-only and capped', () => {
  it.each([
    ['a player message', JSON.stringify({ t: 'ping' })],
    ['an auth attempt', JSON.stringify({ t: 'auth', v: 1, handle: 'ada' })],
    ['a subscribe with an extra key', JSON.stringify({ t: 'watch.sub', key: 'lobby', prompt: 'x' })],
    ['broken JSON', '{nope'],
  ])('closes the socket on %s', async (_label, frame) => {
    const w = await watcher(await server());
    w.send(frame);
    expect(await w.closed).toBe(1008);
  });

  it('closes on binary and oversize frames', async () => {
    const port = await server();
    const a = await watcher(port);
    a.ws.send(Buffer.from(JSON.stringify({ t: 'watch.sub', key: 'lobby' })), { binary: true });
    expect(await a.closed).toBe(1008);
    const b = await watcher(port);
    b.send({ t: 'watch.sub', key: 'lobby', pad: 'x'.repeat(WATCH_MAX_BYTES) });
    expect(await b.closed).toBe(1009);
  });

  it('caps subscriptions per socket and frames per second', async () => {
    const port = await server();
    const players = await Promise.all(Array.from({ length: WATCH_MAX_SUBS }, () => player(port)));
    const w = await watcher(port);
    w.sub('lobby');
    for (const p of players.slice(0, WATCH_MAX_SUBS - 1)) w.sub(`player:${p.handle}`);
    await w.next('watch.lobby');
    for (let i = 0; i < WATCH_MAX_SUBS - 1; i++) await w.next('watch.player');
    w.sub(`player:${players.at(-1)!.handle}`);
    expect(await w.closed).toBe(1008);
    const spam = await watcher(port);
    for (let i = 0; i < 20; i++) spam.sub('lobby');
    expect(await spam.closed).toBe(1008);
  });

  it('caps sockets per IP and checks the Origin of every upgrade', async () => {
    const port = await server({ limits: { watchSocketsPerIp: 2 } });
    await watcher(port);
    await watcher(port);
    expect(await WatchClient.status(port)).toBe(429);
    for (const path of ['/watch', '/ws']) {
      expect(await WatchClient.status(port, { Origin: 'https://evil.example' }, path)).toBe(403);
    }
    expect(await WatchClient.status(port, { Origin: 'https://boss.flownie.com' }, '/ws')).toBe(101);
    expect(await WatchClient.status(port, { Origin: `http://127.0.0.1:${port}` }, '/ws')).toBe(101);
  });

  it('answers an unavailable stream with watch.gone and keeps the socket', async () => {
    const w = await watcher(await server());
    w.sub('player:nobody-here');
    expect(await w.next('watch.gone')).toEqual({ t: 'watch.gone', key: 'player:nobody-here', reason: 'unavailable' });
    w.sub('lobby');
    expect((await w.next('watch.lobby')).online).toEqual([]);
  });
});

describe('spectating', () => {
  it('lists public players and relays their activity categories with a seed', async () => {
    const port = await server();
    const { c, handle } = await player(port);
    const w = await watcher(port);
    w.sub('lobby');
    w.sub(`player:${handle}`);
    expect((await w.next('watch.lobby')).online).toEqual([{ handle, color: 'amber', state: 'resting', rank: null, duelId: null }]);
    const first = await w.next('watch.player');
    c.send({ t: 'field.state', working: true, style: 'nova' });
    c.send({ t: 'field.pulse', category: 'write' });
    c.send({ t: 'field.pulse', category: 'shell', test: 'fail' });
    const later = await w.next('watch.player', 4000, (m) => m.events.length >= 2);
    expect(later).toMatchObject({ handle, seed: first.seed, state: 'working' });
    expect(later.events).toEqual([{ category: 'write', test: null }, { category: 'shell', test: 'fail' }]);
    expect(w.invalid).toBe(0);
  });

  it('streams the identical duel to spectators, read-only and at most twice a second', async () => {
    const port = await server();
    const { c, handle } = await player(port);
    const own: DuelSnapshot[] = [];
    c.ws.on('message', (data) => {
      const m = JSON.parse(String(data));
      if (m.t === 'duel.state') own.push(m.snapshot);
    });
    c.send({ t: 'duel.bot', weapon: 'hammer' });
    const start = await c.next('duel.start');
    const w = await watcher(port);
    w.sub(`duel:${start.duelId}`);
    const started = Date.now();
    const end = await c.next('duel.end', 15_000);
    const gone = await w.next('watch.gone', 4000);
    const seconds = (Date.now() - started) / 1000;
    const packets = w.inbox.filter((m) => m.t === 'watch.duel');
    expect(gone.reason).toBe('ended');
    expect(packets.length).toBeLessThanOrEqual(Math.ceil(seconds * 2) + 2);
    const last = packets.at(-1)!;
    expect(last.t === 'watch.duel' && last.result).toEqual(end.result);
    expect(last.t === 'watch.duel' && last.sides[0]).toEqual({ handle, color: 'amber' });
    for (const m of packets) {
      if (m.t !== 'watch.duel') continue;
      expect(m.seed).toBe(start.seed);
      for (const frame of m.frames) expect(own.find((s) => s.tick === frame.tick)).toEqual(frame);
    }
    expect(packets.reduce((n, m) => n + (m.t === 'watch.duel' ? m.frames.length : 0), 0)).toBeGreaterThan(5);
  });
});
