// Test helpers for Phase B: v2 auth and pairing signatures, and a spectator client.
import { randomBytes, sign } from 'node:crypto';
import { request } from 'node:http';
import {
  authPayloadV2,
  delegationPayload,
  isWatchServerMessage,
  pairClaimPayload,
  type OnlineColor,
  type WatchServerMessage,
} from '@kiro-boss/protocol';
import WebSocket from 'ws';
import { newIdentity, type Identity, type TestClient } from './test-client.js';

export const clientNonce = () => randomBytes(18).toString('base64url');
const sig = (id: Identity, payload: string) => sign(null, Buffer.from(payload, 'utf8'), id.privateKey).toString('base64');

export function authV2(c: TestClient, handle: string, id: Identity = newIdentity(), color: OnlineColor = 'amber', nonce = clientNonce(), ts = Date.now()) {
  const message = { t: 'auth', v: 2, handle, publicKey: id.publicKey, color, nonce, ts, signature: sig(id, authPayloadV2(c.nonce, nonce, ts, handle)) };
  c.send(message);
  return message;
}

export function grantMessage(owner: Identity, handle: string, code: string, expiresAt: number, nonce = clientNonce(), ts = Date.now()) {
  return { t: 'pair.grant', pairCode: code, nonce, ts, signature: sig(owner, delegationPayload(handle, code, expiresAt, nonce, ts)) };
}

export function claimMessage(browser: Identity, code: string, signer: Identity = browser, nonce = clientNonce(), ts = Date.now()) {
  return { t: 'pair.claim', pairCode: code, publicKey: browser.publicKey, nonce, ts, signature: sig(signer, pairClaimPayload(code, browser.publicKey, nonce, ts)) };
}

/** Raw HTTP request; returns status, headers and the parsed JSON body (or the text). */
export function api(port: number, path: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}) {
  return new Promise<{ status: number; headers: Record<string, unknown>; body: any }>((done, fail) => {
    const req = request({ host: '127.0.0.1', port, path, method: init.method ?? 'GET', headers: init.headers }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (chunk: string) => (text += chunk));
      res.on('end', () => {
        let body: unknown = text;
        try {
          body = JSON.parse(text);
        } catch {
          // Plain text answer.
        }
        done({ status: res.statusCode ?? 0, headers: res.headers, body });
      });
    });
    req.on('error', fail);
    req.end(init.body);
  });
}

export type WatchMsg<T extends WatchServerMessage['t']> = Extract<WatchServerMessage, { t: T }>;

/** A spectator socket on /watch that records every packet. */
export class WatchClient {
  readonly inbox: WatchServerMessage[] = [];
  invalid = 0;
  readonly opened: Promise<void>;
  readonly closed: Promise<number>;
  private constructor(readonly ws: WebSocket) {
    ws.on('message', (data) => {
      const value: unknown = JSON.parse(String(data));
      if (!isWatchServerMessage(value)) this.invalid += 1;
      this.inbox.push(value as WatchServerMessage);
    });
    this.opened = new Promise((done, fail) => {
      ws.once('open', () => done());
      ws.once('unexpected-response', (_req, res) => fail(new Error(String(res.statusCode))));
    });
    this.closed = new Promise((done) => ws.on('close', (code) => done(code)));
    ws.on('error', () => {});
  }

  static async open(port: number, headers: Record<string, string> = {}): Promise<WatchClient> {
    const client = new WatchClient(new WebSocket(`ws://127.0.0.1:${port}/watch`, { headers }));
    await client.opened;
    return client;
  }

  /** Opens and reports the HTTP status of a refused upgrade (101 when it opened). */
  static status(port: number, headers: Record<string, string> = {}, path = '/watch'): Promise<number> {
    const ws = new WebSocket(`ws://127.0.0.1:${port}${path}`, { headers });
    return new Promise((done) => {
      ws.on('unexpected-response', (_req, res) => done(res.statusCode ?? 0));
      ws.on('open', () => {
        done(101);
        ws.close();
      });
      ws.on('error', () => {});
    });
  }

  send(message: unknown): void {
    this.ws.send(typeof message === 'string' ? message : JSON.stringify(message));
  }

  sub(key: string): void {
    this.send({ t: 'watch.sub', key });
  }

  async next<T extends WatchServerMessage['t']>(t: T, timeoutMs = 4000, where: (m: WatchMsg<T>) => boolean = () => true): Promise<WatchMsg<T>> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const i = this.inbox.findIndex((m) => m.t === t && where(m as WatchMsg<T>));
      if (i >= 0) return this.inbox.splice(i, 1)[0] as WatchMsg<T>;
      if (Date.now() > deadline) throw new Error(`timed out waiting for ${t}; inbox: ${this.inbox.map((m) => m.t).join(',')}`);
      await new Promise((done) => setTimeout(done, 20));
    }
  }

  close(): void {
    this.ws.close();
  }
}
