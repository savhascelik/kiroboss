import { DELEGATION_TTL_MS, PAIR_CODE_PATTERN, PAIR_CODE_TTL_MS } from '@kiro-boss/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import { HandleRegistry } from './handle-registry.js';
import { newPairCode, PairingCodes } from './pairing.js';
import { freshHandle, newIdentity, startServer, TestClient, type Identity, type TestServer } from './test-client.js';
import { authV2, claimMessage, grantMessage } from './test-watch.js';

let ts: TestServer | null = null;
const open: TestClient[] = [];
afterEach(async () => {
  for (const c of open.splice(0)) c.close();
  await ts?.stop();
  ts = null;
});
async function client(port: number) {
  const c = await TestClient.open(port);
  open.push(c);
  return c;
}
/** An owner (the extension) signed in, with a granted code. */
async function ownerWithCode(port: number, handle = freshHandle('own'), owner: Identity = newIdentity()) {
  const ext = await client(port);
  await ext.auth(handle, 'amber', owner);
  ext.send({ t: 'pair.begin' });
  const { pairCode: code, expiresAt } = await ext.next('pair.code');
  ext.send(grantMessage(owner, handle, code, expiresAt));
  expect(await ext.next('pair.granted')).toEqual({ t: 'pair.granted', pairCode: code, expiresAt });
  return { ext, handle, owner, code, expiresAt };
}

describe('pairing codes', () => {
  it('issues short codes without look-alike symbols', () => {
    for (let i = 0; i < 50; i++) expect(newPairCode()).toMatch(PAIR_CODE_PATTERN);
  });

  it('expires codes, uses them once and needs the grant first', () => {
    const codes = new PairingCodes();
    const { code } = codes.begin('ada', 0);
    expect(codes.claim(code, 1)).toBeNull();
    expect(codes.grant('ada', code, 1)).toBe(true);
    expect(codes.claim(code, PAIR_CODE_TTL_MS + 1)).toBeNull();
    const second = codes.begin('ada', 10).code;
    codes.grant('ada', second, 11);
    expect(codes.claim(second, 12)).toBe('ada');
    expect(codes.claim(second, 13)).toBeNull();
  });

  it('expires delegations after their lifetime', () => {
    const registry = new HandleRegistry(undefined);
    const owner = newIdentity().publicKey;
    const browser = newIdentity().publicKey;
    registry.claim('ada', owner, 0);
    registry.addDelegate('ada', browser, 0);
    expect(registry.claim('ada', browser, DELEGATION_TTL_MS - 1)).toBe('delegate');
    expect(registry.claim('ada', browser, DELEGATION_TTL_MS + 1)).toBe('handle-taken');
  });
});

describe('pairing over the wire', () => {
  it('lets a paired browser key act for the same handle (no more handle-taken)', async () => {
    ts = await startServer();
    const port = ts.server.port;
    const { ext, handle, code } = await ownerWithCode(port);
    const browser = newIdentity();
    const site = await client(port);
    site.sendAuth(handle, 'teal', browser);
    expect(await site.error()).toBe('handle-taken');
    site.send(claimMessage(browser, code));
    expect((await site.next('pair.ok')).handle).toBe(handle);
    const linked = await ext.next('pair.linked');
    const tab = await client(port);
    authV2(tab, handle, browser, 'teal');
    expect((await tab.next('welcome')).handle).toBe(handle);
    expect(await tab.next('account')).toMatchObject({ role: 'delegate', visibility: 'public' });
    // A delegate may switch visibility but not submit scores or manage pairing.
    tab.send({ t: 'score.submit', points: 10, credits: 1 });
    expect(await tab.error()).toBe('not-allowed');
    tab.send({ t: 'pair.begin' });
    expect(await tab.error()).toBe('not-allowed');
    ext.send({ t: 'pair.list' });
    expect((await ext.next('pair.delegates')).delegates.map((d) => d.id)).toEqual([linked.delegate.id]);
    // The code is spent.
    site.send(claimMessage(newIdentity(), code));
    expect(await site.error()).toBe('pair-invalid');
    // The paired browser and the extension are one player: no duel between them.
    ext.send({ t: 'room.join' });
    await ext.next('room.state');
    tab.send({ t: 'room.join' });
    await tab.next('room.state');
    tab.send({ t: 'duel.request', to: ext.peerId });
    expect(await tab.error()).toBe('bad-message');
  });

  it('closes and refuses a revoked browser key', async () => {
    ts = await startServer();
    const port = ts.server.port;
    const { ext, handle, code } = await ownerWithCode(port);
    const browser = newIdentity();
    const site = await client(port);
    site.send(claimMessage(browser, code));
    await site.next('pair.ok');
    const { delegate } = await ext.next('pair.linked');
    const tab = await client(port);
    authV2(tab, handle, browser);
    await tab.next('welcome');
    ext.send({ t: 'pair.revoke', id: delegate.id });
    expect((await ext.next('pair.delegates')).delegates).toEqual([]);
    expect(await tab.error()).toBe('revoked');
    expect(await tab.closed).toBe(4001);
    const retry = await client(port);
    authV2(retry, handle, browser);
    expect(await retry.error()).toBe('handle-taken');
  });

  it('rejects a grant or claim signed with the wrong key, and an unknown code', async () => {
    ts = await startServer();
    const port = ts.server.port;
    const owner = newIdentity();
    const handle = freshHandle('wk');
    const ext = await client(port);
    await ext.auth(handle, 'amber', owner);
    ext.send({ t: 'pair.begin' });
    const { pairCode: code, expiresAt } = await ext.next('pair.code');
    ext.send(grantMessage(newIdentity(), handle, code, expiresAt));
    expect(await ext.error()).toBe('auth-failed');
    const browser = newIdentity();
    const site = await client(port);
    // Not granted yet: the code cannot be claimed.
    site.send(claimMessage(browser, code));
    expect(await site.error()).toBe('pair-invalid');
    ext.send(grantMessage(owner, handle, code, expiresAt));
    await ext.next('pair.granted');
    site.send(claimMessage(browser, code, newIdentity()));
    expect(await site.error()).toBe('auth-failed');
    site.send(claimMessage(browser, 'ZZZZ-ZZZZ'));
    expect(await site.error()).toBe('pair-invalid');
    // The wrong-key attempt did not burn the code.
    site.send(claimMessage(browser, code));
    expect((await site.next('pair.ok')).handle).toBe(handle);
  });

  it('rejects a replayed grant', async () => {
    ts = await startServer();
    const port = ts.server.port;
    const owner = newIdentity();
    const handle = freshHandle('rg');
    const ext = await client(port);
    await ext.auth(handle, 'amber', owner);
    ext.send({ t: 'pair.begin' });
    const first = await ext.next('pair.code');
    const grant = grantMessage(owner, handle, first.pairCode, first.expiresAt);
    ext.send(grant);
    await ext.next('pair.granted');
    ext.send({ t: 'pair.begin' });
    const second = await ext.next('pair.code');
    ext.send({ ...grant, pairCode: second.pairCode });
    expect(await ext.error()).toBe('replayed');
  });
});
