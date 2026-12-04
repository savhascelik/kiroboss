/** A browser arena identity: an Ed25519 key pair whose private half never leaves WebCrypto. */
export interface Identity {
  /** Raw 32-byte public key, base64. */
  publicKey: string;
  /** Signs a UTF-8 payload; returns the 64-byte signature, base64. */
  sign(payload: string): Promise<string>;
}
/** A WebCrypto key pair, typed loosely so the same code compiles with DOM and with Node typings. */
export interface KeyPair {
  publicKey: unknown;
  privateKey: unknown;
}
function base64(bytes: ArrayBuffer): string {
  let text = '';
  for (const b of new Uint8Array(bytes)) text += String.fromCharCode(b);
  return btoa(text);
}
/** Wraps a WebCrypto Ed25519 key pair. Works the same in the browser and in Node tests. */
export async function identityFromPair(pair: KeyPair): Promise<Identity> {
  const publicKey = base64(await crypto.subtle.exportKey('raw', pair.publicKey as never));
  const privateKey = pair.privateKey as never;
  return {
    publicKey,
    async sign(payload: string) {
      const data = new TextEncoder().encode(payload);
      return base64(await crypto.subtle.sign({ name: 'Ed25519' }, privateKey, data));
    },
  };
}
