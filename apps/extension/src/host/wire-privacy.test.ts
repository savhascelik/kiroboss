import { GameEngine, OnlineAdapter } from '@kiro-boss/game-engine';
import { FORBIDDEN_WIRE_KEYS, hasForbiddenKey, type KiroEvent } from '@kiro-boss/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocketServer, type WebSocket as ServerSocket } from 'ws';
import { isWebviewMessage } from '../shared/messages.js';
import { ArenaLink } from './arena-link.js';
import { loadIdentity, type SecretStore } from './identity.js';
/**
 * What leaves the extension: every frame the host link sends, captured by a fake
 * arena, while the field adapter sees events full of code, prompt, path, folder
 * and command text. None of it may reach the wire.
 */
const SECRETS = ['SECRET_PROMPT_TEXT', 'secret-folder', 'secret-file.ts', 'SECRET_COMMAND', 'const secretCode = 1'];
let wss: WebSocketServer | null = null;
let link: ArenaLink | null = null;
afterEach(async () => {
  link?.dispose();
  await new Promise<void>((done) => (wss ? wss.close(() => done()) : done()));
  wss = link = null;
});
async function until<T>(probe: () => T | undefined | null | false, ms = 4000): Promise<T> {
  const deadline = Date.now() + ms;
  for (;;) {
    const v = probe();
    if (v) return v;
    if (Date.now() > deadline) throw new Error('timed out');
    await new Promise((done) => setTimeout(done, 20));
  }
}
const event = (trigger: KiroEvent['trigger'], extra: Record<string, unknown> = {}): KiroEvent =>
  ({ v: 1, at: Date.now(), trigger, sessionId: 'sess_main', cwd: 'C:/work/secret-folder', ...extra }) as KiroEvent;

describe('no code, prompt, path or folder leaves the extension', () => {
  it('sends only categories, flags and totals for events full of private text', async () => {
    const frames: string[] = [];
    wss = new WebSocketServer({ port: 0, host: '127.0.0.1' });
    wss.on('connection', (ws: ServerSocket) => {
      ws.on('message', (data) => {
        const raw = String(data);
        frames.push(raw);
        if (JSON.parse(raw).t === 'auth') ws.send(JSON.stringify({ t: 'welcome', peerId: 'pprivacy1', handle: 'privacy-dev', color: 'amber' }));
      });
      ws.send(JSON.stringify({ t: 'hello', v: 1, nonce: 'n'.repeat(32), serverTime: Date.now() }));
    });
    await new Promise((done) => wss!.once('listening', done));
    const port = (wss.address() as { port: number }).port;
    const secrets = new Map<string, string>();
    const store: SecretStore = { get: async (k) => secrets.get(k), store: async (k, v) => void secrets.set(k, v) };
    link = new ArenaLink({ url: () => `ws://127.0.0.1:${port}/ws`, identity: () => loadIdentity(store), onState: () => {}, onMessage: () => {} });
    link.signIn('privacy-dev', 'amber');
    await until(() => link!.ready);
    const adapter = new OnlineAdapter(new GameEngine(3));
    adapter.receive({ t: 'welcome', peerId: 'pprivacy1', handle: 'privacy-dev', color: 'amber' });
    adapter.noteLocalEvent(event('UserPromptSubmit', { prompt: SECRETS[0] }), 0);
    adapter.noteLocalEvent(event('PostToolUse', { toolName: 'fs_write', filePath: SECRETS[2], lines: 12, content: SECRETS[4] }), 0);
    adapter.noteLocalEvent(event('PostToolUse', { toolName: 'execute_pwsh', command: SECRETS[3], test: 'fail' }), 0);
    for (let t = 0; t < 4000; t += 500) for (const m of adapter.flush(t)) link.send(m);
    link.send({ t: 'score.submit', points: 40, credits: 3, bosses: 1 });
    // Messages that try to carry private fields are refused before the wire, from the host and from the webview.
    expect(link.send({ t: 'field.pulse', category: 'write', path: SECRETS[2] } as never)).toBe(false);
    expect(isWebviewMessage({ type: 'arenaSend', message: { t: 'field.pulse', category: 'shell', command: SECRETS[3] } })).toBe(false);
    expect(isWebviewMessage({ type: 'arenaSend', message: { t: 'pair.grant', pairCode: 'ABCD-EFGH', nonce: 'n'.repeat(24), ts: 1, signature: 'A'.repeat(86) + '==' } })).toBe(false);
    await until(() => frames.some((f) => f.includes('score.submit')));
    const sent = frames.map((f) => JSON.parse(f) as { t: string });
    expect(sent.map((m) => m.t)).toEqual(expect.arrayContaining(['auth', 'room.join', 'field.state', 'field.pulse', 'score.submit']));
    expect(sent.find((m) => m.t === 'auth')).toMatchObject({ v: 2 });
    expect(sent.filter((m) => m.t === 'field.pulse')).toEqual(expect.arrayContaining([{ t: 'field.pulse', category: 'shell', test: 'fail' }]));
    for (const raw of frames) {
      for (const secret of SECRETS) expect(raw).not.toContain(secret);
      expect(hasForbiddenKey(JSON.parse(raw))).toBe(false);
    }
    expect(FORBIDDEN_WIRE_KEYS).toEqual(expect.arrayContaining(['prompt', 'path', 'folder', 'code']));
  });
});
