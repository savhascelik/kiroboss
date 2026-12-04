import type { KiroEvent } from '@kiro-boss/protocol';
import { describe, expect, it } from 'vitest';
import { tagEvent } from './tag.js';
import { isHostMessage, isWebviewMessage, MAX_EVENTS_PER_MESSAGE, type HostMessage, type WebviewMessage } from '../shared/messages.js';

const raw: KiroEvent = { v: 1, at: 5, trigger: 'PostToolUse', sessionId: 'sess_x', cwd: 'C:/work/app', toolName: 'fs_write' };
const ctx = { eldest: true, ideModel: 'model-large', cliModel: 'model-mini' };

describe('host -> webview', () => {
  it('accepts what the host builds from tagged stream events', () => {
    const events = [
      tagEvent(raw, { origin: 'self' }, ctx),
      tagEvent(raw, { origin: 'other', windowId: 'w2' }, ctx),
      tagEvent({ ...raw, trigger: 'UserPromptSubmit', prompt: 'hi' }, { origin: 'cli' }, ctx),
      tagEvent({ ...raw, trigger: 'GitContribution', lines: 30, commits: 1 }, { origin: 'self' }, ctx),
    ];
    expect(isHostMessage({ type: 'events', events })).toBe(true);
    const full = Array.from({ length: MAX_EVENTS_PER_MESSAGE }, () => events[0]);
    expect(isHostMessage({ type: 'events', events: full })).toBe(true);
  });
  it('accepts every arena frame the host forwards and the duel/board shapes', () => {
    const forwarded: HostMessage[] = [
      { type: 'arena', message: { t: 'welcome', peerId: 'pabc1234', handle: 'ada', color: 'amber' } },
      { type: 'arena', message: { t: 'error', reason: 'rate-limited' } },
      { type: 'arena', message: { t: 'room.left', peerId: 'pabc1234' } },
      { type: 'arena', message: { t: 'field.pulse', peerId: 'pabc1234', category: 'write' } },
      { type: 'arena', message: { t: 'duel.declined', duelId: 'dabc1234' } },
      { type: 'arena', message: { t: 'board', entries: [], you: null } },
    ];
    for (const m of forwarded) expect(isHostMessage(m), JSON.stringify(m)).toBe(true);
  });
  it('drops malformed host messages', () => {
    const bad: unknown[] = [
      undefined,
      'init',
      [],
      { type: 'events' },
      { type: 'events', events: 'x' },
      { type: 'events', events: [{ ...raw, trigger: 'PreToolUse' }] },
      { type: 'events', events: [{ ...raw, origin: 'elsewhere' }] },
      { type: 'events', events: [{ ...raw, credits: -1 }] },
      { type: 'model', model: 7 },
      { type: 'model', model: 'm'.repeat(201) },
      { type: 'credits', credits: { used: Number.NaN, allowance: 1000, source: 'real' } },
      { type: 'credits', credits: '100' },
      { type: 'windows', windows: [{ windowId: '' }] },
      { type: 'windows', windows: [{ windowId: 'w', extra: 1 }] },
      { type: 'setup', setup: { status: 'needs-consent', paths: 'C:/x' } },
      { type: 'setup', setup: { status: 'surprise' } },
      { type: 'online', online: { status: 'connecting', handle: 'A!' } },
      { type: 'online', online: { status: 'elsewhere', handle: 'ada', peerId: 'pabc1234' } },
      { type: 'online', online: { status: 'error', reason: 'whatever' } },
      { type: 'arena', message: { t: 'field.pulse', peerId: 'pabc1234', category: 'write', code: 'x' } },
      { type: 'arena', message: { t: 'room.left', peerId: 'bad id' } },
      { type: 'arena' },
      { type: 'sound', muted: 'yes' },
      { type: 'sound' },
    ];
    for (const m of bad) expect(isHostMessage(m), JSON.stringify(m)).toBe(false);
  });
});

describe('webview -> host', () => {
  it('accepts every message the webview sends', () => {
    const sent: WebviewMessage[] = [
      { type: 'arenaSend', message: { t: 'room.join' } },
      { type: 'arenaSend', message: { t: 'board.get' } },
      { type: 'arenaSend', message: { t: 'duel.request', to: 'pabc1234' } },
      { type: 'arenaSend', message: { t: 'duel.answer', duelId: 'dabc1234', accept: true } },
      { type: 'arenaSend', message: { t: 'duel.input', duelId: 'dabc1234', input: { kind: 'aim', x: 1.5, z: -2 } } },
      { type: 'arenaSend', message: { t: 'duel.input', duelId: 'dabc1234', input: { kind: 'frost' } } },
      { type: 'arenaSend', message: { t: 'duel.forfeit', duelId: 'dabc1234' } },
      { type: 'arenaSend', message: { t: 'field.state', working: true, style: 'blade' } },
      { type: 'arenaSend', message: { t: 'field.pulse', category: 'shell' } },
      { type: 'arenaSend', message: { t: 'field.hit', bossId: 'babc1234', damage: 12 } },
      { type: 'stats', code: 0, credits: 0 },
    ];
    for (const m of sent) expect(isWebviewMessage(m), JSON.stringify(m)).toBe(true);
  });
  it('drops malformed or unsafe webview messages', () => {
    const bad: unknown[] = [
      undefined,
      'ready',
      [{ type: 'ready' }],
      { type: 'install', paths: ['C:/x'] },
      { type: 'signIn', handle: 'Ada Lovelace', color: 'amber' },
      { type: 'signIn', handle: 'ada' },
      { type: 'signIn', handle: 'ada', color: 'blue' },
      { type: 'stats', code: Number.POSITIVE_INFINITY, credits: 0 },
      { type: 'stats', code: 1 },
      { type: 'setMuted', muted: 1 },
      { type: 'setDemo' },
      { type: 'openFullTab', url: 'https://example.invalid' },
      { type: 'arenaSend', message: { t: 'field.hit', bossId: 'babc1234', damage: 41 } },
      { type: 'arenaSend', message: { t: 'duel.input', duelId: 'dabc1234', input: { kind: 'aim', x: 999, z: 0 } } },
      { type: 'arenaSend', message: { t: 'field.state', working: true, style: 'blade', cwd: 'C:/work' } },
      { type: 'arenaSend', message: { t: 'duel.input', duelId: 'dabc1234', input: { kind: 'frost', filePath: 'a.ts' } } },
      { type: 'arenaSend', message: { t: 'nope' } },
      { type: 'arenaSend' },
    ];
    for (const m of bad) expect(isWebviewMessage(m), JSON.stringify(m)).toBe(false);
  });
});
