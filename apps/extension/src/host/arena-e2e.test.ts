import { GameEngine, OnlineAdapter } from '@kiro-boss/game-engine';
import type { OnlineColor, ServerMessage } from '@kiro-boss/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import { freshHandle, startServer, type TestServer } from '../../../arena-server/src/test-client.js';
import type { OnlineState } from '../shared/messages.js';
import { ArenaLink } from './arena-link.js';
import { loadIdentity, type SecretStore } from './identity.js';
/**
 * End to end: the host's ArenaLink against the real arena server, with the webview's
 * OnlineAdapter fed by what the link forwards (as the webview does through `arena` messages).
 */
function memorySecrets(): SecretStore {
  const map = new Map<string, string>();
  return { get: async (k) => map.get(k), store: async (k, v) => void map.set(k, v) };
}
interface Client {
  link: ArenaLink;
  inbox: ServerMessage[];
  states: OnlineState[];
  adapter: OnlineAdapter;
}
function client(server: TestServer): Client {
  const secrets = memorySecrets();
  const c = { inbox: [], states: [], adapter: new OnlineAdapter(new GameEngine(7)) } as unknown as Client;
  c.link = new ArenaLink({
    url: () => `ws://127.0.0.1:${server.server.port}/ws`,
    identity: () => loadIdentity(secrets),
    onState: (s) => c.states.push(s),
    onMessage: (m) => {
      c.inbox.push(m);
      c.adapter.receive(m);
    },
  });
  return c;
}
async function until<T>(what: string, probe: () => T | undefined | null | false, ms = 4000): Promise<T> {
  const deadline = Date.now() + ms;
  for (;;) {
    const value = probe();
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
    await new Promise((done) => setTimeout(done, 20));
  }
}
const got = <T extends ServerMessage['t']>(c: Client, t: T) => c.inbox.find((m) => m.t === t) as Extract<ServerMessage, { t: T }> | undefined;
let server: TestServer | null = null;
const links: ArenaLink[] = [];
afterEach(async () => {
  for (const link of links.splice(0)) link.dispose();
  await server?.stop();
  server = null;
});
async function signedIn(color: OnlineColor): Promise<Client> {
  const c = client(server!);
  links.push(c.link);
  c.link.signIn(freshHandle('ext'), color);
  await until('online', () => c.link.ready && got(c, 'room.state'));
  return c;
}
describe('extension host link against the arena server', () => {
  it('signs in with the stored Ed25519 key, joins the field and shows other members as spirits', async () => {
    server = await startServer();
    const a = await signedIn('amber');
    expect(a.states.at(-1)).toMatchObject({ status: 'online', color: 'amber' });
    expect(got(a, 'board')).toBeDefined();
    const b = await signedIn('emerald');
    const bId = (b.states.at(-1) as { peerId: string }).peerId;
    const spiritOf = (c: Client) => {
      c.adapter.engine.advance(1 / 30);
      return c.adapter.engine.world.heroes.find((h) => h.peerId === bId);
    };
    const spirit = await until('spirit', () => spiritOf(a));
    expect(spirit.peerId).toBe(bId);
    expect(spiritOf(b)).toBeUndefined();
  });
  it('starts a Ghost duel and accepts a score submit', async () => {
    server = await startServer();
    const a = await signedIn('sapphire');
    expect(a.link.send({ t: 'duel.bot' })).toBe(true);
    const start = await until('duel.start', () => got(a, 'duel.start'));
    expect(start.opponent.kind).toBe('ghost');
    expect(a.link.send({ t: 'score.submit', points: 120, credits: 12 })).toBe(true);
    const ok = await until('score.ok', () => got(a, 'score.ok'));
    expect(ok.entry.points).toBe(120);
  });
  it('stops retrying when the handle belongs to another key', async () => {
    server = await startServer();
    const a = await signedIn('amber');
    const handle = (a.states.at(-1) as { handle: string }).handle;
    const b = client(server);
    links.push(b.link);
    b.link.signIn(handle, 'crimson');
    const state = await until('error', () => b.states.find((s) => s.status === 'error'));
    expect(state).toEqual({ status: 'error', reason: 'handle-taken' });
  });
});
