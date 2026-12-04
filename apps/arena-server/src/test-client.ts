// Test helpers: a server on an ephemeral port with a temp data dir, and a typed WebSocket client.
import { generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  authPayload,
  isServerMessage,
  type ArenaErrorReason,
  type OnlineColor,
  type ServerMessage,
} from '@kiro-boss/protocol';
import WebSocket from 'ws';
import { createArenaServer, type ArenaServer, type ArenaServerOptions } from './server.js';
export type Msg<T extends ServerMessage['t']> = Extract<ServerMessage, { t: T }>;
export interface Identity {
  publicKey: string;
  privateKey: KeyObject;
}
export function newIdentity(): Identity {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const der = publicKey.export({ format: 'der', type: 'spki' });
  return { publicKey: der.subarray(12).toString('base64'), privateKey };
}
export function signAuth(id: Identity, nonce: string, handle: string): string {
  return sign(null, Buffer.from(authPayload(nonce, handle), 'utf8'), id.privateKey).toString('base64');
}
/** Generous limits so tests exercise behavior, not throttling, unless they ask for it. */
export const TEST_LIMITS = {
  messagesPerSecond: 1000,
  messageBurst: 1000,
  pulsesPerSecond: 1000,
  hitsPerSecond: 1000,
  socketsPerIp: 64,
  authPerMinute: 1000,
  duelRequestSeconds: 0,
  scoreSubmitSeconds: 0,
};
export interface TestServer {
  server: ArenaServer;
  root: string;
  staticDir: string;
  dataDir: string;
  stop(): Promise<void>;
}
export async function startServer(options: Partial<ArenaServerOptions> = {}): Promise<TestServer> {
  const root = mkdtempSync(join(tmpdir(), 'kb-arena-'));
  const staticDir = join(root, 'public');
  const dataDir = join(root, 'data');
  mkdirSync(join(staticDir, 'assets'), { recursive: true });
  writeFileSync(join(staticDir, 'index.html'), '<!doctype html><title>Kiro Boss</title>', 'utf8');
  writeFileSync(join(staticDir, 'assets', 'app.js'), 'export {};', 'utf8');
  writeFileSync(join(root, 'package.json'), '{"private":true}', 'utf8');
  const server = await createArenaServer({
    port: 0,
    host: '127.0.0.1',
    dataDir,
    staticDir,
    duelSpeed: 20,
    ...options,
    limits: { ...TEST_LIMITS, ...options.limits },
  });
  return {
    server,
    root,
    staticDir,
    dataDir,
    async stop() {
      await server.close();
      rmSync(root, { recursive: true, force: true });
    },
  };
}
const delay = (ms: number) => new Promise((done) => setTimeout(done, ms));
let handleCounter = 0;
/** A fresh valid handle per call, so tests never collide in one data dir. */
export function freshHandle(prefix = 'dev'): string {
  handleCounter += 1;
  return `${prefix}-${process.pid % 1000}-${handleCounter}`;
}
export class TestClient {
  readonly inbox: ServerMessage[] = [];
  /** Server frames that failed the client-side guard. Must stay 0. */
  invalid = 0;
  nonce = '';
  peerId = '';
  readonly closed: Promise<number>;
  private wake: Array<() => void> = [];
  private constructor(readonly ws: WebSocket) {
    ws.on('message', (data) => {
      const value: unknown = JSON.parse(String(data));
      if (!isServerMessage(value)) this.invalid += 1;
      this.inbox.push(value as ServerMessage);
      for (const fn of this.wake.splice(0)) fn();
    });
    this.closed = new Promise((done) => ws.on('close', (code) => done(code)));
  }
  static async open(port: number): Promise<TestClient> {
    const client = new TestClient(new WebSocket(`ws://127.0.0.1:${port}/ws`));
    client.nonce = (await client.next('hello')).nonce;
    return client;
  }
  /** Opens, authenticates and joins a room. */
  static async joined(port: number, handle = freshHandle(), color: OnlineColor = 'amber'): Promise<TestClient> {
    const client = await TestClient.open(port);
    await client.auth(handle, color);
    client.send({ t: 'room.join' });
    await client.next('room.state');
    return client;
  }
  send(message: unknown): void {
    this.ws.send(JSON.stringify(message));
  }
  sendAuth(handle: string, color: OnlineColor = 'amber', id: Identity = newIdentity(), nonce = this.nonce): void {
    this.send({ t: 'auth', v: 1, handle, publicKey: id.publicKey, signature: signAuth(id, nonce, handle), color });
  }
  async auth(handle: string, color: OnlineColor = 'amber', id: Identity = newIdentity()): Promise<Msg<'welcome'>> {
    this.sendAuth(handle, color, id);
    const welcome = await this.next('welcome');
    this.peerId = welcome.peerId;
    await this.next('account');
    return welcome;
  }
  /** Removes and returns the first message of type `t`, waiting up to `timeoutMs`. */
  async next<T extends ServerMessage['t']>(t: T, timeoutMs = 4000, where: (m: Msg<T>) => boolean = () => true): Promise<Msg<T>> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const i = this.inbox.findIndex((m) => m.t === t && where(m as Msg<T>));
      if (i >= 0) return this.inbox.splice(i, 1)[0] as Msg<T>;
      const left = deadline - Date.now();
      if (left <= 0) throw new Error(`timed out waiting for ${t}; inbox: ${this.inbox.map((m) => m.t).join(',')}`);
      await new Promise<void>((done) => {
        const timer = setTimeout(done, left);
        this.wake.push(() => {
          clearTimeout(timer);
          done();
        });
      });
    }
  }
  async error(timeoutMs?: number): Promise<ArenaErrorReason> {
    return (await this.next('error', timeoutMs)).reason;
  }
  /** Waits `ms` and returns how many messages of type `t` arrived (and drops them). */
  async count(t: ServerMessage['t'], ms = 300): Promise<number> {
    await delay(ms);
    const n = this.inbox.filter((m) => m.t === t).length;
    this.inbox.splice(0, this.inbox.length, ...this.inbox.filter((m) => m.t !== t));
    return n;
  }
  close(): void {
    this.ws.close();
  }
}
