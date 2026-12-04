import { createPrivateKey, createPublicKey, generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
/** Ed25519 identity for the arena. The private key never leaves secret storage and this process. */
export interface SecretStore {
  get(key: string): PromiseLike<string | undefined>;
  store(key: string, value: string): PromiseLike<void>;
}
export interface Identity {
  /** Base64 of the raw 32-byte public key. */
  readonly publicKey: string;
  /** Base64 of the 64-byte signature over the UTF-8 payload. */
  sign(payload: string): string;
}
const SECRET_KEY = 'kiroBoss.identity.ed25519';
function fromKey(privateKey: KeyObject): Identity {
  const spki = createPublicKey(privateKey).export({ type: 'spki', format: 'der' });
  const publicKey = Buffer.from(spki.subarray(spki.length - 32)).toString('base64');
  return {
    publicKey,
    sign: (payload) => sign(null, Buffer.from(payload, 'utf8'), privateKey).toString('base64'),
  };
}
/** Loads the stored key pair, or creates one on first use and stores its PKCS8 PEM. */
export async function loadIdentity(secrets: SecretStore): Promise<Identity> {
  const pem = await secrets.get(SECRET_KEY);
  if (pem) {
    try {
      const key = createPrivateKey(pem);
      if (key.asymmetricKeyType === 'ed25519') return fromKey(key);
    } catch {
      // A broken entry is replaced below.
    }
  }
  const { privateKey } = generateKeyPairSync('ed25519');
  await secrets.store(SECRET_KEY, privateKey.export({ type: 'pkcs8', format: 'pem' }).toString());
  return fromKey(privateKey);
}
