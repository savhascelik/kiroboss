import {
  authPayloadV2,
  PAIR_CODE_ALPHABET,
  PAIR_CODE_PATTERN,
  pairClaimPayload,
  type ClientMessage,
  type OnlineColor,
} from '@kiro-boss/protocol';
import type { Identity } from './key-pair.js';

/** 18 random bytes as base64url (24 characters), as CLIENT_NONCE_PATTERN wants. */
export function clientNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  let text = '';
  for (const b of bytes) text += String.fromCharCode(b);
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** v2 sign-in: binds the server's challenge, a fresh nonce, the time and the handle. */
export async function authV2(identity: Identity, serverNonce: string, handle: string, color: OnlineColor, ts: number): Promise<ClientMessage> {
  const nonce = clientNonce();
  const signature = await identity.sign(authPayloadV2(serverNonce, nonce, ts, handle));
  return { t: 'auth', v: 2, handle, publicKey: identity.publicKey, signature, color, nonce, ts };
}

/** Proof that this browser's key claims `pairCode` (shown by the extension). */
export async function pairClaim(identity: Identity, pairCode: string, ts: number): Promise<ClientMessage> {
  const nonce = clientNonce();
  const signature = await identity.sign(pairClaimPayload(pairCode, identity.publicKey, nonce, ts));
  return { t: 'pair.claim', pairCode, publicKey: identity.publicKey, nonce, ts, signature };
}

/**
 * Reads what a person typed (any case, with or without the dash or spaces) as a
 * pairing code. Symbols outside the alphabet (0, 1, I, O) stay invalid rather than guessed.
 */
export function normalizePairCode(input: string): string | null {
  const raw = input.toUpperCase().replace(/[\s-]/g, '');
  if (raw.length !== 8 || [...raw].some((c) => !PAIR_CODE_ALPHABET.includes(c))) return null;
  const code = `${raw.slice(0, 4)}-${raw.slice(4)}`;
  return PAIR_CODE_PATTERN.test(code) ? code : null;
}
