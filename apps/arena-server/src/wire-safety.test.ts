import { MAX_WIRE_BYTES } from '@kiro-boss/protocol';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { freshHandle, startServer, TestClient, type TestServer } from './test-client.js';
let ts: TestServer;
let clients: TestClient[] = [];
const joined = async () => {
  const c = await TestClient.joined(ts.server.port, freshHandle());
  clients.push(c);
  return c;
};
beforeEach(async () => {
  ts = await startServer();
});
afterEach(async () => {
  for (const c of clients) c.close();
  clients = [];
  await ts.stop();
});
const LEAKY: ReadonlyArray<[string, Record<string, unknown>]> = [
  ['prompt', { t: 'field.pulse', category: 'write', prompt: 'refactor the billing module' }],
  ['code', { t: 'field.pulse', category: 'write', code: 'const secret = 1;' }],
  ['path', { t: 'field.pulse', category: 'write', path: 'C:/work/app/src/index.ts' }],
  ['nested filePath', { t: 'duel.input', duelId: 'dabcdef12', input: { kind: 'aim', x: 1, z: 1, filePath: 'src/a.ts' } }],
  ['upper-case CWD', { t: 'field.state', working: true, style: 'blade', CWD: '/home/dev/project' }],
  ['content in score', { t: 'score.submit', points: 10, credits: 1, content: 'diff --git' }],
  ['extra key', { t: 'field.pulse', category: 'write', extra: 1 }],
  ['unknown type', { t: 'field.teleport', x: 1 }],
  ['bad color', { t: 'auth', v: 1, handle: 'someone', publicKey: 'A'.repeat(43) + '=', signature: 'A'.repeat(86) + '==', color: 'pearl' }],
  ['bad damage', { t: 'field.hit', bossId: 'babcdef12', damage: 41 }],
];
describe('wire safety', () => {
  it.each(LEAKY)('rejects a message with %s and never relays it', async (_label, message) => {
    const a = await joined();
    const b = await joined();
    a.send(message);
    expect(await a.error()).toBe('bad-message');
    expect(await b.count('field.pulse', 150)).toBe(0);
    expect(await b.count('field.state', 0)).toBe(0);
    expect(b.inbox.filter((m) => m.t !== 'room.member')).toEqual([]);
  });
  it('rejects forbidden keys even before auth', async () => {
    const c = await TestClient.open(ts.server.port);
    clients.push(c);
    c.send({ t: 'ping', prompt: 'hello' });
    expect(await c.error()).toBe('bad-message');
  });
  it('rejects non-JSON and binary frames', async () => {
    const a = await joined();
    a.ws.send('{not json');
    expect(await a.error()).toBe('bad-message');
    a.ws.send(Buffer.from(JSON.stringify({ t: 'ping' })), { binary: true });
    expect(await a.error()).toBe('bad-message');
  });
  it('closes the socket on an oversize frame', async () => {
    const a = await joined();
    const b = await joined();
    a.ws.send(JSON.stringify({ t: 'field.pulse', category: 'write', pad: 'x'.repeat(MAX_WIRE_BYTES * 2) }));
    expect(await a.closed).toBe(1009);
    expect(await b.count('field.pulse', 100)).toBe(0);
  });
});
