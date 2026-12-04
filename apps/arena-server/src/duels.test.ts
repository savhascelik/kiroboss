import { DuelSim } from '@kiro-boss/game-engine';
import { DUEL_ID_PATTERN, DUEL_RULES, GHOST_COLOR, GHOST_HANDLE, ghostWeapon, type DuelSnapshot } from '@kiro-boss/protocol';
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
  ts = await startServer({ duelSpeed: 20, inviteSeconds: 0.5 });
});
afterEach(async () => {
  for (const c of clients) c.close();
  clients = [];
  await ts.stop();
});
async function invite(a: TestClient, b: TestClient): Promise<string> {
  a.send({ t: 'duel.request', to: b.peerId });
  const sent = await a.next('duel.sent');
  const inv = await b.next('duel.invite');
  expect(inv.duelId).toBe(sent.duelId);
  expect(inv.duelId).toMatch(DUEL_ID_PATTERN);
  expect(inv.from.peerId).toBe(a.peerId);
  expect(sent.to).toBe(b.peerId);
  return sent.duelId;
}
describe('player duels', () => {
  it('starts after acceptance, streams state and ends with a result', async () => {
    const a = await joined();
    const b = await joined();
    const duelId = await invite(a, b);
    b.send({ t: 'duel.answer', duelId, accept: true });
    const startA = await a.next('duel.start');
    const startB = await b.next('duel.start');
    expect(startA.you).toBe(0);
    expect(startB.you).toBe(1);
    expect(startA.seed).toBe(startB.seed);
    expect(startA.opponent).toEqual({ kind: 'player', peerId: b.peerId, handle: expect.any(String), color: expect.any(String) });
    expect(startB.opponent.kind === 'player' && startB.opponent.peerId).toBe(a.peerId);
    const inDuel = await a.next('room.member', 2000, (m) => m.member.peerId === a.peerId);
    expect(inDuel.member.inDuel).toBe(true);
    a.send({ t: 'duel.input', duelId, input: { kind: 'aim', x: 2, z: 1 } });
    a.send({ t: 'duel.input', duelId, input: { kind: 'frost' } });
    const state = await b.next('duel.state');
    expect(state.duelId).toBe(duelId);
    const endA = await a.next('duel.end', 10_000);
    const endB = await b.next('duel.end', 1000);
    expect(endA.result).toEqual(endB.result);
    expect(['knockout', 'time']).toContain(endA.result.reason);
    expect(a.invalid + b.invalid).toBe(0);
  });
  it('sends declined to both sides on decline and on expiry', async () => {
    const a = await joined();
    const b = await joined();
    const first = await invite(a, b);
    b.send({ t: 'duel.answer', duelId: first, accept: false });
    expect((await a.next('duel.declined')).duelId).toBe(first);
    expect((await b.next('duel.declined')).duelId).toBe(first);
    const second = await invite(a, b);
    expect((await a.next('duel.declined', 2000)).duelId).toBe(second);
    expect((await b.next('duel.declined', 2000)).duelId).toBe(second);
    b.send({ t: 'duel.answer', duelId: second, accept: true });
    expect(await b.error()).toBe('duel-missing');
  });
  it('refuses busy peers and answers from the wrong side', async () => {
    const a = await joined();
    const b = await joined();
    const c = await joined();
    const duelId = await invite(a, b);
    c.send({ t: 'duel.request', to: b.peerId });
    expect(await c.error()).toBe('peer-busy');
    a.send({ t: 'duel.answer', duelId, accept: true });
    expect(await a.error()).toBe('duel-missing');
    a.send({ t: 'duel.bot' });
    expect(await a.error()).toBe('peer-busy');
  });
  it('gives the win to the other side when a player disconnects', async () => {
    const a = await joined();
    const b = await joined();
    const duelId = await invite(a, b);
    b.send({ t: 'duel.answer', duelId, accept: true });
    await a.next('duel.start');
    await b.next('duel.start');
    b.close();
    const end = await a.next('duel.end');
    expect(end.result.reason).toBe('disconnect');
    expect(end.result.winner).toBe(0);
  });
  it('cannot invite someone outside the room', async () => {
    const a = await joined();
    a.send({ t: 'duel.request', to: 'pnobody000' });
    expect(await a.error()).toBe('not-in-room');
  });
});
describe('duel weapons', () => {
  it('starts a player duel with the challenger and the answering weapon', async () => {
    const a = await joined();
    const b = await joined();
    a.send({ t: 'duel.request', to: b.peerId, weapon: 'hammer' });
    const { duelId } = await b.next('duel.invite');
    b.send({ t: 'duel.answer', duelId, accept: true, weapon: 'daggers' });
    expect((await a.next('duel.start')).weapons).toEqual(['hammer', 'daggers']);
    expect((await b.next('duel.start')).weapons).toEqual(['hammer', 'daggers']);
    expect(a.invalid + b.invalid).toBe(0);
  });

  it('uses the crescent blade when an older client names no weapon', async () => {
    const a = await joined();
    const b = await joined();
    const duelId = await invite(a, b);
    b.send({ t: 'duel.answer', duelId, accept: true });
    expect((await a.next('duel.start')).weapons).toEqual(['crescent', 'crescent']);
    const c = await joined();
    c.send({ t: 'duel.bot' });
    const start = await c.next('duel.start');
    expect(start.weapons).toEqual(['crescent', ghostWeapon(start.seed)]);
  });

  it('gives the ghost its seeded weapon and runs the same match as a local sim', async () => {
    const a = await joined();
    a.send({ t: 'duel.bot', weapon: 'lance' });
    const start = await a.next('duel.start');
    expect(start.weapons).toEqual(['lance', ghostWeapon(start.seed)]);
    const end = await a.next('duel.end', 10_000);
    const local = new DuelSim({ seed: start.seed, ghost: 1, weapons: start.weapons });
    while (!local.result) local.tick();
    expect(end.result).toEqual(local.result);
    expect(a.invalid).toBe(0);
  });
});

describe('duel dodges', () => {
  it('runs the same dodge-enabled match on the server and in a local sim', async () => {
    const a = await joined();
    a.send({ t: 'duel.bot', weapon: 'daggers' });
    const start = await a.next('duel.start');
    const states: DuelSnapshot[] = [];
    const playing = DUEL_RULES.countdownSeconds * 60;
    while (!states.some((s) => s.tick > playing)) states.push((await a.next('duel.state')).snapshot);
    const sentAfter = states[states.length - 1]!.tick;
    const dodge = { kind: 'dodge', x: 0, z: 4 } as const;
    a.send({ t: 'duel.input', duelId: start.duelId, input: dodge });
    const end = await a.next('duel.end', 10_000);
    while (a.inbox.some((m) => m.t === 'duel.state')) states.push((await a.next('duel.state')).snapshot);
    // The server applies the input on its next tick, which the client cannot know: replay every candidate
    // tick and require a local DuelSim that reproduces every server snapshot and the result.
    const replay = (inputTick: number | null) => {
      const local = new DuelSim({ seed: start.seed, ghost: 1, weapons: start.weapons });
      let i = 0;
      while (!local.result && i < states.length) {
        if (local.tickCount + 1 === inputTick) local.input(0, dodge);
        local.tick();
        if (local.tickCount !== states[i]!.tick && !local.result) continue;
        if (JSON.stringify(local.snapshot()) !== JSON.stringify(states[i])) return null;
        i += 1;
      }
      return i === states.length ? local.result : null;
    };
    let matched: ReturnType<typeof replay> = null;
    for (let t = sentAfter + 1; t <= sentAfter + 600 && !matched; t++) matched = replay(t);
    expect(matched).toEqual(end.result);
    expect(replay(null)).toBeNull();
    expect(a.invalid).toBe(0);
  });
});

describe('Duel Champion Ghost', () => {
  it('starts at once with zero wait and runs to a result', async () => {
    const a = await joined();
    const t0 = Date.now();
    a.send({ t: 'duel.bot' });
    const start = await a.next('duel.start');
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(start.you).toBe(0);
    expect(start.opponent).toEqual({ kind: 'ghost', handle: GHOST_HANDLE, color: GHOST_COLOR });
    expect((await a.next('room.member')).member.inDuel).toBe(true);
    await a.next('duel.state');
    const end = await a.next('duel.end', 10_000);
    expect(end.duelId).toBe(start.duelId);
    expect(['knockout', 'time']).toContain(end.result.reason);
    expect((await a.next('room.member')).member.inDuel).toBe(false);
    expect(a.invalid).toBe(0);
  });
  it('ends with a forfeit for the other side', async () => {
    const a = await joined();
    a.send({ t: 'duel.bot' });
    const start = await a.next('duel.start');
    a.send({ t: 'duel.forfeit', duelId: start.duelId });
    const end = await a.next('duel.end');
    expect(end.result).toMatchObject({ winner: 1, reason: 'forfeit' });
    a.send({ t: 'duel.input', duelId: start.duelId, input: { kind: 'frost' } });
    expect(await a.error()).toBe('duel-missing');
  });
});
