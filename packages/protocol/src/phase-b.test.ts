import { describe, expect, it } from 'vitest';
import {
  FORBIDDEN_WIRE_KEYS,
  handleProblem,
  handleSkeleton,
  isClientMessage,
  isPublicBoard,
  isPublicProfile,
  isReportBody,
  isServerMessage,
  isWatchClientMessage,
  isWatchServerMessage,
  parseWatchMessage,
  WATCH_MAX_BYTES,
  type PublicProfile,
} from './index.js';

const key = `${'A'.repeat(43)}=`;
const sig = `${'B'.repeat(86)}==`;
const nonce = 'n'.repeat(24);
const season = { id: 1, name: 'Season 1', startedAt: 1, endedAt: null };
const entry = { rank: 1, handle: 'ada', points: 10, credits: 10, efficiency: 100, updatedAt: 0 };
const snapshot = {
  tick: 1,
  countdown: 0,
  timeLeft: 50,
  spirits: [0, 1].map((i) => ({ x: i, z: 0, facing: 0, action: 'idle', hp: 100, charge: 0, harvests: 0 })),
  pumpkins: [],
  fx: [],
};
const profile: PublicProfile = {
  handle: 'ada',
  color: 'amber',
  state: 'offline',
  all: { rank: 1, points: 10, efficiency: 100 },
  season: { rank: null, points: 0, efficiency: 0 },
  bosses: 2,
  duels: { won: 1, lost: 0, drawn: 0 },
  since: 0,
};

const CLIENT: Record<string, unknown>[] = [
  { t: 'auth', v: 2, handle: 'ada', publicKey: key, signature: sig, color: 'amber', nonce, ts: 1 },
  { t: 'field.pulse', category: 'shell', test: 'fail' },
  { t: 'score.submit', points: 1, credits: 1, bosses: 3 },
  { t: 'board.get', scope: 'today' },
  { t: 'visibility.set', visibility: 'hidden' },
  { t: 'pair.begin' },
  { t: 'pair.grant', pairCode: 'ABCD-EF23', nonce, ts: 1, signature: sig },
  { t: 'pair.claim', pairCode: 'ABCD-EF23', publicKey: key, nonce, ts: 1, signature: sig },
  { t: 'pair.list' },
  { t: 'pair.revoke', id: 'all' },
  { t: 'pair.revoke', id: 'kabcdef12' },
];
const SERVER: Record<string, unknown>[] = [
  { t: 'account', handle: 'ada', role: 'delegate', visibility: 'public' },
  { t: 'pair.code', pairCode: 'ABCD-EF23', expiresAt: 5 },
  { t: 'pair.granted', pairCode: 'ABCD-EF23', expiresAt: 5 },
  { t: 'pair.ok', handle: 'ada', expiresAt: 5 },
  { t: 'pair.linked', delegate: { id: 'kabcdef12', createdAt: 0, expiresAt: 9 } },
  { t: 'pair.delegates', delegates: [] },
  { t: 'board.scope', scope: 'preseason', season, entries: [entry], you: null },
  { t: 'error', reason: 'replayed' },
];
const WATCH: Record<string, unknown>[] = [
  { t: 'watch.lobby', online: [{ handle: 'ada', color: 'amber', state: 'duel', rank: 2, duelId: 'dabcdef12' }], total: 1, boardRev: 3 },
  { t: 'watch.player', key: 'player:ada', handle: 'ada', color: 'amber', seed: 7, state: 'working', rank: null, events: [{ category: 'write', test: null }] },
  {
    t: 'watch.duel', key: 'duel:dabcdef12', duelId: 'dabcdef12', seed: 3, weapons: ['crescent', 'lance'],
    sides: [{ handle: 'ada', color: 'amber' }, { handle: 'duel-champion-ghost', color: 'violet' }], frames: [snapshot], result: null,
  },
  { t: 'watch.gone', key: 'duel:dabcdef12', reason: 'ended' },
];
/** Keys that could carry code, prompts, paths, folders or commands. */
const LEAKS = ['code', 'prompt', 'path', 'folder', 'folderName', 'command', 'cmd', 'cwd', 'args', 'workspace', 'filename', 'stdout', 'text'];

describe('phase B wire messages', () => {
  it('accepts every new message in its exact shape', () => {
    for (const m of CLIENT) expect(isClientMessage(m), JSON.stringify(m)).toBe(true);
    for (const m of SERVER) expect(isServerMessage(m), JSON.stringify(m)).toBe(true);
    for (const m of WATCH) expect(isWatchServerMessage(m), JSON.stringify(m)).toBe(true);
    expect(isPublicProfile(profile)).toBe(true);
    expect(isPublicBoard({ scope: 'all', season, day: null, entries: [entry] })).toBe(true);
    expect(isReportBody({ handle: 'ada', reason: 'impersonation' })).toBe(true);
  });

  it('rejects a code, prompt, path, folder or command field on every wire message', () => {
    expect(FORBIDDEN_WIRE_KEYS).toEqual(expect.arrayContaining(['command', 'folder', 'foldername', 'cwd', 'code', 'prompt', 'path']));
    for (const leak of LEAKS) {
      for (const m of CLIENT) expect(isClientMessage({ ...m, [leak]: 'x' }), `${m.t}.${leak}`).toBe(false);
      for (const m of SERVER) expect(isServerMessage({ ...m, [leak]: 'x' }), `${m.t}.${leak}`).toBe(false);
      for (const m of WATCH) expect(isWatchServerMessage({ ...m, [leak]: 'x' }), `${m.t}.${leak}`).toBe(false);
      expect(isWatchClientMessage({ t: 'watch.sub', key: 'lobby', [leak]: 'x' })).toBe(false);
      expect(isPublicProfile({ ...profile, [leak]: 'x' })).toBe(false);
      expect(isReportBody({ handle: 'ada', reason: 'other', [leak]: 'x' })).toBe(false);
    }
    // Nested too: a relayed pulse or a duel frame cannot smuggle one either.
    const nested = { ...WATCH[1], events: [{ category: 'shell', test: null, command: 'rm -rf' }] };
    expect(isWatchServerMessage(nested)).toBe(false);
    expect(isClientMessage({ t: 'field.pulse', category: 'shell', test: 'pass', folder: 'app' })).toBe(false);
  });

  it('keeps 1.0.0 shapes valid and v2 auth strict', () => {
    expect(isClientMessage({ t: 'auth', v: 1, handle: 'ada', publicKey: key, signature: sig, color: 'amber' })).toBe(true);
    expect(isClientMessage({ t: 'auth', v: 1, handle: 'ada', publicKey: key, signature: sig, color: 'amber', nonce, ts: 1 })).toBe(false);
    expect(isClientMessage({ t: 'auth', v: 2, handle: 'ada', publicKey: key, signature: sig, color: 'amber' })).toBe(false);
    expect(isClientMessage({ t: 'auth', v: 3, handle: 'ada', publicKey: key, signature: sig, color: 'amber', nonce, ts: 1 })).toBe(false);
    expect(isClientMessage({ t: 'board.get' })).toBe(true);
    expect(isClientMessage({ t: 'board.get', scope: 'ever' })).toBe(false);
    expect(isClientMessage({ t: 'pair.claim', pairCode: 'ABCD-EF01', publicKey: key, nonce, ts: 1, signature: sig })).toBe(false);
  });

  it('parses only subscribe and unsubscribe on the spectator channel', () => {
    expect(parseWatchMessage(JSON.stringify({ t: 'watch.sub', key: 'player:ada' }))).toEqual({ t: 'watch.sub', key: 'player:ada' });
    expect(parseWatchMessage(JSON.stringify({ t: 'watch.unsub', key: 'duel:dabcdef12' }))).not.toBeNull();
    for (const bad of [{ t: 'auth' }, { t: 'watch.sub', key: 'player:Ada' }, { t: 'watch.sub', key: 'room:1' }, { t: 'ping' }, { t: 'watch.sub' }]) {
      expect(parseWatchMessage(JSON.stringify(bad))).toBeNull();
    }
    expect(parseWatchMessage(JSON.stringify({ t: 'watch.sub', key: 'lobby', pad: 'x'.repeat(WATCH_MAX_BYTES) }))).toBeNull();
    expect(parseWatchMessage('{nope')).toBeNull();
  });
});

describe('handle rules', () => {
  it('blocks reserved and impersonation-prone names, also through look-alikes', () => {
    for (const h of ['admin', 'kiro', 'kiro-official', 'k1r0', 'kiiro', 'the-staff', 'off1cial', 'adm1n-team', 'support_desk', 'root', 'r00t', 'duel-champion-ghost', 'flownie']) {
      expect(handleProblem(h), h).toBe('reserved');
    }
  });

  it('flags non-ASCII look-alikes, profanity and malformed handles', () => {
    expect(handleProblem('аdmin')).toBe('lookalike');
    expect(handleProblem('ada\u200b')).toBe('lookalike');
    expect(handleProblem('sh1t-coder')).toBe('profanity');
    expect(handleProblem('n4zi')).toBe('profanity');
    expect(handleProblem('a$$')).toBe('invalid');
    expect(handleProblem('Ada')).toBe('invalid');
    expect(handleProblem('ab')).toBe('invalid');
  });

  it('lets ordinary handles through', () => {
    for (const h of ['ada', 'grace-hopper', 'dev-455-3', 'pumpkin_fan', 'frost99', 'class-act', 'steady', 'model-maker', 'sharp', 'nazim', 'nazif', 'nazife']) {
      expect(handleProblem(h), h).toBeNull();
    }
    expect(handleSkeleton('K1-I-R0')).toBe('kiro');
  });
});
