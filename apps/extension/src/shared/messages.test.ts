import type { KiroEvent } from '@kiro-boss/protocol';
import { describe, expect, it } from 'vitest';
import { isHostMessage, isWebviewMessage, type HostMessage, type InitState, type WebviewMessage } from './messages.js';

const event: KiroEvent = { v: 1, at: 1, trigger: 'PostToolUse', sessionId: 'sess_a', toolName: 'fs_write', origin: 'self', scored: true, credits: 0.2 };
const init: InitState = {
  version: '1.0.0',
  credits: { used: 436.8, allowance: 1000, source: 'real' },
  model: 'auto',
  muted: true,
  demo: false,
  setup: { status: 'needs-consent', paths: ['C:/tmp/home/.kiro/hooks/kiro-boss.json'] },
  online: { status: 'off' },
  windows: [{ windowId: 'w1' }],
  fullTab: false,
  whispers: true,
};

const hostMessages: HostMessage[] = [
  { type: 'init', state: init },
  { type: 'events', events: [event] },
  { type: 'model', model: null },
  { type: 'credits', credits: { used: 1012.5, allowance: 1000, source: 'mixed' } },
  { type: 'credits', credits: { used: 0, allowance: 1000, source: 'estimated' } },
  { type: 'setup', setup: { status: 'installed', dataDir: 'C:/tmp/home/.kiro/kiro-boss' } },
  { type: 'setup', setup: { status: 'untrusted' } },
  { type: 'windows', windows: [] },
  { type: 'online', online: { status: 'online', handle: 'ada', peerId: 'pabc1234', color: 'amber' } },
  { type: 'online', online: { status: 'error', reason: 'network' } },
  { type: 'online', online: { status: 'elsewhere', handle: 'ada' } },
  { type: 'arena', message: { t: 'pong' } },
  { type: 'sound', muted: false },
];

const webviewMessages: WebviewMessage[] = [
  { type: 'ready' },
  { type: 'install' },
  { type: 'remove' },
  { type: 'update' },
  { type: 'signIn', handle: 'ada', color: 'emerald' },
  { type: 'signOut' },
  { type: 'arenaSend', message: { t: 'duel.bot' } },
  { type: 'stats', code: 120, credits: 4.2 },
  { type: 'setMuted', muted: true },
  { type: 'setDemo', demo: true },
  { type: 'openFullTab' },
];

describe('host messages', () => {
  it.each(hostMessages.map((m, i) => [`${m.type}#${i}`, m] as const))('accepts %s', (_name, message) => {
    expect(isHostMessage(message)).toBe(true);
  });
  it('rejects extra keys, bad arena frames, too many events and bad states', () => {
    const bad: unknown[] = [
      { type: 'sound', muted: true, extra: 1 },
      { type: 'arena', message: { t: 'pong', prompt: 'x' } },
      { type: 'arena', message: { t: 'nope' } },
      { type: 'events', events: Array.from({ length: 201 }, () => event) },
      { type: 'events', events: [{ ...event, v: 2 }] },
      { type: 'init', state: { ...init, extra: true } },
      { type: 'online', online: { status: 'online', handle: 'ada', peerId: 'pabc1234', color: 'pearl' } },
      { type: 'setup', setup: { status: 'installed' } },
      { type: 'credits', credits: { used: -1, allowance: 1000, source: 'real' } },
      { type: 'credits', credits: { used: 1, allowance: 0, source: 'real' } },
      { type: 'credits', credits: { used: 1, allowance: 1000, source: 'billing' } },
      { type: 'credits', credits: { used: 1, allowance: 1000, source: 'real', extra: 1 } },
      { type: 'budget', credits: 100 },
      null,
    ];
    for (const message of bad) expect(isHostMessage(message), JSON.stringify(message)).toBe(false);
  });
});

describe('webview messages', () => {
  it.each(webviewMessages.map((m) => [m.type, m] as const))('accepts %s', (_name, message) => {
    expect(isWebviewMessage(message)).toBe(true);
  });
  it('rejects host-only arena messages, extra keys and bad colors', () => {
    const key = `${'A'.repeat(43)}=`;
    const sig = `${'B'.repeat(86)}==`;
    const bad: unknown[] = [
      { type: 'arenaSend', message: { t: 'auth', v: 1, handle: 'ada', publicKey: key, signature: sig, color: 'amber' } },
      { type: 'arenaSend', message: { t: 'score.submit', points: 1, credits: 1 } },
      { type: 'arenaSend', message: { t: 'field.pulse', category: 'write', path: 'x' } },
      { type: 'ready', extra: 1 },
      { type: 'signIn', handle: 'ada', color: 'pearl' },
      { type: 'stats', code: -1, credits: 0 },
      { type: 'unknown' },
    ];
    for (const message of bad) expect(isWebviewMessage(message), JSON.stringify(message)).toBe(false);
  });
});
