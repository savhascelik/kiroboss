/**
 * Ed25519 identity for the arena, kept in this browser only: a non-extractable
 * WebCrypto private key stored in IndexedDB. The server binds a handle to the
 * public key on first claim, so the same browser keeps its handle.
 */
const DB = 'kiro-boss';
const STORE = 'identity';
const KEY = 'ed25519';
export interface Identity {
  /** Raw 32-byte public key, base64. */
  publicKey: string;
  /** Signs a UTF-8 payload; returns the 64-byte signature, base64. */
  sign(payload: string): Promise<string>;
}
function base64(bytes: ArrayBuffer): string {
  let text = '';
  for (const b of new Uint8Array(bytes)) text += String.fromCharCode(b);
  return btoa(text);
}
function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function openDb(): Promise<IDBDatabase> {
  const open = indexedDB.open(DB, 1);
  open.onupgradeneeded = () => open.result.createObjectStore(STORE);
  return request(open);
}
async function stored(db: IDBDatabase): Promise<CryptoKeyPair | undefined> {
  return request(db.transaction(STORE, 'readonly').objectStore(STORE).get(KEY)) as Promise<CryptoKeyPair | undefined>;
}
async function save(db: IDBDatabase, pair: CryptoKeyPair): Promise<void> {
  await request(db.transaction(STORE, 'readwrite').objectStore(STORE).put(pair, KEY));
}
let cached: Promise<Identity> | null = null;
/** Loads this browser's key pair, creating it on first use. Rejects when Ed25519 is not available. */
export function loadIdentity(): Promise<Identity> {
  cached ??= (async () => {
    const db = await openDb();
    let pair = await stored(db);
    if (!pair) {
      pair = (await crypto.subtle.generateKey({ name: 'Ed25519' }, false, ['sign', 'verify'])) as CryptoKeyPair;
      await save(db, pair);
    }
    db.close();
    const publicKey = base64(await crypto.subtle.exportKey('raw', pair.publicKey));
    const privateKey = pair.privateKey;
    return {
      publicKey,
      async sign(payload: string) {
        const data = new TextEncoder().encode(payload);
        return base64(await crypto.subtle.sign({ name: 'Ed25519' }, privateKey, data));
      },
    };
  })();
  cached.catch(() => {
    cached = null;
  });
  return cached;
}
