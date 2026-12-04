import type { WatchServerMessage } from '@kiro-boss/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import { freshHandle, startServer, TestClient, type TestServer } from './test-client.js';
import { SiteApi } from '../../showcase/src/online/site-api.js';
import { WatchLink } from '../../showcase/src/online/watch-link.js';
/**
 * The site's own data path (WatchLink for the spectator channel, SiteApi for the
 * HTTP API) against the real arena server: what a visitor's page receives.
 */
let ts: TestServer | null = null;
const open: Array<{ close(): void } | WatchLink> = [];
afterEach(async () => {
  for (const c of open.splice(0)) (c instanceof WatchLink ? c.stop() : c.close());
  await ts?.stop();
  ts = null;
});
async function until<T>(what: string, probe: () => T | undefined | null | false, ms = 5000): Promise<T> {
  const deadline = Date.now() + ms;
  for (;;) {
    const v = probe();
    if (v) return v;
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
    await new Promise((done) => setTimeout(done, 20));
  }
}
type Lobby = Extract<WatchServerMessage, { t: 'watch.lobby' }>;

describe('site data path', () => {
  it('lists, streams and profiles public players and leaves hidden ones out everywhere', async () => {
    ts = await startServer({ watchDelayMs: 0, watchIntervalMs: 100 });
    const port = ts.server.port;
    const handle = freshHandle('vis');
    const player = await TestClient.joined(port, handle, 'emerald');
    open.push(player);
    player.send({ t: 'score.submit', points: 900, credits: 30 });
    await player.next('score.ok');
    const packets: WatchServerMessage[] = [];
    const link = new WatchLink(`ws://127.0.0.1:${port}/watch`, { onPacket: (p) => packets.push(p) });
    open.push(link);
    expect(link.sub('lobby')).toBe(true);
    expect(link.sub(`player:${handle}`)).toBe(true);
    expect(link.sub('not a key')).toBe(false);
    link.start();
    const listed = (p: WatchServerMessage) => p.t === 'watch.lobby' && p.online.some((o) => o.handle === handle);
    const lobby = (await until('listed', () => packets.find(listed))) as Lobby;
    expect(lobby.online.find((o) => o.handle === handle)).toMatchObject({ color: 'emerald', state: 'resting', rank: 1, duelId: null });
    player.send({ t: 'field.pulse', category: 'write', test: 'pass' });
    const stream = await until('pulse', () => packets.find((p) => p.t === 'watch.player' && p.events.length > 0));
    expect(stream).toMatchObject({ handle, color: 'emerald', events: [{ category: 'write', test: 'pass' }] });
    const api = new SiteApi(`http://127.0.0.1:${port}`);
    expect((await api.profile(handle))?.handle).toBe(handle);
    expect((await api.board('season'))?.entries.map((e) => e.handle)).toEqual([handle]);
    expect((await api.seasons())?.current.id).toBe(1);

    packets.length = 0;
    player.send({ t: 'visibility.set', visibility: 'hidden' });
    await player.next('account');
    expect(await until('gone', () => packets.find((p) => p.t === 'watch.gone'))).toMatchObject({ key: `player:${handle}`, reason: 'unavailable' });
    const after = (await until('unlisted', () => packets.find((p) => p.t === 'watch.lobby' && !listed(p)))) as Lobby;
    expect(after.online).toEqual([]);
    expect(link.subscriptions).toEqual(['lobby']);
    expect(await api.profile(handle)).toBeNull();
    for (const scope of ['all', 'season', 'today'] as const) expect((await api.board(scope))?.entries).toEqual([]);
    expect(await api.profile('nobody-here')).toBeNull();
  });
});
