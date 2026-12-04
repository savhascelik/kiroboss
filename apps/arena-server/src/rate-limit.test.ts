import { describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { DEFAULT_LIMITS, TokenBucket } from './rate-limit.js';
import { freshHandle, startServer, TestClient } from './test-client.js';
/** Production limits, except the per-IP caps that every local test client shares. */
const STRICT = { ...DEFAULT_LIMITS, socketsPerIp: 64, authPerMinute: 1000 };
describe('token bucket', () => {
  it('refills at its rate up to its capacity', () => {
    let t = 0;
    const bucket = new TokenBucket(2, 4, () => t);
    expect([1, 2, 3, 4, 5].map(() => bucket.take())).toEqual([true, true, true, true, false]);
    t = 500;
    expect(bucket.take()).toBe(true);
    expect(bucket.take()).toBe(false);
    t = 60_000;
    expect(bucket.takeUpTo(10)).toBe(4);
  });
});
describe('arena rate limits', () => {
  it('limits pulses and closes a flooding socket with 1008', async () => {
    const ts = await startServer({ limits: STRICT });
    const a = await TestClient.joined(ts.server.port, freshHandle());
    const b = await TestClient.joined(ts.server.port, freshHandle());
    for (let i = 0; i < 60; i++) a.send({ t: 'field.pulse', category: 'write' });
    expect(await a.error()).toBe('rate-limited');
    expect(await a.closed).toBe(1008);
    expect(await b.count('field.pulse', 200)).toBeLessThanOrEqual(STRICT.pulsesPerSecond + 1);
    b.close();
    await ts.stop();
  });
  it('limits the overall message rate per socket', async () => {
    const ts = await startServer({ limits: STRICT });
    const a = await TestClient.open(ts.server.port);
    for (let i = 0; i < 100; i++) a.send({ t: 'ping' });
    expect(await a.error()).toBe('rate-limited');
    expect(await a.closed).toBe(1008);
    expect(await a.count('pong', 0)).toBeLessThanOrEqual(STRICT.messageBurst + 1);
    await ts.stop();
  });
  it('limits duel requests to one per window', async () => {
    const ts = await startServer({ limits: STRICT });
    const a = await TestClient.joined(ts.server.port, freshHandle());
    const b = await TestClient.joined(ts.server.port, freshHandle());
    a.send({ t: 'duel.request', to: b.peerId });
    const { duelId } = await a.next('duel.sent');
    b.send({ t: 'duel.answer', duelId, accept: false });
    await a.next('duel.declined');
    a.send({ t: 'duel.request', to: b.peerId });
    expect(await a.error()).toBe('rate-limited');
    a.close();
    b.close();
    await ts.stop();
  });
  it('caps auth attempts and sockets per IP', async () => {
    const ts = await startServer({ limits: { ...DEFAULT_LIMITS, authPerMinute: 2, socketsPerIp: 2 } });
    const a = await TestClient.open(ts.server.port);
    const b = await TestClient.open(ts.server.port);
    const third = new WebSocket(`ws://127.0.0.1:${ts.server.port}/ws`);
    const status = await new Promise<number>((done) => {
      third.on('unexpected-response', (_req, res) => done(res.statusCode ?? 0));
      third.on('open', () => done(101));
    });
    expect(status).toBe(429);
    a.sendAuth('not-a-valid-sig', 'amber', undefined, 'y'.repeat(32));
    expect(await a.error()).toBe('auth-failed');
    a.sendAuth('not-a-valid-sig', 'amber', undefined, 'y'.repeat(32));
    expect(await a.error()).toBe('auth-failed');
    b.sendAuth(freshHandle());
    expect(await b.error()).toBe('rate-limited');
    a.close();
    b.close();
    await ts.stop();
  });
});
