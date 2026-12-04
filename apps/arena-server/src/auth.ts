import { createPublicKey, verify } from 'node:crypto';
import { authPayload, GHOST_HANDLE, HANDLE_PATTERN, PUBLIC_KEY_PATTERN } from '@kiro-boss/protocol';
import { JsonStore } from './store.js';
/** DER prefix that turns a raw 32-byte Ed25519 key into an SPKI document. */
const SPKI_ED25519_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');
/** Checks an Ed25519 signature over `authPayload(nonce, handle)`. */
export function verifyAuthSignature(nonce: string, handle: string, publicKey: string, signature: string): boolean {
  try {
    const raw = Buffer.from(publicKey, 'base64');
    const sig = Buffer.from(signature, 'base64');
    if (raw.length !== 32 || sig.length !== 64) return false;
    const key = createPublicKey({ key: Buffer.concat([SPKI_ED25519_PREFIX, raw]), format: 'der', type: 'spki' });
    return verify(null, Buffer.from(authPayload(nonce, handle), 'utf8'), key, sig);
  } catch {
    return false;
  }
}
type HandleMap = Record<string, string>;
function isHandleMap(value: unknown): value is HandleMap {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  return Object.entries(value).every(([h, k]) => HANDLE_PATTERN.test(h) && typeof k === 'string' && PUBLIC_KEY_PATTERN.test(k));
}
/** Handles reserved by the server itself. */
const RESERVED = new Set([GHOST_HANDLE]);
export type ClaimResult = 'ok' | 'handle-taken';
/** First claim binds a handle to a public key; later claims must use the same key. */
export class HandleRegistry {
  private readonly store: JsonStore<HandleMap>;
  private readonly keys: HandleMap;
  constructor(dataDir: string | undefined) {
    this.store = new JsonStore<HandleMap>(dataDir, 'handles.json');
    this.keys = Object.assign(Object.create(null) as HandleMap, this.store.load({}, isHandleMap));
  }
  claim(handle: string, publicKey: string): ClaimResult {
    if (RESERVED.has(handle)) return 'handle-taken';
    const bound = this.keys[handle];
    if (bound === undefined) {
      this.keys[handle] = publicKey;
      this.store.save({ ...this.keys });
      return 'ok';
    }
    return bound === publicKey ? 'ok' : 'handle-taken';
  }
  flush(): void {
    this.store.flush();
  }
}
