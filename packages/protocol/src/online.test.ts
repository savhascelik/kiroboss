import { describe, expect, it } from 'vitest';
import {
  authPayload,
  cssHex,
  GHOST_HANDLE,
  hasForbiddenKey,
  isClientMessage,
  isDuelInput,
  isOnlineColor,
  isServerMessage,
  MAX_WIRE_BYTES,
  parseClientMessage,
  type ClientMessage,
  type DuelSnapshot,
  type RoomMember,
  type ServerMessage,
} from './index.js';

const key = `${'A'.repeat(43)}=`;
const sig = `${'B'.repeat(86)}==`;
const member: RoomMember = { peerId: 'pabc1234', handle: 'ada', color: 'amber', working: true, style: 'blade', inDuel: false };
const spirit = { x: -5, z: 0, facing: 1.57, action: 'run', hp: 100, charge: 1, harvests: 1 } as const;
const snapshot: DuelSnapshot = {
  tick: 240,
  countdown: 0,
  timeLeft: 56,
  spirits: [spirit, { ...spirit, x: 5, action: 'strike', hp: 94 }],
  pumpkins: [{ id: 1, x: 2, z: 3, phase: 'ripe' }],
  fx: [
    { kind: 'hit', from: 0, damage: 6, frost: false },
    { kind: 'harvest', by: 1, pumpkinId: 1 },
    { kind: 'dash', by: 0 },
  ],
};
const entry = { rank: 1, handle: 'ada', points: 1200, credits: 40, efficiency: 3000, updatedAt: 1_800_000_000_000 };

const clientMessages: ClientMessage[] = [
  { t: 'auth', v: 1, handle: 'ada', publicKey: key, signature: sig, color: 'emerald' },
  { t: 'room.join' },
  { t: 'room.leave' },
  { t: 'field.state', working: true, style: 'nova' },
  { t: 'field.pulse', category: 'write' },
  { t: 'field.hit', bossId: 'babc1234', damage: 40 },
  { t: 'duel.request', to: 'pabc1234' },
  { t: 'duel.answer', duelId: 'dabc1234', accept: true },
  { t: 'duel.bot' },
  { t: 'duel.input', duelId: 'dabc1234', input: { kind: 'aim', x: 3, z: -2 } },
  { t: 'duel.input', duelId: 'dabc1234', input: { kind: 'frost' } },
  { t: 'duel.input', duelId: 'dabc1234', input: { kind: 'dodge', x: -4.5, z: 2 } },
  { t: 'duel.forfeit', duelId: 'dabc1234' },
  { t: 'score.submit', points: 1200, credits: 40.5 },
  { t: 'board.get' },
  { t: 'ping' },
];

const serverMessages: ServerMessage[] = [
  { t: 'hello', v: 1, nonce: 'n'.repeat(24), serverTime: 1_800_000_000_000 },
  { t: 'welcome', peerId: 'pabc1234', handle: 'ada', color: 'amber' },
  { t: 'error', reason: 'rate-limited' },
  { t: 'room.state', room: 'field-1', members: [member] },
  { t: 'room.member', member },
  { t: 'room.left', peerId: 'pabc1234' },
  { t: 'field.state', peerId: 'pabc1234', working: false, style: 'swift' },
  { t: 'field.pulse', peerId: 'pabc1234', category: 'mcp' },
  { t: 'room.boss', bossId: 'babc1234', hp: 60, maxHp: 60 },
  { t: 'room.bossHp', bossId: 'babc1234', hp: 20 },
  { t: 'room.bossDown', bossId: 'babc1234', by: ['pabc1234'] },
  { t: 'duel.sent', duelId: 'dabc1234', to: 'pabc1234' },
  { t: 'duel.invite', duelId: 'dabc1234', from: member },
  { t: 'duel.declined', duelId: 'dabc1234' },
  { t: 'duel.start', duelId: 'dabc1234', seed: 77, you: 0, opponent: { kind: 'player', peerId: 'pxyz9876', handle: 'lin', color: 'rose' } },
  { t: 'duel.start', duelId: 'dabc1234', seed: 77, you: 0, opponent: { kind: 'ghost', handle: GHOST_HANDLE, color: 'violet' } },
  { t: 'duel.state', duelId: 'dabc1234', snapshot },
  { t: 'duel.end', duelId: 'dabc1234', result: { winner: null, reason: 'time', hp: [50, 50], harvests: [2, 2] } },
  { t: 'board', entries: [entry], you: null },
  { t: 'score.ok', entry },
  { t: 'pong' },
];

describe('client messages', () => {
  it.each(clientMessages.map((m) => [m.t, m] as const))('accepts %s', (_t, message) => {
    expect(isClientMessage(message)).toBe(true);
    expect(parseClientMessage(JSON.stringify(message))).toEqual(message);
  });
  it('rejects extra keys, forbidden keys and bad values', () => {
    const bad: unknown[] = [
      { t: 'room.join', extra: 1 },
      { t: 'field.pulse', category: 'write', prompt: 'hi' },
      { t: 'field.pulse', category: 'write', code: 'x' },
      { t: 'field.pulse', category: 'write', path: '/a' },
      { t: 'duel.input', duelId: 'dabc1234', input: { kind: 'aim', x: 1, z: 1, filePath: 'a.ts' } },
      { t: 'duel.request', to: 'nobody' },
      { t: 'auth', v: 1, handle: 'ada', publicKey: key, signature: sig, color: 'pearl' },
      { t: 'auth', v: 1, handle: 'A!', publicKey: key, signature: sig, color: 'amber' },
      { t: 'field.hit', bossId: 'babc1234', damage: 41 },
      { t: 'field.hit', bossId: 'babc1234', damage: 1.5 },
      { t: 'field.hit', bossId: 'babc1234', damage: 0 },
      { t: 'score.submit', points: -1, credits: 1 },
      { t: 'score.submit', points: 1, credits: Number.POSITIVE_INFINITY },
      { t: 'duel.input', duelId: 'dabc1234', input: { kind: 'aim', x: 99, z: 0 } },
      { t: 'duel.input', duelId: 'dabc1234', input: { kind: 'dodge', x: 1, z: 1, speed: 2 } },
      { t: 'duel.input', duelId: 'dabc1234', input: { kind: 'dodge', x: 1 } },
      { t: 'duel.input', duelId: 'dabc1234', input: { kind: 'dodge', x: 99, z: 0 } },
      { t: 'duel.input', duelId: 'dabc1234', input: { kind: 'roll', x: 1, z: 1 } },
      { t: 'unknown' },
      null,
      [],
    ];
    for (const message of bad) expect(isClientMessage(message), JSON.stringify(message)).toBe(false);
  });
  it('rejects oversize and broken raw frames', () => {
    expect(parseClientMessage(`{"t":"ping","pad":"${'x'.repeat(MAX_WIRE_BYTES)}"}`)).toBeNull();
    expect(parseClientMessage('{"t":')).toBeNull();
    expect(parseClientMessage('"ping"')).toBeNull();
  });
});

describe('server messages', () => {
  it.each(serverMessages.map((m, i) => [`${m.t}#${i}`, m] as const))('accepts %s', (_t, message) => {
    expect(isServerMessage(message)).toBe(true);
  });
  it('rejects extra keys, forbidden keys and bad values', () => {
    const bad: unknown[] = [
      { t: 'pong', extra: true },
      { t: 'room.member', member: { ...member, cwd: 'e:/repo' } },
      { t: 'room.member', member: { ...member, color: 'pearl' } },
      { t: 'room.state', room: 'field-1', members: Array.from({ length: 9 }, () => member) },
      { t: 'duel.state', duelId: 'dabc1234', snapshot: { ...snapshot, fx: Array.from({ length: 33 }, () => snapshot.fx[0]) } },
      { t: 'duel.state', duelId: 'dabc1234', snapshot: { ...snapshot, spirits: [spirit] } },
      { t: 'duel.start', duelId: 'dabc1234', seed: 1, you: 2, opponent: { kind: 'ghost', handle: GHOST_HANDLE, color: 'violet' } },
      { t: 'duel.start', duelId: 'dabc1234', seed: 1, you: 0, opponent: { kind: 'ghost', handle: 'ada', color: 'violet' } },
      { t: 'error', reason: 'whatever' },
      { t: 'board', entries: [{ ...entry, text: 'x' }], you: null },
    ];
    for (const message of bad) expect(isServerMessage(message), JSON.stringify(message)).toBe(false);
  });
});

describe('helpers', () => {
  it('builds the auth payload', () => {
    expect(authPayload('nonce123', 'ada')).toBe('kiro-boss-auth:v1:nonce123:ada');
  });
  it('finds forbidden keys deep and case-insensitively', () => {
    expect(hasForbiddenKey({ a: [{ b: { FilePath: 'x' } }] })).toBe(true);
    expect(hasForbiddenKey({ a: [{ b: { ok: 'x' } }] })).toBe(false);
    expect(hasForbiddenKey({ a: { b: { c: { d: { e: { f: { g: 1 } } } } } } })).toBe(true);
  });
  it('checks duel inputs, colors and hex', () => {
    expect(isDuelInput({ kind: 'frost' })).toBe(true);
    expect(isDuelInput({ kind: 'frost', x: 1 })).toBe(false);
    expect(isDuelInput({ kind: 'dodge', x: 0, z: -3 })).toBe(true);
    expect(isDuelInput({ kind: 'dodge', z: -3 })).toBe(false);
    expect(isOnlineColor('amber')).toBe(true);
    expect(isOnlineColor('pearl')).toBe(false);
    expect(cssHex(0xffa53d)).toBe('#ffa53d');
    expect(cssHex(0x00ff)).toBe('#0000ff');
  });
});
