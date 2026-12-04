import { isWatchServerMessage, type DuelSnapshot, type WatchServerMessage } from '@kiro-boss/protocol';
import { describe, expect, it } from 'vitest';
import { WatchHub, type DuelView, type PlayerView, type Viewer, type WatchSource } from './watch-hub.js';

function viewer(): Viewer & { got: WatchServerMessage[] } {
  const got: WatchServerMessage[] = [];
  return {
    subs: new Set(),
    got,
    sendRaw(raw) {
      const value: unknown = JSON.parse(raw);
      expect(isWatchServerMessage(value)).toBe(true);
      got.push(value as WatchServerMessage);
    },
  };
}

const snap = (tick: number): DuelSnapshot => ({
  tick,
  countdown: 0,
  timeLeft: 30,
  spirits: [0, 1].map((i) => ({ x: i, z: 0, facing: 0, action: 'run' as const, hp: 90, charge: 1, harvests: 1 })) as DuelSnapshot['spirits'],
  pumpkins: [],
  fx: [],
});

function setup() {
  let clock = 0;
  const players = new Map<string, PlayerView>([['ada', { color: 'amber', seed: 11, state: 'working', rank: 1 }]]);
  const duels = new Map<string, DuelView>([
    ['dabcdef12', { seed: 5, weapons: ['crescent', 'lance'], sides: [{ handle: 'ada', color: 'amber' }, { handle: 'duel-champion-ghost', color: 'violet' }] }],
  ]);
  const source: WatchSource = {
    lobby: () => ({ online: [], total: players.size, boardRev: 0 }),
    player: (h) => players.get(h) ?? null,
    duel: (id) => duels.get(id) ?? null,
  };
  const hub = new WatchHub(source, { now: () => clock, delayMs: 1000, intervalMs: 0 });
  return { hub, players, duels, tick: (ms: number) => (clock += ms) };
}

/** 40 pulses and 20 duel frames in one second, flushed at 2 Hz, watched by `viewers` sockets. */
function run(viewers: number) {
  const { hub, tick } = setup();
  const all = Array.from({ length: viewers }, viewer);
  for (const v of all) {
    hub.subscribe(v, 'player:ada');
    hub.subscribe(v, 'duel:dabcdef12');
  }
  const before = hub.packets;
  for (let step = 0; step < 20; step++) {
    hub.pulse('ada', { category: 'write', test: null });
    hub.pulse('ada', { category: 'shell', test: 'pass' });
    hub.duelFrame('dabcdef12', snap(step));
    tick(50);
    if (step % 10 === 9) hub.flush();
  }
  tick(1000);
  for (let i = 0; i < 4; i++) hub.flush();
  return { built: hub.packets - before, perViewer: all.map((v) => v.got.length), first: all[0]! };
}

describe('spectator aggregation', () => {
  it('builds the same number of packets for 1 viewer and for 200', () => {
    const one = run(1);
    const many = run(200);
    expect(many.built).toBe(one.built);
    // At most one packet per stream per flush: 2 duel packets, 4 player packets (16 pulses each at most).
    expect(one.built).toBe(6);
    expect(new Set(many.perViewer).size).toBe(1);
  });

  it('sends each viewer at most one packet per stream per flush, with everything in order', () => {
    const { first } = run(3);
    const duel = first.got.filter((m) => m.t === 'watch.duel');
    const ticks = duel.flatMap((m) => (m.t === 'watch.duel' ? m.frames.map((f) => f.tick) : []));
    // The at-once packet has no frame yet; then 8 + 8 frames (the cap keeps the newest), in order.
    expect(duel.length).toBeLessThanOrEqual(3);
    expect(ticks).toEqual([...ticks].sort((a, b) => a - b));
    const events = first.got.flatMap((m) => (m.t === 'watch.player' ? m.events : []));
    expect(events.length).toBe(40);
    expect(events.every((e) => Object.keys(e).sort().join() === 'category,test')).toBe(true);
  });

  it('holds pulses back for the public delay', () => {
    const { hub, tick } = setup();
    const v = viewer();
    hub.subscribe(v, 'player:ada');
    hub.pulse('ada', { category: 'web', test: null });
    tick(500);
    hub.flush();
    expect(v.got.filter((m) => m.t === 'watch.player' && m.events.length > 0)).toEqual([]);
    tick(600);
    hub.flush();
    expect(v.got.at(-1)).toMatchObject({ t: 'watch.player', seed: 11, events: [{ category: 'web', test: null }] });
  });

  it('drops a stream when its player is no longer visible and ends a duel stream after the result', () => {
    const { hub, players, tick } = setup();
    const v = viewer();
    hub.subscribe(v, 'player:ada');
    hub.subscribe(v, 'duel:dabcdef12');
    players.delete('ada');
    hub.duelEnd('dabcdef12', { winner: 0, reason: 'knockout', hp: [40, 0], harvests: [2, 1] });
    tick(10);
    hub.flush();
    expect(v.got.filter((m) => m.t === 'watch.gone').map((m) => (m.t === 'watch.gone' ? [m.key, m.reason] : []))).toEqual([
      ['player:ada', 'unavailable'],
      ['duel:dabcdef12', 'ended'],
    ]);
    expect(v.subs.size).toBe(0);
    expect(hub.subscribe(viewer(), 'player:ada')).toBe(false);
  });

  it('buffers nothing for streams nobody watches', () => {
    const { hub } = setup();
    hub.pulse('ada', { category: 'write', test: null });
    hub.duelFrame('dabcdef12', snap(1));
    expect(hub.watched('player:ada')).toBe(false);
    hub.flush();
    expect(hub.packets).toBe(0);
  });
});
