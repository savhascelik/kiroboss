import { DuelSim } from '@kiro-boss/game-engine';
import { CLIENT_NONCE_PATTERN, isWatchServerMessage, PAIR_CODE_PATTERN, type WatchServerMessage } from '@kiro-boss/protocol';
import { describe, expect, it } from 'vitest';
import { DuelWatch } from './duel-watch.js';
import { OPEN_VSX_URL } from './open-vsx.js';
import { clientNonce, normalizePairCode } from './signed.js';
import { siteEndpoints } from './site-api.js';
import { parseRoute, routeHash } from './site-route.js';
import { SpectatorField } from './spectate-field.js';

type PlayerPacket = Extract<WatchServerMessage, { t: 'watch.player' }>;
const player = (events: PlayerPacket['events'], state: PlayerPacket['state'] = 'working'): PlayerPacket => ({
  t: 'watch.player',
  key: 'player:mira',
  handle: 'mira',
  color: 'emerald',
  seed: 4242,
  state,
  rank: 3,
  events,
});
function fingerprint(field: SpectatorField): string {
  const w = field.world;
  return JSON.stringify({
    tick: w.tick,
    heroes: w.heroes.map((h) => [h.label, h.spirit, h.pos.x.toFixed(4), h.pos.z.toFixed(4)]),
    foes: w.foes.map((f) => [f.kind, f.phase, f.pos.x.toFixed(4), f.pos.z.toFixed(4)]),
  });
}
function run(): SpectatorField {
  const field = new SpectatorField(player([{ category: 'write', test: null }]));
  for (let i = 0; i < 120; i++) field.update(1 / 60);
  field.apply(player([{ category: 'shell', test: 'fail' }, { category: 'read', test: null }, { category: 'web', test: null }]));
  for (let i = 0; i < 240; i++) field.update(1 / 60);
  field.apply(player([], 'resting'));
  for (let i = 0; i < 60; i++) field.update(1 / 60);
  return field;
}

describe('site routes and inputs', () => {
  it('parses every page and falls back to the demo for anything else', () => {
    expect(parseRoute('')).toEqual({ page: 'demo' });
    expect(parseRoute('#watch/mira')).toEqual({ page: 'watch', handle: 'mira' });
    expect(parseRoute('#duel/dabc1234')).toEqual({ page: 'duel', duelId: 'dabc1234' });
    expect(parseRoute('#board/today')).toEqual({ page: 'board', scope: 'today' });
    expect(parseRoute('#board/nope')).toEqual({ page: 'board', scope: 'season' });
    expect(parseRoute('#u/mira')).toEqual({ page: 'profile', handle: 'mira' });
    expect(parseRoute('#watch/../../etc')).toEqual({ page: 'demo' });
    expect(parseRoute('#u/<script>')).toEqual({ page: 'demo' });
    for (const hash of ['#watch/mira', '#duel/dabc1234', '#board', '#board/preseason', '#u/mira']) expect(routeHash(parseRoute(hash))).toBe(hash);
  });
  it('reads pairing codes the way people type them', () => {
    expect(normalizePairCode('7kq4 m2xd')).toBe('7KQ4-M2XD');
    expect(normalizePairCode('7KQ4-M2XD')).toMatch(PAIR_CODE_PATTERN);
    expect(normalizePairCode('7KQ4-M2X0')).toBeNull();
    expect(normalizePairCode('OI11-ABCD')).toBeNull();
    expect(normalizePairCode('ABC')).toBeNull();
    expect(clientNonce()).toMatch(CLIENT_NONCE_PATTERN);
    expect(clientNonce()).not.toBe(clientNonce());
  });
  it('derives the arena endpoints from the page or from ?arena=', () => {
    expect(siteEndpoints(new URLSearchParams(), { protocol: 'https:', host: 'boss.flownie.com' })).toEqual({
      ws: 'wss://boss.flownie.com/ws',
      watch: 'wss://boss.flownie.com/watch',
      http: 'https://boss.flownie.com',
    });
    expect(siteEndpoints(new URLSearchParams('arena=ws://127.0.0.1:8787/ws'), { protocol: 'https:', host: 'x.test' })).toEqual({
      ws: 'ws://127.0.0.1:8787/ws',
      watch: 'ws://127.0.0.1:8787/watch',
      http: 'http://127.0.0.1:8787',
    });
    expect(OPEN_VSX_URL).toBe('https://open-vsx.org/extension/savhascelik/kiro-boss');
  });
});

describe('spectating from categories and seed only', () => {
  it('builds the same field from the same seed and pulses, with the player as a colored, named spirit', () => {
    const a = run();
    const b = run();
    expect(fingerprint(a)).toBe(fingerprint(b));
    const hero = a.world.heroes[0]!;
    expect([hero.label, hero.spirit]).toEqual(['@mira', 'emerald']);
    expect(a.world.heroes).toHaveLength(1);
    expect(a.pulses).toBe(4);
    expect(a.lastTest).toBe('fail');
    expect(a.world.stats.code).toBe(0);
    expect(a.state).toBe('resting');
  });
  it('mirrors a duel read-only with both sides named and colored', () => {
    const sim = new DuelSim({ seed: 9, ghost: 1, weapons: ['crescent', 'lance'] });
    const frames = [];
    for (let i = 0; i < 30; i++) {
      sim.tick();
      if (i % 6 === 5) frames.push(sim.snapshot());
    }
    const packet: WatchServerMessage = {
      t: 'watch.duel',
      key: 'duel:dwatch0001',
      duelId: 'dwatch0001',
      seed: 9,
      weapons: ['crescent', 'lance'],
      sides: [{ handle: 'mira', color: 'emerald' }, { handle: 'duel-champion-ghost', color: 'violet' }],
      frames,
      result: null,
    };
    expect(isWatchServerMessage(packet)).toBe(true);
    if (packet.t !== 'watch.duel') return;
    const watch = new DuelWatch(packet);
    watch.update(0.2);
    const labels = watch.world.heroes.map((h) => [h.label, h.spirit]);
    expect(labels).toEqual(expect.arrayContaining([['@mira', 'emerald']]));
    expect(watch.result).toBeNull();
    expect(watch.hud.hp).toEqual([frames.at(-1)!.spirits[0].hp, frames.at(-1)!.spirits[1].hp]);
  });
});
