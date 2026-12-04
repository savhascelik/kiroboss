import { createPublicKey, verify } from 'node:crypto';
import { authPayload } from '@kiro-boss/protocol';

/** DER prefix that turns a raw 32-byte Ed25519 key into an SPKI document. */
const SPKI_ED25519_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');

/** Checks an Ed25519 signature (base64, 64 B) by `publicKey` (base64 raw, 32 B) over the UTF-8 `payload`. */
export function verifyEd25519(publicKey: string, payload: string, signature: string): boolean {
  try {
    const raw = Buffer.from(publicKey, 'base64');
    const sig = Buffer.from(signature, 'base64');
    if (raw.length !== 32 || sig.length !== 64) return false;
    const key = createPublicKey({ key: Buffer.concat([SPKI_ED25519_PREFIX, raw]), format: 'der', type: 'spki' });
    return verify(null, Buffer.from(payload, 'utf8'), key, sig);
  } catch {
    return false;
  }
}

/** Checks a v1 signature over `authPayload(nonce, handle)`. */
export function verifyAuthSignature(nonce: string, handle: string, publicKey: string, signature: string): boolean {
  return verifyEd25519(publicKey, authPayload(nonce, handle), signature);
}
