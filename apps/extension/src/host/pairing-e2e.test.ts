import { PAIR_CODE_TTL_MS, isServerMessage, type ClientMessage, type ServerMessage } from '@kiro-boss/protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import WebSocket from 'ws';
import { freshHandle, startServer, type TestServer } from '../../../arena-server/src/test-client.js';
import { identityFromPair, type Identity as BrowserIdentity, type KeyPair } from '../../../showcase/src/online/key-pair.js';
import { authV2, pairClaim } from '../../../showcase/src/online/signed.js';
import { ArenaLink } from './arena-link.js';
import { loadIdentity, type SecretStore } from './identity.js';
/**
 * Identity pairing end to end: the extension host's ArenaLink (owner key, signs
 * the delegation itself) and the site's own claim and v2 sign-in code with a
 * WebCrypto key, against the real arena server.
 */
const memorySecrets = (): SecretStore => {
  const map = new Map<string, string>();
  return { get: async (k) => map.get(k), store: async (k, v) => void map.set(k, v) };
};
async function until<T>(what: string, probe: () => T | undefined | null | false, ms = 4000): Promise<T> {
  const deadline = Date.now() + ms;
  for (;;) {
    const value = probe();
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
    await new Promise((done) => setTimeout(done, 20));
  }
}
const browserKey = async (): Promise<BrowserIdentity> =>
  identityFromPair((await crypto.subtle.generateKey({ name: 'Ed25519' }, false, ['sign', 'verify'])) as unknown as KeyPair);
/** A browser socket as the site opens it: waits for hello, then sends what `first` builds. */
class Browser {
  readonly inbox: ServerMessage[] = [];
  readonly closed: Promise<number>;
  private constructor(private readonly ws: WebSocket) {
    ws.on('message', (data) => {
      const value: unknown = JSON.parse(String(data));
      if (isServerMessage(value)) this.inbox.push(value);
    });
    this.closed = new Promise((done) => ws.on('close', (code) => done(code)));
  }
  static async open(port: number, first: (serverNonce: string) => Promise<ClientMessage>): Promise<Browser> {
    const b = new Browser(new WebSocket(`ws://127.0.0.1:${port}/ws`));
    const hello = await until('hello', () => b.inbox.find((m) => m.t === 'hello'));
    if (hello.t === 'hello') b.ws.send(JSON.stringify(await first(hello.nonce)));
    return b;
  }
  got<T extends ServerMessage['t']>(t: T): Promise<Extract<ServerMessage, { t: T }>> {
    return until(t, () => this.inbox.find((m) => m.t === t) as Extract<ServerMessage, { t: T }> | undefined);
  }
  close(): void {
    this.ws.close();
  }
}
let server: TestServer | null = null;
const cleanup: Array<{ close(): void } | ArenaLink> = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const c of cleanup.splice(0)) (c instanceof ArenaLink ? c.dispose() : c.close());
  await server?.stop();
  server = null;
});
/** The extension signs in, asks for a code and grants it; returns the code only once the arena confirmed it. */
async function ownerWithCode() {
  server = await startServer();
  const inbox: ServerMessage[] = [];
  const secrets = memorySecrets();
  const link = new ArenaLink({
    url: () => `ws://127.0.0.1:${server!.server.port}/ws`,
    identity: () => loadIdentity(secrets),
    onState: () => {},
    onMessage: (m) => inbox.push(m),
  });
  cleanup.push(link);
  const handle = freshHandle('pair');
  link.signIn(handle, 'amber');
  await until('owner online', () => link.ready);
  expect(link.send({ t: 'pair.begin' })).toBe(true);
  const granted = await until('pair.granted', () => inbox.find((m) => m.t === 'pair.granted'));
  if (granted.t !== 'pair.granted') throw new Error('unreachable');
  return { link, inbox, handle, code: granted.pairCode, port: server.server.port };
}
const now = () => Date.now();

describe('identity pairing, extension host and site', () => {
  it('pairs a browser key: claim, then a v2 sign-in as a delegate of the same handle', async () => {
    const { inbox, handle, code, port } = await ownerWithCode();
    const key = await browserKey();
    const claim = await Browser.open(port, () => pairClaim(key, code, now()));
    cleanup.push(claim);
    expect((await claim.got('pair.ok')).handle).toBe(handle);
    await until('pair.linked', () => inbox.find((m) => m.t === 'pair.linked'));
    const tab = await Browser.open(port, (nonce) => authV2(key, nonce, handle, 'teal', now()));
    cleanup.push(tab);
    expect((await tab.got('welcome')).handle).toBe(handle);
    expect(await tab.got('account')).toMatchObject({ handle, role: 'delegate', visibility: 'public' });
  });

  it('closes a revoked browser and refuses its key afterwards', async () => {
    const { link, inbox, handle, code, port } = await ownerWithCode();
    const key = await browserKey();
    cleanup.push(await Browser.open(port, () => pairClaim(key, code, now())));
    const linked = await until('pair.linked', () => inbox.find((m) => m.t === 'pair.linked'));
    const tab = await Browser.open(port, (nonce) => authV2(key, nonce, handle, 'teal', now()));
    cleanup.push(tab);
    await tab.got('welcome');
    if (linked.t !== 'pair.linked') throw new Error('unreachable');
    expect(link.send({ t: 'pair.revoke', id: linked.delegate.id })).toBe(true);
    expect((await tab.got('error')).reason).toBe('revoked');
    expect(await tab.closed).toBe(4001);
    const retry = await Browser.open(port, (nonce) => authV2(key, nonce, handle, 'teal', now()));
    cleanup.push(retry);
    expect((await retry.got('error')).reason).toBe('handle-taken');
  });

  it('refuses a claim signed by another key, and the code still works for the right one', async () => {
    const { handle, code, port } = await ownerWithCode();
    const key = await browserKey();
    const thief = await browserKey();
    // Claims the browser's public key, but signs with a different private key.
    const forged: BrowserIdentity = { publicKey: key.publicKey, sign: (p) => thief.sign(p) };
    const bad = await Browser.open(port, () => pairClaim(forged, code, now()));
    cleanup.push(bad);
    expect((await bad.got('error')).reason).toBe('auth-failed');
    const good = await Browser.open(port, () => pairClaim(key, code, now()));
    cleanup.push(good);
    expect((await good.got('pair.ok')).handle).toBe(handle);
  });

  it('refuses an expired code', async () => {
    const { code, port } = await ownerWithCode();
    const later = Date.now() + PAIR_CODE_TTL_MS + 1000;
    vi.spyOn(Date, 'now').mockImplementation(() => later);
    const key = await browserKey();
    const late = await Browser.open(port, () => pairClaim(key, code, later));
    cleanup.push(late);
    expect((await late.got('error')).reason).toBe('pair-invalid');
  });
});
